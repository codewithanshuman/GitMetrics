import { afterEach, describe, expect, it, vi } from "vitest";
import { loadWrap } from "../src/core/wrap/github";
import { summarizeShipping, type PullEvidence } from "../src/core/wrap/shipping";
import { makeDays, summarizeWrap, wrapPersona, wrapWindow, type WrapReport } from "../src/core/wrap/summary";

const now = new Date("2025-12-05T12:00:00Z");
const window = wrapWindow(2025, now);
const opened = "2025-02-01T00:00:00Z";

function pull(number: number, extra: Partial<PullEvidence> = {}): PullEvidence {
  return { title: "Change " + number, url: "https://github.com/ada/lab/pull/" + number, createdAt: opened, ...extra };
}
const first = pull(1, { mergedAt: "2025-02-01T01:00:00Z", comments: 12 });
const second = pull(2, { mergedAt: "2025-02-01T04:00:00Z" });
const latest = pull(3, { createdAt: "2025-12-05T10:00:00Z", mergedAt: "2025-12-06T10:00:00Z" });

afterEach(() => vi.unstubAllGlobals());

describe("pull request highlights", () => {
  it("ranks actual public PRs and computes the median of only eligible in-period merges", () => {
    const highlight = summarizeShipping([first, second, latest, pull(4, {createdAt: "2024-12-31T12:00:00Z"}),
      pull(5, {createdAt: "2026-01-03T12:00:00Z"}), pull(6, {url: "https://example.org/ada/lab/pull/6"}),
      pull(7, {url: "https://github.com/ada/../pull/7"}), { ...first, url: first.url.replace("ada", "Ada") }], true, window);
    expect(highlight).toMatchObject({sampled: 3, capped: true, merged: 2, medianMergeMs: 2.5 * 3600_000,
      latest: {number: "3", mergeMs: null}, fastest: {number: "1", mergeMs: 3600_000}, discussed: {number: "1", comments: 12}});
    expect(summarizeShipping([pull(1)], false, window)).toMatchObject({sampled: 1, discussed: null, fastest: null, medianMergeMs: null});
  });

  it("takes public highlights from the same anonymous search used to count PRs", async () => {
    const mock = vi.fn((input: string, options: RequestInit) => {
      const url = new URL(input);
      expect(new Headers(options.headers).has("Authorization")).toBe(false);
      if (url.pathname === "/users/ada") return Response.json({login:"ada", type:"User", created_at:"2024-01-01"});
      if (url.pathname.endsWith("/repos")) return Response.json([]);
      const isPull = url.searchParams.get("q")?.includes("is:pr") && !url.searchParams.get("q")?.includes("is:merged");
      const items = isPull ? [first, second, latest].map(row => ({
        created_at: row.createdAt, html_url: row.url, comments: row.comments, title: row.title,
        repository_url: "https://api.github.com/repos/ada/lab", pull_request: { merged_at: row.mergedAt }
      })) : [];
      return Response.json({total_count: isPull ? 125 : 0, items, incomplete_results: false});
    });
    vi.stubGlobal("fetch", mock);
    const report = await loadWrap("ada", 2025, "public", "never-sent", new AbortController().signal, now);
    expect(report.shipping).toMatchObject({sampled: 3, capped: true, merged: 2, medianMergeMs: 9_000_000});
    expect(report.activityProjects?.repositories).toEqual([{name:"ada/lab", commits:0, pulls:3, issues:0}]);
    expect(mock).toHaveBeenCalledTimes(6);
  });

  it.each([false, true])("keeps restricted PRs and repos out of connected reports (shipping outage %s)", async unavailable => {
    const repo = (visibility?: string) => ({repository: {
      nameWithOwner: visibility === "PUBLIC" ? "ada/lab" : "ada/restricted", url: "", visibility,
      primaryLanguage: {name:"Rust"}
    }, contributions:{totalCount:2}});
    const calendar = {totalContributions: 5, weeks: [{contributionDays:[{date: "2025-02-01", contributionCount:5}]}]};
    const previousCalendar = {totalContributions: 3, weeks:[{contributionDays:[{date:"2024-12-05", contributionCount:3}]}]};
    const mock = vi.fn((_url: string, opts: RequestInit) => {
      const {query, variables} = JSON.parse(String(opts.body));
      if (query.includes("PublicWrapPulls")) {
        if (unavailable) return new Response(null, { status: 503 });
        const node = (visibility?: string) => ({
          ...(visibility === "PUBLIC" ? first : pull(2, {title:"Private title", comments:100})),
          comments:{totalCount:visibility === "PUBLIC" ? 12 : 100}, repository:{visibility}
        });
        return Response.json({ data:{search:{nodes:[node("PUBLIC"), node("PRIVATE"), node("INTERNAL"), node(undefined)], pageInfo:{hasNextPage:true}}}});
      }
      expect(variables.prevTo).toBe("2024-12-05T12:00:00.000Z");
      return Response.json({data:{user:{login:"ada", name:"Ada", avatarUrl:"", createdAt:"2024-12-05T00:00:00Z",
        current:{contributionCalendar:calendar,totalCommitContributions:2,totalPullRequestContributions:1,
          totalIssueContributions:1,totalPullRequestReviewContributions:1,totalRepositoryContributions:0,
          commitContributionsByRepository:[repo("PUBLIC"),repo("PRIVATE"),repo("INTERNAL"),repo(undefined)]},
        previous:{contributionCalendar:previousCalendar}}}}, {headers:{"x-ratelimit-remaining":"0"}});
    });
    vi.stubGlobal("fetch",mock);
    const result = await loadWrap("ada",2025,"connected","test",new AbortController().signal,now);
    expect(result.projects.map(row => row.name)).toEqual(["ada/lab"]);
    expect(result.previousDaily?.at(-1)).toEqual({date:"2024-12-05",count:3});
    expect(result.daily?.reduce((n, day) => n + day.count, 0)).toBe(5);
    if (unavailable) expect(result.shipping).toBeUndefined();
    else expect(result.shipping).toMatchObject({sampled:1, capped:true, discussed:{title:first.title, comments:12}});
    expect(JSON.stringify(result)).not.toContain("Private title");
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("explains calendar-based personas without inflating indexed search totals", () => {
    const weekendDays = ["01-04", "01-05", "01-11", "01-12", "01-18"];
    const report: WrapReport = { mode: "public", window, login: "ada", name: "Ada", avatar: "",
      commits:0, pulls:0, issues:0, reviews:null, merged:null, repositories:0, previous:null, projects:[],
      dailySource:"public-profile", daily:makeDays(window, weekendDays.map(date => ({date:"2025-"+date, count:3}))),
      projectSample:false, notes:[] };
    const summary = summarizeWrap(report);
    expect(summary).toMatchObject({total:0, calendarTotal:15, active:5});
    expect(wrapPersona(report,summary)).toMatchObject({name:"The Weekend Wizard",evidence:expect.stringContaining("100%")});
  });
});
