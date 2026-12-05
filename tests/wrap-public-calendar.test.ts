import type { IncomingMessage, ServerResponse } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import handler, { parsePublicCalendar } from "../api/wrap-calendar";
import { fetchPublicCalendar } from "../src/core/wrap/publicCalendar";
import { makeDays, wrapWindow } from "../src/core/wrap/summary";

const window = wrapWindow(2024);
const days = makeDays(window, []).map((day, i) => ({ ...day, count: i === 59 ? 1234 : 0 }));
function markup(rows = days) {
  return rows.map(({ date, count }, i) =>
    `<td data-date="${date}" id="contribution-day-component-${i}" data-level="1"></td>
     <tool-tip for="contribution-day-component-${i}" class="sr-only position-absolute">${count ? count.toLocaleString("en-US") : "No"} contributions on February 29th.</tool-tip>`
  ).reverse().join("");
}
async function request(url: string, method = "GET") {
  const result = { statusCode: 200, headers: new Map<string, string>(), body: "" };
  const res = {
    get statusCode() { return result.statusCode; },
    set statusCode(value: number) { result.statusCode = value; },
    setHeader: (key: string, value: string) => result.headers.set(key, value),
    end: (body: string) => { result.body = body; },
  };
  await handler({ url, method } as IncomingMessage, res as unknown as ServerResponse);
  return result;
}
afterEach(() => vi.unstubAllGlobals());

describe("Wrap public profile calendars", () => {
  it("joins exact counts to calendar cell dates, clips out-of-window days and sorts leap years", () => {
    expect(parsePublicCalendar(markup(), window)).toEqual(days);
    const cut = { ...window, lastDay: "2024-02-29" };
    expect(parsePublicCalendar(markup(), cut)).toEqual(days.slice(0, 60));
  });

  it("rejects missing, duplicated or unreadable counts instead of silently inventing zeros", () => {
    const source = markup();
    expect(parsePublicCalendar(markup(days.slice(1)), window)).toBeNull();
    expect(parsePublicCalendar(source + source, window)).toBeNull();
    expect(parsePublicCalendar(source.replace("1,234 contributions", "Many contributions"), window)).toBeNull();
    expect(parsePublicCalendar(source.replace("contribution-day-component-59", "different-cell"), window)).toBeNull();
  });

  it("validates method, username, and year before contacting GitHub", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    for (const query of ["login=https://example.org&year=2024", "login=a/b&year=2024", "login=ada&year=2999",
      "login=ada&year=2024&login=x", "login=ada&year=2024&to=2025", "login=@ada&year=2024"]) {
      expect((await request("/api/wrap-calendar?" + query)).statusCode).toBe(400);
    }
    const wrongMethod = await request("/api/wrap-calendar", "POST");
    expect(wrongMethod.statusCode).toBe(405);
    expect(wrongMethod.headers.get("Allow")).toBe("GET");
    expect(upstream).not.toHaveBeenCalled();
  });

  it("reads the public GitHub page without credentials and returns only dated counts", async () => {
    const upstream = vi.fn(async () => new Response(markup(), { headers: { "content-type": "text/html" } }));
    vi.stubGlobal("fetch", upstream);
    const result = await request("/api/wrap-calendar?login=ada&year=2024");
    expect(result.statusCode).toBe(200);
    expect(result.headers.get("Cache-Control")).toContain("s-maxage=300");
    expect(JSON.parse(result.body)).toEqual({ login: "ada", year: 2024, daily: days });
    expect(upstream).toHaveBeenCalledWith(new URL("https://github.com/users/ada/contributions?from=2024-01-01&to=2024-12-31"),
      { redirect: "error", signal: expect.any(AbortSignal), headers: { Accept: "text/html", "Accept-Language": "en", "User-Agent": "GitMetrics-Public-Calendar" } });
  });

  it("does not cache errors or expose upstream HTML", async () => {
    for (const [response, status] of [
      [new Response("<h1>Unrelated content</h1>", { headers: { "content-type": "text/html" } }), 502],
      [new Response("big", { headers: { "content-type": "text/html", "content-length": "9999999" } }), 502],
      [new Response("Too many requests", { status: 429 }), 502],
      [new Response("Not found", { status: 404 }), 404],
    ] as const) {
      vi.stubGlobal("fetch", vi.fn(async () => response));
      const result = await request("/api/wrap-calendar?login=ada&year=2024");
      expect(result.statusCode).toBe(status);
      expect(result.headers.get("Cache-Control")).toBe("no-store");
      expect(JSON.parse(result.body)).toEqual({ error: expect.any(String) });
    }
  });

  it("stops downloading oversized calendar bodies even without a content length", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(800 * 1024)); },
      cancel,
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(stream, { headers: { "content-type": "text/html" } })));
    expect((await request("/api/wrap-calendar?login=ada&year=2024")).statusCode).toBe(502);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("can use the corresponding slice of a historical year without sending browser credentials", async () => {
    const mock = vi.fn(async () => Response.json({ login: "ada", year: 2024, daily: days }));
    vi.stubGlobal("fetch", mock);
    const cut = { ...window, lastDay: "2024-02-29" };
    expect(await fetchPublicCalendar("ada", cut, new AbortController().signal)).toEqual(days.slice(0, 60));
    expect(mock).toHaveBeenCalledWith("./api/wrap-calendar?login=ada&year=2024", expect.objectContaining({ credentials: "omit" }));
  });

  it("handles static hosts and incomplete calendars, and forwards caller cancellation", async () => {
    const signal = new AbortController().signal;
    for (const response of [new Response("<html>Vite</html>", { headers: { "content-type": "text/html" } }),
      Response.json({ login: "ada", year: 2024, daily: days.slice(1) }), Response.json({ login: "other", year: 2024, daily: days }),
      Response.json({ login: "ada", year: 2024, daily: days.map((day, i) => i === 3 ? { ...day, count: -5 } : day) })]) {
      vi.stubGlobal("fetch", vi.fn(async () => response));
      expect(await fetchPublicCalendar("ada", window, signal)).toBeNull();
    }
    const aborted = AbortSignal.abort();
    vi.stubGlobal("fetch", vi.fn(async () => { aborted.throwIfAborted(); }));
    await expect(fetchPublicCalendar("ada", window, aborted)).rejects.toMatchObject({ name: "AbortError" });
  });
});
