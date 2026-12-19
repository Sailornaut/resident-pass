"use client";

import Link from "next/link";
import { useActionState } from "react";
import { manageParking } from "@/server/actions/platform-actions";
import { PLATE_STATES } from "@/lib/validation";

export function EventActions({
  id,
  accepting,
  full,
}: {
  id: string;
  accepting: boolean;
  full: boolean;
}) {
  const [state, action, pending] = useActionState(manageParking, {});
  return (
    <div className="op-panel grid gap-4 p-5">
      <h2>Issue a parking pass</h2>
      {accepting && !full ? (
        <form action={action} className="grid gap-3">
          <input type="hidden" name="action" value="issue" />
          <input type="hidden" name="id" value={id} />
          <label className="op-field">
            License plate
            <input name="plate" minLength={2} maxLength={10} required className="uppercase" />
          </label>
          <label className="op-field">
            State or province
            <select name="plate_state" required defaultValue="">
              <option value="" disabled>
                Choose region
              </option>
              {PLATE_STATES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <button className="op-btn primary" disabled={pending}>
            Issue pass
          </button>
        </form>
      ) : (
        <p className="muted">{full ? "Capacity reached." : "Issuance is paused."}</p>
      )}
      {state.error && (
        <p className="text-sm text-red-800" role="alert">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="text-sm text-emerald-800" role="status">
          {state.ok}{" "}
          {state.pass && (
            <Link className="underline" href={"/platform/print/" + state.pass}>
              View pass
            </Link>
          )}
        </p>
      )}
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="action" value="toggle" />
        <input type="hidden" name="accept" value={accepting ? "no" : "yes"} />
        <button className="op-btn w-full" disabled={pending}>
          {accepting ? "Pause issuance" : "Resume issuance"}
        </button>
        <p className="muted mt-2">Existing passes stay valid when paused.</p>
      </form>
    </div>
  );
}
