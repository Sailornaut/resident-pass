import { requireOwner } from "@/server/services/platform";
import { Portfolio } from "@/components/platform/Portfolio";
import type { Site, ParkingEvent } from "@/lib/platform";

export const metadata = { title: "Parking operations" };

export default async function CommunitiesPage() {
  const { db, ctx } = await requireOwner();
  const now = new Date();
  const [sites, events, requests, active] = await Promise.all([
    db
      .from("communities")
      .select("id,name,slug,timezone,status,site_type,is_test,units(count)")
      .order("name"),
    db
      .from("parking_events")
      .select("id,name,lot,community_id,starts_at,ends_at,accepting,capacity,parking_passes(count)")
      .in("parking_passes.status", ["active", "scheduled"])
      .order("starts_at", { ascending: false }),
    db
      .from("user_access_requests")
      .select("id", { head: true, count: "exact" })
      .eq("status", "pending"),
    db
      .from("parking_passes")
      .select("id", { head: true, count: "exact" })
      .in("status", ["active", "scheduled"])
      .lte("valid_from", now.toISOString())
      .gt("valid_until", now.toISOString()),
  ]);
  if (sites.error || events.error || requests.error || active.error) {
    return (
      <div role="alert" className="op-panel p-6">
        Could not load parking operations. Refresh to retry. If this continues, check the database
        connection and migrations.
      </div>
    );
  }
  return (
    <Portfolio
      sites={sites.data as Site[]}
      events={events.data as ParkingEvent[]}
      requests={requests.count ?? 0}
      active={active.count ?? 0}
      now={now.getTime()}
      managed={ctx.memberships
        .filter((m) => m.role === "platform_admin" || m.role === "admin")
        .map((m) => m.community_id)}
    />
  );
}
