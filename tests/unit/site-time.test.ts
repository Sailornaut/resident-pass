import { describe, expect, it } from "vitest";
import { siteTime } from "@/lib/site-time";

describe("site wall time", () => {
  it("keeps Chicago local time independent of the host", () => {
    expect(siteTime("2026-12-20T14:00", "America/Chicago")).toBe("2026-12-20T20:00:00.000Z");
    expect(siteTime("2026-07-20T14:00", "America/Chicago")).toBe("2026-07-20T19:00:00.000Z");
  });
  it("refuses missing or repeated times on a clock change", () => {
    expect(siteTime("2026-03-08T02:30", "America/New_York")).toBe("");
    expect(siteTime("2026-11-01T01:30", "America/New_York")).toBe("");
  });
  it("rejects unknown time zones and malformed dates", () => {
    expect(siteTime("2026-12-01T09:00", "unknown")).toBe("");
    expect(siteTime("2026-02-30T16:00", "America/New_York")).toBe("");
    expect(siteTime("invalid", "UTC")).toBe("");
  });
});
