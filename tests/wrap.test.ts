import { afterEach, describe, expect, it, vi } from "vitest";
import { loadWrap } from "../src/core/wrap/github";
import { latestWrapYear, makeDays, normalizeLogin, summarizeWrap, wrapPersona, wrapWindow } from "../src/core/wrap/summary";

const now = new Date("2026-12-04T08:30:00Z");
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const profile = { login: "ada", name: "Ada", avatar_url: "https://avatars.githubusercontent.com/u/1", type: "User", created_at: "2020-01-01T00:00:00Z" };
const repo = { full_name: "ada/lab", html_url: "https://github.com/ada/lab", language: "TypeScript", fork: false, created_at: "2026-05-01T00:00:00Z", stargazers_count: 10 };

afterEach(() => vi.unstubAllGlobals());

describe("GitHub Wrap", () => {
  it("releases each December and preserves completed calendar years", () => {
    expect(latestWrapYear(new Date("2026-11-30T23:59:59Z"))).toBe(2025);
    expect(latestWrapYear(new Date("2026-12-01T00:00:00Z"))).toBe(2026);
    expect(latestWrapYear(new Date("2027-01-01T00:00:00Z"))).toBe(2026);
    expect(wrapWindow(2026, now)).toMatchObject({ firstDay: "2026-01-01", lastDay: "2026-12-04", partial: true });
    expect(wrapWindow(2025, now)).toMatchObject({ lastDay: "2025-12-31", partial: false });
    expect(() => wrapWindow(2027, now)).toThrow("released year");
    expect(makeDays(wrapWindow(2024, now), [])).toHaveLength(366);
    expect(normalizeLogin("https://github.com/Ada/")).toBe("Ada");
    expect(() => normalizeLogin("https://github.com/ada/repo")).toThrow("username");
  });

  it("combines public search results, dates and repository highlights without sending credentials", async () => {
    vi.stubGlobal("fetch", vi.fn((input: string, options: RequestInit) => {
      const url = new URL(input);
      expect(options.headers).not.toHaveProperty("Authorization");
      if (url.pathname.endsWith("/repos")) return json([repo, { ...repo, fork: true }, { ...repo, created_at: "2025-12-31T23:59:59Z" }]);
      if (url.pathname.startsWith("/users/")) return json(profile);
      const q = url.searchParams.get("q")!;
      expect(q).toContain("is:public");
      expect(q).toContain("2026-01-01..2026-12-04");
      const items = url.pathname.endsWith("/commits") ? [{ commit: { author: { date: "2026-06-01T20:00:00-04:00" } } }] :
        q.includes("is:issue") ? [{ created_at: "2026-06-03T00:00:00Z" }] : [{ created_at: "2026-06-01T00:00:00Z" }];
      return json({ total_count: items.length, incomplete_results: false, items });
    }));
    const report = await loadWrap("ada", 2026, "public", "unused", new AbortController().signal, now);
    expect(report).toMatchObject({ mode: "public", pulls: 1, issues: 1, merged: 1, commits: 1, repositories: 1 });
    const summary = summarizeWrap(report);
    expect(summary).toMatchObject({ total: 3, active: 3, longest: 3, month: 5, languages: [["TypeScript", 1]] });
    expect(summary.byMonth[5]).toBe(3);
    expect(wrapPersona(report, summary).name).toBe("The Steady Builder");
  });

  it("keeps public totals and omits calendar estimates when search results are capped", async () => {
    vi.stubGlobal("fetch", vi.fn((input: string) => {
      const url = new URL(input);
      if (url.pathname.endsWith("/repos")) return json([]);
      if (url.pathname.startsWith("/users/")) return json(profile);
      const total_count = url.pathname.endsWith("/commits") ? 777 : 0;
      return json({ total_count, incomplete_results: false, items: [] });
    }));
    const report = await loadWrap("ada", 2026, "public", "", new AbortController().signal, now);
    expect(report.daily).toBeNull();
    expect(summarizeWrap(report).total).toBe(777);
    expect(report.notes.join(" ")).toContain("up to 100 per type");
  });

  it("reads connected calendar, prior window, and public repo highlights from GitHub", async () => {
    const fetch = vi.fn((_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body));
      if (body.query.includes("PublicWrapPulls")) return json({ data: { search: { nodes: [], pageInfo: { hasNextPage: false } } } });
      expect(body.variables).toEqual({
        login: "ada", from: "2026-01-01T00:00:00.000Z", to: "2026-12-04T08:30:00.000Z",
        prevFrom: "2025-01-01T00:00:00.000Z", prevTo: "2025-12-04T08:30:00.000Z",
      });
      expect(options.headers).toHaveProperty("Authorization", "Bearer fixture");
      return json({
        data: { user: {
          login: "ada", name: "Ada", avatarUrl: "", createdAt: profile.created_at,
          previous: { contributionCalendar: { totalContributions: 5 } },
          current: {
            totalCommitContributions: 5, totalPullRequestContributions: 1, totalIssueContributions: 1,
            totalPullRequestReviewContributions: 8, totalRepositoryContributions: 1,
            contributionCalendar: { totalContributions: 15, weeks: [{ contributionDays: [
              { date: "2025-12-31", contributionCount: 12 },
              { date: "2026-01-01", contributionCount: 7 },
              { date: "2026-01-02", contributionCount: 8 },
            ] }] },
            commitContributionsByRepository: [
              { repository: { nameWithOwner: "ada/lab", url: repo.html_url, visibility: "PUBLIC", primaryLanguage: { name: "TypeScript" } }, contributions: { totalCount: 3 } },
              { repository: { nameWithOwner: "ada/private", url: "", visibility: "PRIVATE", primaryLanguage: null }, contributions: { totalCount: 2 } },
            ],
          },
        } },
      });
    });
    vi.stubGlobal("fetch", fetch);
    const report = await loadWrap("ada", 2026, "connected", "fixture", new AbortController().signal, now);
    expect(fetch.mock.calls[0][0]).toBe("https://api.github.com/graphql");
    expect(report.projects.map(row => row.name)).toEqual(["ada/lab"]);
    expect(report.previous).toBe(5);
    const summary = summarizeWrap(report);
    expect(summary).toMatchObject({ total: 15, longest: 2, peak: { date: "2026-01-02", count: 8 } });
    expect(wrapPersona(report, summary).name).toBe("The Merge Whisperer");
  });

  it("reports auth and account errors separately", async () => {
    const signal = new AbortController().signal;
    await expect(loadWrap("ada", 2026, "connected", "", signal, now)).rejects.toThrow("token");
    vi.stubGlobal("fetch", vi.fn(() => json({ ...profile, type: "Organization" })));
    await expect(loadWrap("ada", 2026, "public", "", signal, now)).rejects.toThrow("personal accounts");
    vi.stubGlobal("fetch", vi.fn(() => json(profile, 404)));
    await expect(loadWrap("ada", 2026, "public", "", signal, now)).rejects.toThrow("couldn’t find");
  });
});
