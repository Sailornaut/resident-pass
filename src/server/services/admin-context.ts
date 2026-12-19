/**
 * Resolve which community an admin is operating on.
 *
 * Recheck the selected site against active memberships on every request.
 */

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/db/client";
import type { AuthorizedContext } from "@/lib/permissions";
import type { Community } from "@/lib/db/types";

export async function resolveAdminCommunity(
  ctx: AuthorizedContext
): Promise<Community> {
  const selected = (await cookies()).get("rp-site")?.value;
  const permitted = ctx.memberships.filter(
    (m) =>
      (m.role === "admin" || m.role === "platform_admin") && m.status === "active"
  );
  const adminMembership = permitted.find(m => m.community_id === selected) ?? permitted[0];
  if (!adminMembership) redirect("/dashboard");

  const supabase = await createServerSupabase();
  const { data: community } = await supabase
    .from("communities")
    .select("*")
    .eq("id", adminMembership.community_id)
    .single();

  if (!community) redirect("/dashboard");
  return community as Community;
}
