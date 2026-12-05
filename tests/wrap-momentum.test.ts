import { describe, expect, it } from "vitest";
import { analyzeMomentum } from "../src/core/wrap/momentum";
import { makeDays, wrapWindow } from "../src/core/wrap/summary";

const window = wrapWindow(2024, new Date("2026-12-04T00:00:00Z"));

describe("Wrap calendar momentum", () => {
  it("finds a rolling peak and an uninterrupted streak across leap day and the month boundary", () => {
    const activeDates = ["02-27", "02-28", "02-29", "03-01", "03-02", "03-03", "03-04"];
    const calendar = makeDays(window, activeDates.map(date => ({ date: "2024-" + date, count: 3 })));
    const year = analyzeMomentum(calendar);
    expect(year.weeks).toHaveLength(360);
    expect(year).toMatchObject({
      activeDays: 7, total: 21,
      peakWeek: { start: "2024-02-27", end: "2024-03-04", count: 21 },
      longestStreak: { start: "2024-02-27", end: "2024-03-04", count: 7 },
    });
    expect(analyzeMomentum(calendar.filter(day => day.date.startsWith("2024-03")))).toMatchObject({
      peakWeek: { start: "2024-03-01", end: "2024-03-07", count: 12 },
      longestStreak: { start: "2024-03-01", end: "2024-03-04", count: 4 },
    });
  });

  it("selects the earliest dated streak and peak in a tie, and removes values as the window advances", () => {
    const days = makeDays(window, [
      { date: "2024-01-01", count: 10 }, { date: "2024-01-02", count: 3 },
      { date: "2024-01-15", count: 10 }, { date: "2024-01-16", count: 3 },
    ]).slice(0, 17);
    const result = analyzeMomentum(days);
    expect(result.peakWeek).toEqual({ start: "2024-01-01", end: "2024-01-07", count: 13 });
    expect(result.longestStreak).toEqual({ start: "2024-01-01", end: "2024-01-02", count: 2 });
    expect(result.weeks.slice(0, 3).map(week => week.count)).toEqual([13, 3, 0]);
  });

  it("needs seven observed days per rolling week and avoids naming highlights for empty periods", () => {
    const empty = analyzeMomentum(makeDays(window, []));
    expect(empty.peakWeek).toBeNull();
    expect(empty.longestStreak).toBeNull();
    expect(empty.weeks.every(week => week.count === 0)).toBe(true);
    const partial = analyzeMomentum([{ date: "2026-12-01", count: 5 }]);
    expect(partial).toEqual({
      weeks: [], peakWeek: null, longestStreak: { start: "2026-12-01", end: "2026-12-01", count: 1 },
      total: 5, activeDays: 1,
    });
  });
});
