import { describe, expect, it } from "vitest";
import { isUpcoming, phoenixToday } from "./phoenix-date";

// 2026-11-27 23:30 in Phoenix is already 2026-11-28 in UTC.
const NOW = Date.parse("2026-11-27T23:30:00-07:00");

describe("isUpcoming", () => {
  it("uses the Arizona calendar day, not UTC", () => {
    expect(phoenixToday(NOW)).toBe("2026-11-27");
  });

  it("hides dates before today", () => {
    expect(isUpcoming("2026-11-26T18:00:00-07:00", NOW)).toBe(false);
  });

  it("keeps all of today, even a session that already started", () => {
    expect(isUpcoming("2026-11-27T06:00:00-07:00", NOW)).toBe(true);
  });

  it("keeps future dates", () => {
    expect(isUpcoming("2026-12-12T10:00:00-07:00", NOW)).toBe(true);
  });

  it("rejects unparseable dates", () => {
    expect(isUpcoming("TBA", NOW)).toBe(false);
  });
});
