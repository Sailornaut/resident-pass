import { redirect } from "next/navigation";
import { requireAuthorizedContext } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/permissions";
import { createAdminSupabase } from "@/lib/db/client";

export async function requireOwner() {
  const ctx = await requireAuthorizedContext();
  if (ctx.profile?.status !== "active" || !isPlatformAdmin(ctx)) redirect("/");
  return { ctx, db: createAdminSupabase() };
}
