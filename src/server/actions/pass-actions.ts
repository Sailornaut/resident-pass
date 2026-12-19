"use server";

/**
 * Server actions for resident pass workflows.
 */

import { siteTime } from "@/lib/site-time";
import { createServerSupabase } from "@/lib/db/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthorizedContext } from "@/lib/auth";
import { createPassSchema, flattenErrors } from "@/lib/validation";
import { ruleViolationsToFormErrors } from "@/lib/parking-rules/form-support";
import { issuePass, cancelPass } from "@/server/services/pass-service";

export interface ActionState {
  ok: boolean;
  errors?: Record<string, string>;
  message?: string;
  passId?: string;
  values?: Record<string, string>;
}


export async function createPassAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const ctx = await requireAuthorizedContext();

  const values = {
    unit_id: String(formData.get("unit_id") ?? ""),
    plate: String(formData.get("plate") ?? ""),
    plate_state: String(formData.get("plate_state") ?? ""),
    vehicle_make: String(formData.get("vehicle_make") ?? ""),
    vehicle_color: String(formData.get("vehicle_color") ?? ""),
    guest_name: String(formData.get("guest_name") ?? ""),
    note: String(formData.get("note") ?? ""),
    valid_from: String(formData.get("valid_from") ?? ""),
    valid_until: String(formData.get("valid_until") ?? ""),
  };

  const membership = ctx.memberships.find(m => m.role === "resident" && m.unit_id === values.unit_id);
  if (!membership) return {ok:false,errors:{_form:"Select an authorized unit."},values};
  const db = await createServerSupabase();
  const {data:site} = await db.from("communities").select("timezone").eq("id",membership.community_id).single();
  if (!site) return {ok:false,errors:{_form:"Could not confirm the property time zone. Retry."},values};
  const parsed = createPassSchema.safeParse({
    ...values,
    valid_from: siteTime(values.valid_from,site.timezone),
    valid_until: siteTime(values.valid_until,site.timezone),
  });

  if (!parsed.success) {
    return { ok: false, errors: flattenErrors(parsed.error), values };
  }

  const result = await issuePass(ctx, parsed.data);

  if (!result.ok) {
    if (result.evaluation) {
      return {
        ok: false,
        errors: ruleViolationsToFormErrors(result.evaluation.violations),
        values,
      };
    }
    return {
      ok: false,
      errors: { _form: result.error ?? "Something went wrong." },
      values,
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/passes");
  redirect(`/passes/${result.pass!.id}/confirmation`);
}

export async function cancelPassAction(passId: string): Promise<ActionState> {
  const ctx = await requireAuthorizedContext();
  const result = await cancelPass(ctx, passId);

  if (!result.ok) {
    return { ok: false, message: result.error };
  }

  revalidatePath("/dashboard");
  revalidatePath("/passes");
  return { ok: true, message: "Pass cancelled." };
}
