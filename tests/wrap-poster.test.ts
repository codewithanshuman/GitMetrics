import { describe, expect, it } from "vitest";
import { posterContent, publicWrapLink } from "../src/lib/wrapShare";
import { makeDays, wrapWindow, type WrapReport } from "../src/core/wrap/summary";

const window = wrapWindow(2024, new Date("2024-12-04T03:00:00.000Z"));
const report: WrapReport = {
  mode: "public", window, login: "electra", name: "Electra", avatar: "", pulls: 9, issues: 1,
  commits: null, reviews: null, repositories: 0, merged: 1, daily: null, previous: null,
  projects: [], projectSample: true, notes: [],
};

describe("share posters", () => {
  it("builds a public link containing just the route, account and year", () => {
    expect(publicWrapLink(report, "https://example.com/sub/?token=fixture#another-section")).toBe("https://example.com/sub/#wrap/2024/electra");
  });

  it("uses known aggregates when daily coverage or commits are unavailable", () => {
    const result = posterContent(report, "activity");
    expect(result.heading).toEqual(["Activity", "mix."]);
    expect(result.bars).toEqual([{ label: "PRs", value: 9 }, { label: "Issues", value: 1 }]);
    expect(result.stats[0]).toEqual({ label: "public PRs and issues opened", value: 10 });
    expect(result.description).toContain("through Dec 4, 2024 UTC");
  });

  it("represents a genuinely quiet calendar without manufacturing activity", () => {
    const quiet = { ...report, daily: makeDays(window, []), commits: 0, pulls: 0, issues: 0, merged: 0 };
    expect(posterContent(quiet, "builder").heading.join(" ")).toBe("The Quiet Build");
    const activity = posterContent(quiet, "activity");
    expect(activity.bars).toHaveLength(12);
    expect(activity.bars.every(bar => bar.value === 0)).toBe(true);
    expect(activity.heading).toEqual(["0 active", "days."]);
  });

  it("acknowledges incomplete coverage when the available search results are empty", () => {
    const partial = { ...report, pulls: 0, issues: 0, merged: 0 };
    expect(posterContent(partial, "builder").heading.join(" ")).toBe("The Uncharted Chapter");
  });

  it("keeps the public search total separate from public profile calendar totals", () => {
    const profile: WrapReport = {
      ...report, dailySource: "public-profile", daily: makeDays(window, [{ date: "2024-11-06", count: 35 }]),
    };
    const activity = posterContent(profile, "activity");
    expect(activity.stats[0]).toEqual({ label: "public profile contributions", value: 35 });
    expect(activity.heading).toEqual(["1 active", "day."]);
    expect(posterContent(profile, "builder").stats[0].value).toBe(10);
  });
});
