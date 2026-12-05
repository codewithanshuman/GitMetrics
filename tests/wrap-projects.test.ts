import { describe, expect, it } from "vitest";
import { collectProjectActivity, projectRanking, projectUrl } from "../src/core/wrap/projects";
import { type WrapReport, wrapWindow } from "../src/core/wrap/summary";

const page = (items: unknown[], total_count = items.length, incomplete_results = false) => ({ items, total_count, incomplete_results });
const contribution = (name: string) => ({ repository_url: "https://api.github.com/repos/" + name });
const commit = (full_name: string) => ({ repository: { full_name, private: false } });

function report(): WrapReport {
  return {
    mode: "public", window: wrapWindow(2024, new Date("2025-12-03")), login: "Ada", name: "", avatar: "",
    pulls: 2, issues: 1, commits: 180, reviews: null, repositories: 0, merged: 0, daily: null, previous: null,
    projects: [], projectSample: false, notes: [],
    activityProjects: collectProjectActivity(page([commit("Org/Kernel"), commit("ada/new")], 180),
      page([contribution("org/kernel"), contribution("other-org/api.lib")]), page([contribution("other-org/api.lib")])),
  };
}

describe("Wrap repository activity", () => {
  it("includes work in existing repositories and ranks each activity type independently", () => {
    const wrap = report();
    expect(projectRanking(wrap, "all")).toEqual({
      ranked: [
        { name: "Org/Kernel", commits: 1, pulls: 1, issues: 0 },
        { name: "other-org/api.lib", commits: 0, pulls: 1, issues: 1 },
        { name: "ada/new", commits: 1, pulls: 0, issues: 0 },
      ], observed: 5, total: 183,
    });
    expect(projectRanking(wrap, "issues")).toMatchObject({ ranked: [{ name: "other-org/api.lib" }], observed: 1, total: 1 });
  });

  it("rejects unsafe paths, non-public commit repositories and foreign repository hosts", () => {
    const wrap = report();
    wrap.activityProjects = collectProjectActivity(page([commit("unsafe/.."), { repository: { full_name: "ada/private", private: true } },
      { repository: { full_name: "ada/internal", visibility: "internal" } }]), page([contribution("bad/path/extra"),
      { repository_url: "https://api.github.com.evil.com/repos/ada/other" },
      { repository_url: "https://api.github.com/repos/ada/test?key=data" }]), page([contribution("ada/.github")]));
    expect(projectRanking(wrap, "all")).toMatchObject({ ranked: [{ name: "ada/.github" }], observed: 1, total: 7 });
    expect(projectUrl("ada/.github")).toBe("https://github.com/ada/.github");
    expect(projectUrl("https://evil.test")).toBeUndefined();
    expect(projectUrl("ada/..")).toBeUndefined();
  });

  it("marks incomplete search totals as unavailable, keeping usable sampled activity", () => {
    const wrap = report();
    wrap.activityProjects = collectProjectActivity(page([commit("ada/proj")], 1, true), page([]), page([]));
    expect(projectRanking(wrap, "all")).toMatchObject({ total: null, observed: 1 });
    expect(projectRanking(wrap, "issues")).toMatchObject({ total: 0, ranked: [] });
  });

  it("uses the connected dataset independently and reports how many commits the public list accounts for", () => {
    const wrap = report();
    wrap.mode = "connected";
    wrap.projects = [{ name: "ada/lab", count: 9, language: "CSS", url: "" }];
    expect(projectRanking(wrap, "commits")).toEqual({ ranked: [{ name: "ada/lab", commits: 9, pulls: 0, issues: 0 }], observed: 9, total: 180 });
  });
});
