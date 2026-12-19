"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "@/server/services/platform";
import { isAdminOf } from "@/lib/permissions";
import { generatePassCode } from "@/lib/qr/pass-code";
import { createCommunitySchema, vehicleSchema } from "@/lib/validation";
import { validZone, siteTime } from "@/lib/site-time";

const identifier = z.guid();
const siteSchema = createCommunitySchema.extend({
  timezone: z.string().refine(validZone),
  site_type: z.enum(["community", "venue"]),
});
const eventSchema = z.object({
  community_id: identifier,
  name: z.string().trim().min(2).max(100),
  lot: z.string().trim().min(1).max(100),
  capacity: z.coerce.number().int().min(1).max(100000),
  starts_at: z.string(),
  ends_at: z.string(),
});
const home = "/platform/communities";

export async function openSite(data: FormData) {
  const { ctx } = await requireOwner();
  const id = identifier.parse(data.get("site"));
  if (!isAdminOf(ctx, id)) redirect(home);
  (await cookies()).set("rp-site", id, {
    httpOnly: true,
    sameSite: "lax",
    secure:
      process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://"),
    path: "/",
  });
  redirect("/admin/dashboard");
}

export interface Outcome {
  error?: string;
  ok?: string;
  pass?: string;
}

export async function manageParking(_: Outcome, form: FormData): Promise<Outcome> {
  const { ctx, db } = await requireOwner();
  const actor = ctx.userId;
  const raw = Object.fromEntries(form);
  const id = identifier.safeParse(raw.id);
  const action = raw.action;
  let ok: string;

  if (action === "site" || action === "edit-site") {
    const parsed = siteSchema.safeParse(raw);
    if (!parsed.success) return { error: "Check the name, lowercase URL slug and timezone." };
    const { name, slug, timezone, site_type } = parsed.data;
    if (action === "site") {
      const { error } = await db.rpc("create_parking_site", {
        actor,
        title: name,
        handle: slug,
        zone: timezone,
        kind: site_type,
      });
      if (error)
        return {
          error: error.code === "23505" ? "That URL slug is in use." : "Could not create the site.",
        };
      ok = "Site created with default parking rules.";
    } else {
      if (!id.success || !["active", "inactive", "suspended"].includes(String(raw.status)))
        return { error: "Select a site and status." };
      const { error } = await db
        .from("communities")
        .update({
          name,
          timezone,
          slug,
          status: raw.status,
        })
        .eq("id", id.data)
        .select("id")
        .single();
      if (error) return { error: "Could not update this site. Check the URL slug." };
      ok = "Site updated.";
    }
  } else if (action === "event") {
    const parsed = eventSchema.safeParse(raw);
    if (!parsed.success)
      return { error: "Enter an event name, lot, dates and a capacity from 1 to 100,000." };
    const { data: site } = await db
      .from("communities")
      .select("timezone")
      .eq("id", parsed.data.community_id)
      .eq("status", "active")
      .single();
    if (!site) return { error: "Select an active site." };
    const starts_at = siteTime(parsed.data.starts_at, site.timezone);
    const ends_at = siteTime(parsed.data.ends_at, site.timezone);
    if (!starts_at || !ends_at || starts_at >= ends_at || Date.parse(ends_at) <= Date.now())
      return {
        error: "Use unambiguous site-local hours and an end time after both the start and now.",
      };
    const { data, error } = await db
      .from("parking_events")
      .insert({
        ...parsed.data,
        starts_at,
        ends_at,
        created_by: actor,
      })
      .select("id")
      .single();
    if (error) return { error: "Could not schedule this event." };
    revalidatePath(home);
    redirect("/platform/events/" + data.id);
  } else if (action === "toggle" && id.success) {
    const { error } = await db
      .from("parking_events")
      .update({ accepting: raw.accept === "yes" })
      .eq("id", id.data)
      .gt("ends_at", new Date().toISOString())
      .select("id")
      .single();
    if (error) return { error: "This event has ended or could not be changed." };
    ok = raw.accept === "yes" ? "Issuance resumed." : "Issuance paused. Existing passes are unchanged.";
  } else if (action === "issue" && id.success) {
    const vehicle = vehicleSchema.safeParse(raw);
    if (!vehicle.success) return { error: "Enter a valid license plate and state." };
    const { data, error } = await db.rpc("issue_event_pass", {
      actor,
      event_key: id.data,
      vehicle: vehicle.data.plate,
      region: vehicle.data.plate_state,
      code: generatePassCode(),
    });
    if (error) {
      const messages: Record<string, string> = {
        "Already issued": "That vehicle already has a pass for this event.",
        "Event full": "This event has reached capacity.",
        "Issuance closed": "Issuance is closed for this event.",
      };
      return {
        error: messages[error.message] ?? "Could not issue this pass. Check the list before retrying.",
      };
    }
    revalidatePath(home);
    revalidatePath("/platform/events/" + id.data);
    return { ok: "Pass issued.", pass: data };
  } else return { error: "Unknown request." };

  revalidatePath(home);
  revalidatePath("/auth/sign-in");
  if (id.success) revalidatePath("/platform/events/" + id.data);
  return { ok };
}
