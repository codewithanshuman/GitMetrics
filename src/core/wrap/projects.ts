import type { WrapReport } from "./summary";

export const activityKinds = ["commits", "pulls", "issues"] as const;
export type ProjectKind = typeof activityKinds[number];
export type ProjectMetric = "all" | ProjectKind;
type Counts = Record<ProjectKind, number>;

export interface ActivityRepository extends Counts {
  name: string;
}

export interface ProjectActivity {
  repositories: ActivityRepository[];
  totals: Record<ProjectKind, number | null>;
}

interface SearchPage {
  items: readonly unknown[];
  incomplete_results: boolean;
  total_count: number;
}

function repositoryName(value: unknown): value is string {
  if (typeof value !== "string" || !/^[a-z0-9_-]+\/[a-z0-9._-]+$/i.test(value)) return false;
  const [, repo] = value.split("/");
  return repo !== "." && repo !== "..";
}

export function projectUrl(name: string) {
  return repositoryName(name) ? `https://github.com/${name}` : undefined;
}

function repoForItem(item: unknown, kind: ProjectKind) {
  if (!item || typeof item !== "object") return;
  if (kind === "commits") {
    const repo = "repository" in item && item.repository;
    if (repo && typeof repo === "object" && "full_name" in repo && repositoryName(repo.full_name)) {
      if ("private" in repo && repo.private === true) return;
      if ("visibility" in repo && repo.visibility !== "public") return;
      return repo.full_name;
    }
    return;
  }
  if (!("repository_url" in item) || typeof item.repository_url !== "string") return;
  const name = /^https:\/\/api\.github\.com\/repos\/([^?#]+)$/i.exec(item.repository_url)?.[1];
  return repositoryName(name) ? name : undefined;
}

export function collectProjectActivity(commits: SearchPage, pulls: SearchPage, issues: SearchPage): ProjectActivity {
  const pages = { commits, pulls, issues };
  const rows = new Map<string, ActivityRepository>();
  const totals: ProjectActivity["totals"] = { commits: null, pulls: null, issues: null };
  for (const kind of activityKinds) {
    const page = pages[kind];
    if (!page.incomplete_results) totals[kind] = page.total_count;
    for (const item of page.items) {
      const name = repoForItem(item, kind);
      if (!name) continue;
      const key = name.toLowerCase();
      const row = rows.get(key) ?? { name, commits: 0, pulls: 0, issues: 0 };
      row[kind]++;
      rows.set(key, row);
    }
  }
  return { repositories: [...rows.values()], totals };
}

export function activityCount(row: ActivityRepository, metric: ProjectMetric) {
  return metric === "all" ? row.commits + row.pulls + row.issues : row[metric];
}

export function projectRanking(report: WrapReport, metric: ProjectMetric) {
  const connected = report.mode === "connected";
  const data = connected ? report.projects.filter(row => projectUrl(row.name))
    .map(row => ({ name: row.name, commits: row.count, pulls: 0, issues: 0 })) : report.activityProjects?.repositories ?? [];
  const kinds = metric === "all" ? activityKinds : [metric];
  const ranked = data.filter(row => activityCount(row, metric) > 0).sort((a, b) =>
    activityCount(b, metric) - activityCount(a, metric) || a.name.localeCompare(b.name));
  const observed = ranked.reduce((sum, row) => sum + activityCount(row, metric), 0);
  const publicTotals = kinds.map(kind => report.activityProjects?.totals[kind]);
  const total = connected ? report.commits : publicTotals.reduce<number | null>(
    (sum, value) => sum == null || value == null ? null : sum + value, 0);
  return { ranked, observed, total };
}
