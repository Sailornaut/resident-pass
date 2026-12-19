import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwner } from "@/server/services/platform";
import { formatDateTime } from "@/lib/format";
import { EventActions } from "@/components/platform/EventActions";
import { effectiveStatus } from "@/lib/parking-rules/status";
import { StatusChip } from "@/components/ui/StatusChip";
import { RevokePassForm } from "@/components/admin/RevokePassForm";

export const metadata = { title: "Event parking" };

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { db, ctx } = await requireOwner();
  const { id } = await params;
  const page = Math.max(1, Math.floor(Number((await searchParams).page) || 1));
  const [result, passes, used] = await Promise.all([
    db
      .from("parking_events")
      .select("*,communities!inner(name,status,is_test,timezone)")
      .eq("id", id)
      .maybeSingle(),
    db
      .from("parking_passes")
      .select("id,plate,plate_state,public_code,status,valid_from,valid_until", { count: "exact" })
      .eq("event_id", id)
      .order("created_at", { ascending: false })
      .range((page - 1) * 25, page * 25 - 1),
    db
      .from("parking_passes")
      .select("id", { count: "exact", head: true })
      .eq("event_id", id)
      .in("status", ["active", "scheduled"]),
  ]);
  if (result.error || passes.error || used.error)
    return <p role="alert">Could not load the event. Refresh to retry.</p>;
  if (!result.data) notFound();
  const event = result.data;
  const site = event.communities;
  const ended = Date.parse(event.ends_at) <= Date.now();
  const available = Math.max(0, event.capacity - (used.count ?? 0));
  const managed = ctx.memberships.some(
    (m) => m.community_id === event.community_id && (m.role === "platform_admin" || m.role === "admin"),
  );
  return (
    <>
      <Link className="text-sm font-semibold text-blue-800" href="/platform/communities">
        ← Parking operations
      </Link>
      <div className="mb-6 mt-5 flex flex-wrap items-center gap-3">
        <h1>{event.name}</h1>
        {site.is_test && <span className="op-pill test">Test</span>}
        <span className="op-pill blue">
          {ended
            ? "Ended"
            : site.status !== "active"
              ? "Site inactive"
              : event.accepting
                ? "Issuance open"
                : "Paused"}
        </span>
      </div>
      <div className="grid items-start gap-5 md:grid-cols-[1fr_340px]">
        <div className="op-panel p-6">
          <h2>
            {site.name} · {event.lot}
          </h2>
          <p className="muted mt-2">
            {formatDateTime(event.starts_at, site.timezone)} –{" "}
            {formatDateTime(event.ends_at, site.timezone)}
          </p>
          <p className="mt-6 text-2xl font-bold">
            {used.count} / {event.capacity} <span className="muted">passes allocated</span>
          </p>
          <progress
            aria-label="Passes allocated"
            className="my-2 h-2 w-full accent-blue-700"
            max={event.capacity}
            value={used.count ?? 0}
          />
          <p className="muted">{ended ? "Event finished" : available + " spaces remaining"}</p>
        </div>
        {!ended && site.status === "active" && (
          <EventActions id={id} accepting={event.accepting} full={!available} />
        )}
      </div>
      <section className="op-panel mt-6">
        <div className="op-row">
          <h2>Vehicle passes</h2>
          <span className="muted">{passes.count} total</span>
        </div>
        {!passes.data.length && <p className="op-row muted">No passes on this page.</p>}
        {passes.data.map((pass) => {
          const status = effectiveStatus(pass);
          const live = status === "not_yet_valid" || status === "active";
          return (
            <div className="op-row flex-wrap" key={pass.id}>
              <div>
                <strong className="font-mono text-lg">
                  {pass.plate} · {pass.plate_state}
                </strong>
                <p className="muted font-mono">{pass.public_code}</p>
              </div>
              <StatusChip status={status} />
              {live && (
                <Link className="op-btn" href={"/platform/print/" + pass.id}>
                  Print pass
                </Link>
              )}
              {live && managed && <RevokePassForm passId={pass.id} />}
            </div>
          );
        })}
        {((passes.count ?? 0) > 25 || page > 1) && (
          <nav className="op-row">
            {page > 1 && (
              <Link className="op-btn" href={"?page=" + (page - 1)}>
                Previous
              </Link>
            )}
            {page * 25 < (passes.count ?? 0) && (
              <Link className="op-btn" href={"?page=" + (page + 1)}>
                Next
              </Link>
            )}
          </nav>
        )}
      </section>
    </>
  );
}
