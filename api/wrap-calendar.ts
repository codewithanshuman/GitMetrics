import type { IncomingMessage, ServerResponse } from "node:http";
import { makeDays, normalizeLogin, wrapWindow, type Daily, type WrapWindow } from "../src/core/wrap/summary.js";

const maxBytes = 768 * 1024;

function attr(tag: string, name: string) {
  return tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1];
}

// GitHub associates each exact count with its calendar cell via the tooltip's `for` attribute.
// The cell's data-level is a color bucket and cannot be used to reconstruct a count.
export function parsePublicCalendar(html: string, window: WrapWindow): Daily[] | null {
  if (html.length > maxBytes) return null;
  const ids = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const [cell] of html.matchAll(/<td\b[^>]*>/gi)) {
    const date = attr(cell, "data-date"), id = attr(cell, "id");
    if (!date || date < window.firstDay || date > window.lastDay) continue;
    if (!id || ids.has(id)) return null;
    ids.set(id, date);
  }
  for (const [, tip, label] of html.matchAll(/<tool-tip\b([^>]*)>([^<]*)<\/tool-tip\s*>/gi)) {
    const date = ids.get(attr(tip, "for") ?? "");
    if (!date) continue;
    const match = label.trim().match(/^(No|\d+|\d{1,3}(?:,\d{3})+) contributions? on\s/i);
    if (!match || counts.has(date)) return null;
    const count = match[1].toLowerCase() === "no" ? 0 : Number(match[1].replaceAll(",", ""));
    if (!Number.isSafeInteger(count)) return null;
    counts.set(date, count);
  }
  const days = makeDays(window, []);
  if (ids.size !== days.length || counts.size !== days.length) return null;
  for (const day of days) {
    const count = counts.get(day.date);
    if (count === undefined) return null;
    day.count = count;
  }
  return days;
}

async function readCalendarPage(response: Response) {
  if (!response.body) throw new Error("Empty calendar");
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body.cancel();
    throw new Error("Invalid size");
  }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let size = 0, text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error("Invalid size");
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  function fail(status: number, message: string) {
    res.statusCode = status;
    res.end(JSON.stringify({ error: message }));
  }
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return fail(405, "Use GET for public calendars.");
  }
  let login: string, window: WrapWindow;
  try {
    const params = new URL(req.url ?? "", "https://gitmetrics.invalid").searchParams;
    const raw = params.get("login") ?? "", year = params.get("year") ?? "";
    login = normalizeLogin(raw);
    if (params.size !== 2 || login !== raw || !/^\d{4}$/.test(year)) throw new Error("Invalid query");
    window = wrapWindow(Number(year));
  } catch {
    return fail(400, "Provide a GitHub username and a released Wrap year.");
  }
  try {
    const upstream = new URL(`https://github.com/users/${encodeURIComponent(login)}/contributions`);
    upstream.searchParams.set("from", window.firstDay);
    upstream.searchParams.set("to", window.lastDay);
    const response = await fetch(upstream, {
      redirect: "error", signal: AbortSignal.timeout(5_000),
      headers: { Accept: "text/html", "Accept-Language": "en", "User-Agent": "GitMetrics-Public-Calendar" },
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
      await response.body?.cancel();
      if (response.status === 404) return fail(404, "Public calendar unavailable.");
      throw new Error("Invalid response");
    }
    const daily = parsePublicCalendar(await readCalendarPage(response), window);
    if (!daily) throw new Error("Incomplete calendar");
    // Public profile visibility can change even for a completed year.
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300");
    res.end(JSON.stringify({ login, year: window.year, daily }));
  } catch {
    fail(502, "The public contribution calendar is temporarily unavailable.");
  }
}
