import { describe, expect, it } from "vitest";
import { shiftIcs } from "./calendar.js";
import { shiftConfirmedEmail, shiftReminderEmail } from "./email.js";
import { arrivalMs, clockTime } from "./shifts.js";
import { shiftConfirmedText, shiftReminderText } from "./sms.js";

const event = { id: "e1", title: "Rooftop Floating Sound Bath", venue: "Canopy by Hilton", start_at: "2026-12-15T17:30:00-07:00", end_at: "2026-12-15T18:30:00-07:00" };

describe("arrival time (45 min early)", () => {
  it("is the start minus 45 minutes, Arizona time", () => {
    expect(clockTime(arrivalMs(event.start_at))).toBe("4:45 PM");
    expect(clockTime(arrivalMs(event.start_at), "short")).toBe("4:45pm");
    expect(clockTime(arrivalMs("2026-12-15T18:45:00-07:00"), "short")).toBe("6pm");
  });
  it("is in the confirmation and reminder texts", () => {
    const c = shiftConfirmedText({ event, payCents: 5000, role: "general", url: "u" });
    expect(c).toContain("Tue, Dec 15: arrive 4:45pm, starts 5:30pm, as event staff");
    const r = shiftReminderText({ event, role: "general", url: "u" });
    expect(r).toContain("Reminder, Rooftop Floating Sound Bath at Canopy by Hilton, Tue, Dec 15: arrive 4:45pm, starts 5:30pm");
  });
  it("is in the emails", () => {
    const c = shiftConfirmedEmail({ name: "Jo", event, payCents: 5000, role: "general", url: "u" });
    expect(c.text).toContain("Arrive by: 4:45 PM (45 min before the 5:30 PM start)");
    expect(c.html).toContain("Arrive by");
    expect(shiftReminderEmail({ name: "Jo", event, role: "general", url: "u" }).text).toContain("Arrive by: 4:45 PM");
  });
  it("calendar block starts at arrival", () => {
    const ics = shiftIcs({ event, role: "Event staff", url: "u" });
    expect(ics).toContain("DTSTART:20261215T234500Z");
    expect(ics).toContain("Arrive by 4:45 PM");
  });
});
