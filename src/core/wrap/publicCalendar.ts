import { makeDays, type Daily, type WrapWindow } from "./summary";

/** Read only complete, exact public profile calendars. Static hosts can omit the API. */
export async function fetchPublicCalendar(login: string, window: WrapWindow, signal: AbortSignal): Promise<Daily[] | null> {
  try {
    const query = new URLSearchParams({ login, year: String(window.year) });
    const response = await fetch(`./api/wrap-calendar?${query}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(6_000)]),
      credentials: "omit", headers: { Accept: "application/json" },
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return null;
    const body = await response.json();
    const days = makeDays(window, []);
    // A year-to-date comparison may need only the matching portion of a completed year.
    if (body.login !== login || body.year !== window.year || !Array.isArray(body.daily) ||
      body.daily.length < days.length || body.daily.length > 366) return null;
    for (const [index, day] of days.entries()) {
      const row = body.daily[index];
      if (row?.date !== day.date || !Number.isSafeInteger(row.count) || row.count < 0) return null;
      day.count = row.count;
    }
    return days;
  } catch {
    signal.throwIfAborted();
    return null;
  }
}
