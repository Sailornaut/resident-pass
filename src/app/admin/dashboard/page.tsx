import Link from "next/link";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { requireAuthorizedContext } from "@/lib/auth";
import { createServerSupabase } from "@/lib/db/client";
import { resolveAdminCommunity } from "@/server/services/admin-context";
import { PassCard } from "@/components/parking-pass/PassCard";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import type { ParkingPass } from "@/lib/db/types";

export const metadata = { title: "Admin Dashboard" };

export default async function AdminDashboard() {
  const ctx = await requireAuthorizedContext();
  const community = await resolveAdminCommunity(ctx);
  const supabase = await createServerSupabase();

  const now = new Date();
  const day = formatInTimeZone(now, community.timezone, "yyyy-MM-dd");
  const end = fromZonedTime(day+"T23:59:59.999",community.timezone).toISOString();
  const since = new Date(now.getTime()-7*86400000).toISOString();
  const count = () => supabase.from("parking_passes").select("id",{head:true,count:"exact"}).eq("community_id",community.id);
  const current = () => count().in("status",["active","scheduled"]).lte("valid_from",now.toISOString()).gt("valid_until",now.toISOString());
  const [active, expiring, recent, revoked, list] = await Promise.all([
    current(), current().lte("valid_until",end), count().gte("created_at",since), count().eq("status","revoked"),
    supabase.from("parking_passes").select("*").eq("community_id",community.id).gte("created_at",since).order("created_at",{ascending:false}).limit(8),
  ]);
  if ([active,expiring,recent,revoked,list].some(r => r.error)) return <p role="alert">Could not load site activity. Please refresh.</p>;
  const recentIssued = list.data as ParkingPass[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{community.name}</h1>
        <p className="text-sm text-gray-500">{community.site_type === "venue" ? "Venue administration" : "Community administration"}</p>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Metric label="Active now" value={active.count ?? 0} href="/admin/passes?status=active" />
        <Metric label="Expiring today" value={expiring.count ?? 0} />
        <Metric label="Issued (7 days)" value={recent.count ?? 0} />
        <Metric label="Revoked" value={revoked.count ?? 0} href="/admin/passes?status=revoked" />
      </div>

      <Card>
        <CardHeader
          title="Recently issued"
          action={
            <Link
              href="/admin/passes"
              className="text-sm font-semibold text-brand-600 hover:text-brand-700"
            >
              View all →
            </Link>
          }
        />
        <CardBody className="space-y-3">
          {recentIssued.length === 0 ? (
            <p className="py-4 text-center text-sm text-gray-500">
              No passes issued in the past 7 days.
            </p>
          ) : (
            recentIssued.slice(0, 8).map((pass) => (
              <PassCard
                key={pass.id}
                pass={pass}
                timezone={community.timezone}
                href={`/admin/passes/${pass.id}`}
              />
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function Metric({
  label,
  value,
  href,
}: {
  label: string;
  value: number;
  href?: string;
}) {
  const inner = (
    <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-gray-200 transition hover:ring-brand-600/40">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-3xl font-bold text-gray-900">{value}</p>
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}
