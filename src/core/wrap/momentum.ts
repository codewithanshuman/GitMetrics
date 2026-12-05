import type { Daily } from "./summary";

export type ActivityWindow = { start: string; end: string; count: number };

/** Input is the ordered, zero-filled UTC calendar for the selected period. */
export function analyzeMomentum(days: Daily[]) {
  const weeks: ActivityWindow[] = [];
  let peakWeek: ActivityWindow | null = null;
  let longestStreak: ActivityWindow | null = null;
  let streakLength = 0;
  let weekCount = 0;
  let total = 0;
  let activeDays = 0;

  for (const [index, day] of days.entries()) {
    total += day.count;
    if (day.count > 0) {
      streakLength++;
      activeDays++;
      if (!longestStreak || streakLength > longestStreak.count) {
        longestStreak = { start: days[index + 1 - streakLength].date, end: day.date, count: streakLength };
      }
    } else {
      streakLength = 0;
    }

    weekCount += day.count;
    if (index >= 7) weekCount -= days[index - 7].count;
    if (index >= 6) {
      const week = { start: days[index - 6].date, end: day.date, count: weekCount };
      weeks.push(week);
      if (week.count > 0 && (!peakWeek || week.count > peakWeek.count)) peakWeek = week;
    }
  }

  return { total, activeDays, weeks, peakWeek, longestStreak };
}
