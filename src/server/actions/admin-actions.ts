"use server";

/**
 * Server actions for community administrator workflows.
 */

import { revalidatePath } from "next/cache";
import { normalizeAppUrl } from "@/lib/app-url";
import { requireAuthorizedContext } from "@/lib/auth";
import { requireAdminOf } from "@/lib/permissions";
import { createAdminSupabase, createServerSupabase } from "@/lib/db/client";
import {
  updateRulesSchema,
  createUnitSchema,
  addResidentSchema,
  grantPassAllowanceSchema,
  revokePassSchema,
  flattenErrors,
} from "@/lib/validation";
import { revokePass } from "@/server/services/pass-service";
import type { ActionState } from "./pass-actions";

export async function revokePassAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const ctx = await requireAuthorizedContext();

  const parsed = revokePassSchema.safeParse({
    pass_id: formData.get("pass_id"),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, errors: flattenErrors(parsed.error) };
  }

  const result = await revokePass(ctx, parsed.data.pass_id, parsed.data.reason || undefined);
  if (!result.ok) {
    return { ok: false, message: result.error };
  }

  revalidatePath("/platform", "layout");
  revalidatePath("/admin/passes");
  revalidatePath(`/admin/passes/${parsed.data.pass_id}`);
  return { ok: true, message: "Pass revoked. Verification now shows REVOKED." };
}

export async function updateRulesAction(
  communityId: string,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const ctx = await requireAuthorizedContext();
  requireAdminOf(ctx, communityId);

  const parsed = updateRulesSchema.safeParse({
    max_active_passes: formData.get("max_active_passes"),
    max_duration_hours: formData.get("max_duration_hours"),
    monthly_limit: formData.get("monthly_limit"),
    advance_window_days: formData.get("advance_window_days"),
    allow_resident_cancel: formData.get("allow_resident_cancel") === "on",
  });
  if (!parsed.success) {
    return { ok: false, errors: flattenErrors(parsed.error) };
  }

  const admin = createAdminSupabase();
  const { error } = await admin
    .from("parking_rule_sets")
    .update(parsed.data)
    .eq("community_id", communityId);

  if (error) {
    return { ok: false, message: "Could not save rules. Please try again." };
  }

  revalidatePath("/admin/rules");
  return { ok: true, message: "Parking rules updated. New requests will use these limits." };
}

export async function createUnitAction(
  communityId: string,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const ctx = await requireAuthorizedContext();
  requireAdminOf(ctx, communityId);

  const parsed = createUnitSchema.safeParse({
    unit_label: formData.get("unit_label"),
    address_label: formData.get("address_label") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, errors: flattenErrors(parsed.error) };
  }

  const admin = createAdminSupabase();
  const { error } = await admin.from("units").insert({
    community_id: communityId,
    unit_label: parsed.data.unit_label,
    address_label: parsed.data.address_label || null,
  });

  if (error) {
    const message = error.code === "23505"
      ? "A unit with that label already exists."
      : "Could not create the unit.";
    return { ok: false, message };
  }

  revalidatePath("/admin/units");
  return { ok: true, message: `Unit ${parsed.data.unit_label} created.` };
}

export async function grantPassAllowanceAction(
  communityId: string,
  userId: string,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const ctx = await requireAuthorizedContext();
  requireAdminOf(ctx, communityId);

  const parsed = grantPassAllowanceSchema.safeParse({
    additional_passes: formData.get("additional_passes"),
    valid_days: formData.get("valid_days"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    return { ok: false, errors: flattenErrors(parsed.error) };
  }

  const admin = createAdminSupabase();
  const { data: membership } = await admin
    .from("memberships")
    .select("id")
    .eq("community_id", communityId)
    .eq("user_id", userId)
    .eq("role", "resident")
    .eq("status", "active")
    .maybeSingle();

  if (!membership) {
    return { ok: false, message: "That user is not an active resident of this community." };
  }

  const expiresAt = new Date(
    Date.now() + parsed.data.valid_days * 24 * 60 * 60 * 1000
  ).toISOString();
  const { error } = await admin.from("pass_allowance_grants").insert({
    community_id: communityId,
    user_id: userId,
    granted_by_user_id: ctx.userId,
    additional_passes: parsed.data.additional_passes,
    reason: parsed.data.reason,
    expires_at: expiresAt,
  });

  if (error) {
    return { ok: false, message: "Could not grant the additional allowance." };
  }

  revalidatePath("/admin/units");
  revalidatePath("/dashboard");
  revalidatePath("/passes/new");
  return {
    ok: true,
    message: `${parsed.data.additional_passes} additional pass${parsed.data.additional_passes === 1 ? "" : "es"} approved for ${parsed.data.valid_days} days.`,
  };
}

export async function addResidentAction(
  communityId: string,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const ctx = await requireAuthorizedContext();
  requireAdminOf(ctx, communityId);

  const parsed = addResidentSchema.safeParse({
    email: formData.get("email"),
    full_name: formData.get("full_name") ?? "",
    unit_id: formData.get("unit_id"),
    request_id: formData.get("request_id") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, errors: flattenErrors(parsed.error) };
  }

  const admin = createAdminSupabase();
  const requestId = parsed.data.request_id || undefined;
  let email = parsed.data.email.toLowerCase();
  let fullName = parsed.data.full_name || "";

  // When assigning from the inbox, source identity details from the exact
  // tenant-scoped pending request rather than trusting hidden form values.
  if (requestId) {
    const { data: accessRequest, error: requestError } = await admin
      .from("user_access_requests")
      .select("email, full_name")
      .eq("id", requestId)
      .eq("community_id", communityId)
      .eq("status", "pending")
      .maybeSingle();

    if (requestError || !accessRequest) {
      return { ok: false, message: "This request is no longer pending or does not belong to this community." };
    }

    email = accessRequest.email.toLowerCase();
    fullName = accessRequest.full_name || "";
  }

  const supabase = await createServerSupabase();

  // Verify the target unit actually belongs to this community (tenant isolation).
  const { data: unit } = await supabase
    .from("units")
    .select("id")
    .eq("id", parsed.data.unit_id)
    .eq("community_id", communityId)
    .single();

  if (!unit) {
    return { ok: false, message: "That unit does not belong to this community." };
  }

  const { data: existingUsers, error: listError } =
    await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (listError) {
    return { ok: false, message: "Could not look up the resident account." };
  }
  let authUser = existingUsers.users.find(
    (candidate) => candidate.email?.toLowerCase() === email
  );
  let invitationSent = false;

  if (!authUser) {
    const configuredUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!configuredUrl) {
      return { ok: false, message: "The application URL is not configured." };
    }
    const appUrl = normalizeAppUrl(configuredUrl);

    const { data: inviteData, error: inviteError } =
      await admin.auth.admin.inviteUserByEmail(email, {
        data: fullName
          ? { full_name: fullName }
          : undefined,
        redirectTo: `${appUrl}/auth/set-password`,
      });

    if (inviteError || !inviteData.user) {
      const message = inviteError?.status === 429
        ? "Too many invitations were sent recently. Please wait and try again."
        : "Could not send the account invitation. Check the email address and email configuration.";
      return { ok: false, message };
    }

    authUser = inviteData.user;
    invitationSent = true;
  }

  const { data: currentMembership, error: membershipLookupError } = await admin
    .from("memberships")
    .select("status")
    .eq("user_id", authUser.id)
    .eq("community_id", communityId)
    .eq("role", "resident")
    .maybeSingle();
  if (membershipLookupError) {
    if (invitationSent) await admin.auth.admin.deleteUser(authUser.id);
    return { ok: false, message: "Could not check the resident's current assignment." };
  }
  const invitationPending = currentMembership?.status === "invited";

  const { error: userError } = await admin.from("users").upsert(
    {
      id: authUser.id,
      email,
      ...(fullName ? { full_name: fullName } : {}),
      status: "active",
    },
    { onConflict: "id" }
  );

  if (userError) {
    if (invitationSent) await admin.auth.admin.deleteUser(authUser.id);
    return { ok: false, message: "The resident profile could not be saved." };
  }

  const { error: membershipError } = await admin.from("memberships").upsert(
    {
      user_id: authUser.id,
      community_id: communityId,
      unit_id: parsed.data.unit_id,
      role: "resident",
      status: invitationSent || invitationPending ? "invited" : "active",
    },
    { onConflict: "user_id,community_id,role" }
  );

  if (membershipError) {
    if (invitationSent) {
      await admin.from("users").delete().eq("id", authUser.id);
      await admin.auth.admin.deleteUser(authUser.id);
    }
    return { ok: false, message: "The unit assignment could not be saved." };
  }

  // A request is only approved after the existing membership workflow succeeds.
  // This keeps the inbox status downstream of the actual authorization change.
  const review = {
    status: "approved",
    requester_user_id: authUser.id,
    reviewed_by_user_id: ctx.userId,
    reviewed_at: new Date().toISOString(),
  };
  const approvalResult = requestId
    ? await admin
        .from("user_access_requests")
        .update(review)
        .eq("id", requestId)
        .eq("community_id", communityId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle()
    : await admin
        .from("user_access_requests")
        .update(review)
        .eq("email", email)
        .eq("community_id", communityId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();

  if (approvalResult.error || (requestId && !approvalResult.data)) {
    return {
      ok: false,
      message: "The resident was assigned, but the request could not be marked approved. Refresh the inbox before retrying.",
    };
  }

  revalidatePath("/admin/units");
  revalidatePath("/admin/user-requests");
  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message: invitationSent
      ? `Invitation sent to ${email}. The selected unit is reserved until account setup is complete.`
      : invitationPending
        ? `${email} already has a pending invitation. The selected unit remains reserved; they can use the invitation or reset their password from the sign-in page.`
        : `${email} is now assigned to the selected unit. If they do not know their password, they can reset it from the sign-in page.`,
  };
}
