import type { ParkingPass, EffectivePassStatus } from "@/lib/db/types";
import { effectiveStatus } from "@/lib/parking-rules/status";
import { vehicleSchema, PLATE_STATES } from "@/lib/validation";

export const HOSPITAL = "Cedar Ridge Medical Center";
export const ZONES = ["Visitor Garage", "Staff Lot", "Service Lot"] as const;
export type Zone = (typeof ZONES)[number];
export const KINDS = ["Visitor", "Patient", "Staff", "Contractor"] as const;
export type Kind = (typeof KINDS)[number];
export type DemoPass = Pick<ParkingPass, "id" | "public_code" | "plate" | "plate_state" | "valid_from" | "valid_until" | "status"> & { kind: Kind; zone: Zone };
export type CheckStatus = EffectivePassStatus | "not_found" | "wrong_zone";
export interface CheckResult { status: CheckStatus; pass?: DemoPass }
export interface Activity {
  id: string;
  at: string;
  action: "Issued" | "Plate checked" | "Revoked";
  plate: string;
  state: string;
  zone: Zone;
  result: string;
}

export const CHECK_LABELS: Record<CheckStatus, string> = {
  active: "Authorized",
  not_yet_valid: "Not yet valid",
  expired: "Expired",
  revoked: "Revoked",
  cancelled: "Cancelled",
  not_found: "No permit found",
  wrong_zone: "Wrong parking area",
};

export const POLICY: Record<Kind, { zones: Zone[]; durations: number[]; defaultDuration: number }> = {
  Visitor: { zones: ["Visitor Garage"], durations: [1, 2, 4, 8, 24, 72], defaultDuration: 4 },
  Patient: { zones: ["Visitor Garage"], durations: [1, 2, 4, 8, 24, 72], defaultDuration: 8 },
  Staff: { zones: ["Staff Lot"], durations: [8, 12, 24, 168, 720], defaultDuration: 12 },
  Contractor: { zones: ["Service Lot"], durations: [2, 4, 8, 12, 24, 72], defaultDuration: 8 },
};

export { PLATE_STATES };

export function normalizePlate(value: string) {
  return value.toUpperCase().replace(/[\s-]/g, "");
}

export function parseVehicle(plate: string, state: string) {
  const parsed = vehicleSchema.safeParse({ plate, plate_state: state });
  const normalized = normalizePlate(plate);
  if (!parsed.success || !/^[A-Z0-9]{2,10}$/.test(normalized)) return null;
  return { plate: normalized, state: parsed.data.plate_state };
}

export function lookupPlate(passes: DemoPass[], plate: string, state: string, zone: Zone, at: Date): CheckResult {
  const vehicle = parseVehicle(plate, state);
  if (!vehicle) return { status: "not_found" };
  const matches = passes.filter(p => normalizePlate(p.plate) === vehicle.plate && p.plate_state === vehicle.state);
  const inZone = matches.filter(p => p.zone === zone);
  const valid = inZone.find(p => effectiveStatus(p, at) === "active");
  if (valid) return { status: "active", pass: valid };
  const elsewhere = matches.find(p => effectiveStatus(p, at) === "active");
  if (elsewhere) return { status: "wrong_zone", pass: elsewhere };
  const recent = [...inZone].sort((a, b) => Date.parse(b.valid_from) - Date.parse(a.valid_from))[0];
  return recent ? { status: effectiveStatus(recent, at), pass: recent } : { status: "not_found" };
}

export function issuePermit(passes: DemoPass[], input: {
  plate: string; state: string; kind: Kind; zone: Zone; hours: number; startInHours: number;
}, now: Date, id: string): { pass: DemoPass } | { error: string } {
  const vehicle = parseVehicle(input.plate, input.state);
  if (!vehicle) return { error: "Enter a valid license plate and issuing jurisdiction." };
  const policy = POLICY[input.kind];
  if (!policy || !policy.zones.includes(input.zone) || !policy.durations.includes(input.hours) || ![0, 1, 24].includes(input.startInHours)) {
    return { error: "Choose a parking area and validity window allowed for this permit type." };
  }
  const from = new Date(now.getTime() + input.startInHours * 3600000);
  const until = new Date(from.getTime() + input.hours * 3600000);
  const overlapping = passes.some(p =>
    normalizePlate(p.plate) === vehicle.plate && p.plate_state === vehicle.state &&
    p.zone === input.zone && p.status !== "revoked" && p.status !== "cancelled" &&
    Date.parse(p.valid_from) < until.getTime() && Date.parse(p.valid_until) > from.getTime()
  );
  if (overlapping) return { error: "This plate already has an overlapping permit in this parking area." };
  return { pass: {
    id, public_code: "DEMO-" + id.slice(0, 8).toUpperCase(), plate: vehicle.plate,
    plate_state: vehicle.state, kind: input.kind, zone: input.zone,
    valid_from: from.toISOString(), valid_until: until.toISOString(), status: input.startInHours ? "scheduled" : "active",
  } };
}

export function seedDemo(now: Date): DemoPass[] {
  const spec: [string, string, Kind, Zone, number, number, DemoPass["status"]][] = [
    ["DEMO101", "VA", "Visitor", "Visitor Garage", -1, 3, "active"],
    ["DEMO202", "VA", "Staff", "Staff Lot", -4, 8, "active"],
    ["DEMO303", "MD", "Patient", "Visitor Garage", -2, 6, "active"],
    ["DEMO404", "VA", "Contractor", "Service Lot", -3, 5, "active"],
    ["DEMO505", "VA", "Visitor", "Visitor Garage", -5, -1, "expired"],
    ["DEMO606", "VA", "Staff", "Staff Lot", 2, 14, "scheduled"],
    ["DEMO707", "VA", "Visitor", "Visitor Garage", -2, 2, "revoked"],
    ["DEMO808", "DC", "Staff", "Staff Lot", -2, 10, "active"],
  ];
  return spec.map(([plate, state, kind, zone, from, until, status], i) => ({
    id: "seed-" + (i + 1), public_code: "DEMO-" + String(1001 + i), plate, plate_state: state,
    kind, zone, status, valid_from: new Date(now.getTime() + from * 3600000).toISOString(),
    valid_until: new Date(now.getTime() + until * 3600000).toISOString(),
  }));
}

export function durationLabel(hours: number) {
  return hours >= 24 && hours % 24 === 0 ? `${hours / 24} day${hours === 24 ? "" : "s"}` : `${hours} hour${hours === 1 ? "" : "s"}`;
}
