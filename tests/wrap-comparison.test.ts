import { describe, expect, it } from "vitest";
import { compareCalendars } from "../src/core/wrap/comparison";
import { wrapWindow } from "../src/core/wrap/summary";

describe("annual calendar comparisons", () => {
  it("cuts both Decembers off on the same date and keeps counts separate from active days", () => {
    const window = wrapWindow(2026, new Date("2026-12-04T12:00:00Z"));
    const result = compareCalendars(
      [{ date: "2026-12-04", count: 7 }],
      [{ date: "2025-12-01", count: 2 }, { date: "2025-12-03", count: 0 }, { date: "2025-12-05", count: 50 }], window);
    expect(result[11]).toEqual({month: 11, now: {contributions: 7, active: 1}, then: {contributions: 2, active: 1}});
    expect(result[0].now).toEqual({contributions: 0, active: 0});
  });

  it("keeps leap-day work in its own calendar month", () => {
    const results = compareCalendars([{date: "2024-02-29", count: 6}], [], wrapWindow(2024, new Date("2026-01-04Z")));
    expect(results[1]).toEqual({month: 1, now: {contributions: 6, active: 1}, then: {contributions: 0, active: 0}});
  });
});
