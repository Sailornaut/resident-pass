-- A site can host many parking events. Only residential sites accept public requests.
alter table public.communities
  add column site_type text not null default 'community' check (site_type in ('community','venue')),
  add column is_test boolean not null default false;

create table public.parking_events (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  name text not null check (char_length(name) between 2 and 100),
  lot text not null check (char_length(lot) between 1 and 100),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  capacity int not null check (capacity between 1 and 100000),
  accepting boolean not null default true,
  created_by uuid not null references public.users(id),
  created_at timestamptz not null default now(),
  unique(id, community_id)
);
create index parking_events_site on public.parking_events(community_id,starts_at);
alter table public.parking_events enable row level security;
revoke all on public.parking_events from public, anon, authenticated;
grant select,insert,update on public.parking_events to service_role;

alter table public.parking_passes
  add column event_id uuid,
  alter column unit_id drop not null,
  add constraint pass_origin check (num_nonnulls(event_id,unit_id)=1),
  add constraint pass_event_site foreign key(event_id,community_id)
    references public.parking_events(id,community_id);
create index parking_pass_event on public.parking_passes(event_id) where event_id is not null;

-- A site and its first manager must become available together.
create function public.create_parking_site(actor uuid, title text, handle text, zone text, kind text)
returns uuid language plpgsql set search_path = '' as $$
declare site uuid;
begin
  if not exists(select 1 from public.memberships m join public.users u on u.id=m.user_id
    where m.user_id=actor and m.status='active' and u.status='active' and m.role='platform_admin')
    then raise exception 'Owner required'; end if;
  insert into public.communities(name,slug,timezone,site_type) values(title,handle,zone,kind) returning id into site;
  insert into public.parking_rule_sets(community_id) values(site);
  insert into public.memberships(user_id,community_id,role,status) values(actor,site,'platform_admin','active');
  return site;
end $$;
revoke all on function public.create_parking_site(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.create_parking_site(uuid,text,text,text,text) to service_role;

-- Reserve the final space only once, including concurrent submissions.
create function public.issue_event_pass(actor uuid, event_key uuid, vehicle text, region text, code text)
returns uuid language plpgsql set search_path = '' as $$
declare e public.parking_events%rowtype; pass uuid;
begin
  select * into strict e from public.parking_events where id=event_key for update;
  if not exists(select 1 from public.memberships m join public.users u on u.id=m.user_id
    where m.user_id=actor and m.status='active' and u.status='active' and m.role='platform_admin')
    then raise exception 'Owner required'; end if;
  if not e.accepting or e.ends_at<=now() or not exists(select 1 from public.communities where id=e.community_id and status='active')
    then raise exception 'Issuance closed'; end if;
  if exists(select 1 from public.parking_passes where event_id=e.id and plate=vehicle and plate_state=region and status in ('active','scheduled'))
    then raise exception 'Already issued'; end if;
  if (select count(*) from public.parking_passes where event_id=e.id and status in ('active','scheduled')) >= e.capacity
    then raise exception 'Event full'; end if;
  insert into public.parking_passes (community_id,event_id,public_code,requester_user_id,plate,plate_state,valid_from,valid_until,status)
    values(e.community_id,e.id,code,actor,vehicle,region,e.starts_at,e.ends_at,case when e.starts_at<=now() then 'active' else 'scheduled' end)
    returning id into pass;
  insert into public.pass_events(pass_id,actor_user_id,event_type,metadata)
    values(pass,actor,'created',jsonb_build_object('event_id',e.id));
  return pass;
end $$;
revoke all on function public.issue_event_pass(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.issue_event_pass(uuid,uuid,text,text,text) to service_role;
-- Serialize resident requests by unit. The browser can only write an authorized
-- residential pass, even if another household member submits at the same time.
create function public.check_resident_issue() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.parking_rule_sets%rowtype; extra int;
begin
  if auth.role() is distinct from 'authenticated' then return new; end if;
  if new.event_id is not null or new.requester_user_id <> auth.uid() or not exists(
    select 1 from public.memberships m join public.users u on u.id=m.user_id
    where m.user_id=auth.uid() and m.unit_id=new.unit_id and m.community_id=new.community_id
      and m.role='resident' and m.status='active' and u.status='active'
  ) then raise exception 'Resident required'; end if;
  perform 1 from public.units where id=new.unit_id and community_id=new.community_id and status='active' for update;
  if not found then raise exception 'Unit unavailable'; end if;
  select rules.* into strict r from public.parking_rule_sets rules join public.communities c on c.id=rules.community_id
    where c.id=new.community_id and c.status='active' and c.site_type='community';
  if new.valid_until<=now() or new.valid_until-new.valid_from>make_interval(hours=>r.max_duration_hours)
    or new.valid_from>now()+make_interval(days=>r.advance_window_days)
    then raise exception 'Invalid pass window'; end if;
  select coalesce(sum(additional_passes),0) into extra from public.pass_allowance_grants
    where community_id=new.community_id and user_id=auth.uid() and expires_at>now();
  if (select count(*) from public.parking_passes where unit_id=new.unit_id and status in ('active','scheduled')
    and valid_until>now())>=r.max_active_passes or
    (select count(*) from public.parking_passes where unit_id=new.unit_id and created_at>=now()-interval '30 days')>=r.monthly_limit+extra
    then raise exception 'Unit limit reached'; end if;
  new.plate := upper(regexp_replace(new.plate,'[[:space:]]','','g'));
  if char_length(new.plate) not between 2 and 10 or exists(select 1 from public.parking_passes
    where unit_id=new.unit_id and plate=new.plate and status in ('active','scheduled')
    and valid_until>now() and valid_until>new.valid_from and valid_from<new.valid_until)
    then raise exception 'Check vehicle'; end if;
  new.created_at:=now();
  new.status:=case when new.valid_from<=now() then 'active' else 'scheduled' end;
  return new;
end $$;
revoke all on function public.check_resident_issue() from public,anon,authenticated;
create trigger check_resident_issue before insert on public.parking_passes
  for each row execute function public.check_resident_issue();
