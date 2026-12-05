import type { Daily, WrapWindow } from "./summary";

type Period = { contributions: number; active: number };

function periods(days: Daily[], cutoff: string) {
  const months: Period[] = Array.from({ length: 12 }, () => ({ contributions: 0, active: 0 }));
  for (const day of days) {
    const monthDay = day.date.slice(5);
    if (monthDay > cutoff) continue;
    const month = months[Number(monthDay.slice(0, 2)) - 1];
    month.contributions += day.count;
    if (day.count > 0) month.active++;
  }
  return months;
}

export function compareCalendars(current: Daily[], previous: Daily[], window: WrapWindow) {
  const cutoff = window.lastDay.slice(5);
  const thisYear = periods(current, cutoff);
  const lastYear = periods(previous, cutoff);
  return thisYear.slice(0, Number(cutoff.slice(0, 2))).map((now, month) => ({ month, now, then: lastYear[month] }));
}
