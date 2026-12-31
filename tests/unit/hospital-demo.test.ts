import { describe, expect, it } from "vitest";
import { issuePermit, lookupPlate, parseVehicle, seedDemo } from "@/lib/hospital-demo/model";

const now = new Date("2026-12-30T21:00:00Z");
describe("hospital plate-based demo", () => {
  it("normalizes plates, rejects empty punctuation, and keeps state distinct", () => {
    expect(parseVehicle("demo-101", "VA")).toEqual({ plate: "DEMO101", state: "VA" });
    expect(parseVehicle("--", "VA")).toBeNull();
    expect(lookupPlate(seedDemo(now), "demo 101", "MD", "Visitor Garage", now).status).toBe("not_found");
    expect(lookupPlate(seedDemo(now), "demo-101", "VA", "Visitor Garage", now).status).toBe("active");
  });
  it("checks validity, jurisdiction and parking area with the existing status engine", () => {
    const passes = seedDemo(now);
    expect(lookupPlate(passes, "DEMO202", "VA", "Visitor Garage", now).status).toBe("wrong_zone");
    expect(lookupPlate(passes, "DEMO505", "VA", "Visitor Garage", now).status).toBe("expired");
    expect(lookupPlate(passes, "DEMO606", "VA", "Staff Lot", now).status).toBe("not_yet_valid");
    expect(lookupPlate(passes, "DEMO707", "VA", "Visitor Garage", now).status).toBe("revoked");
    expect(lookupPlate(passes, "DEMO999", "VA", "Visitor Garage", now).status).toBe("not_found");
    expect(lookupPlate(passes, "DEMO101", "VA", "Visitor Garage", new Date(now.getTime() + 3 * 3600000)).status).toBe("expired");
  });
  it("registers permitted vehicles and denies overlapping or invalid permits", () => {
    const passes = seedDemo(now);
    const input = { plate: "DEMO909", state: "VA", kind: "Visitor" as const, zone: "Visitor Garage" as const, hours: 4, startInHours: 0 };
    const created = issuePermit(passes, input, now, "new-id");
    expect(created).toHaveProperty("pass");
    if ("error" in created) throw new Error(created.error);
    const updated = [created.pass, ...passes];
    expect(lookupPlate(updated, input.plate, input.state, input.zone, now).status).toBe("active");
    expect(issuePermit(updated, input, now, "duplicate")).toHaveProperty("error");
    expect(issuePermit(updated, { ...input, zone: "Staff Lot" }, now, "wrong-zone")).toHaveProperty("error");
    expect(issuePermit(updated, { ...input, hours: 720 }, now, "too-long")).toHaveProperty("error");
    expect(lookupPlate([{...created.pass,status:"revoked"}, ...passes], input.plate,input.state,input.zone,now).status).toBe("revoked");
  });
});
