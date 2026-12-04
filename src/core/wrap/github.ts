import { API, client, RateLimitError } from "../github";
import { makeDays, normalizeLogin, wrapWindow, type Daily, type WrapMode, type WrapReport, type WrapWindow } from "./summary";

interface Profile { login: string; name: string | null; avatar_url: string; type: string; created_at: string }
interface Search<Item = { created_at: string }> { total_count: number; incomplete_results: boolean; items: Item[] }
type CommitSearch = Search<{ commit: { author: { date: string } } }>;
interface Repo {
  full_name: string; html_url: string; fork: boolean; created_at: string; language: string | null; stargazers_count: number;
}
interface Calendar { totalContributions: number; weeks: { contributionDays: { date: string; contributionCount: number }[] }[] }
interface Collection {
  totalCommitContributions: number;
  totalPullRequestContributions: number;
  totalIssueContributions: number;
  totalPullRequestReviewContributions: number;
  totalRepositoryContributions: number;
  contributionCalendar: Calendar;
  commitContributionsByRepository: {
    repository: { nameWithOwner: string; url: string; isPrivate: boolean; primaryLanguage: { name: string } | null };
    contributions: { totalCount: number };
  }[];
}

const connectedQuery = (compare: boolean) => `query Wrap($login: String!, $from: DateTime!, $to: DateTime!${compare ? ", $prevFrom: DateTime!, $prevTo: DateTime!" : ""}) {
  user(login: $login) {
    login name avatarUrl createdAt
    current: contributionsCollection(from: $from, to: $to) {
      totalCommitContributions totalPullRequestContributions totalIssueContributions
      totalPullRequestReviewContributions totalRepositoryContributions
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
      commitContributionsByRepository(maxRepositories: 25) {
        repository { nameWithOwner url isPrivate primaryLanguage { name } }
        contributions { totalCount }
      }
    }
    ${compare ? "previous: contributionsCollection(from: $prevFrom, to: $prevTo) { contributionCalendar { totalContributions } }" : ""}
  }
}`;

function datedNotes(window: WrapWindow) {
  const notes = ["Dates and calendar calculations use UTC."];
  if (window.partial) notes.push("This year updates through today. It includes activity received from GitHub so far.");
  return notes;
}

async function publicWrap(login: string, window: WrapWindow, signal: AbortSignal): Promise<WrapReport> {
  const gh = client("", signal);
  async function get<T>(path: string) {
    const response = await gh.api(path);
    if (gh.limited(response) || response.status === 429 || (response.status === 403 && response.headers.has("retry-after"))) throw new RateLimitError(Number(response.headers.get("x-ratelimit-reset")) || undefined);
    if (response.status === 404) throw new Error("GitHub couldn’t find that account. Check the username and try again.");
    if (!response.ok) throw new Error(`GitHub couldn’t load this public Wrap (HTTP ${response.status}). Try again in a moment.`);
    return response.json() as Promise<T>;
  }
  const profile = await get<Profile>("/users/" + encodeURIComponent(login));
  if (profile.type !== "User") throw new Error("GitHub Wrap is available for personal accounts. Enter a GitHub username.");
  if (profile.created_at.slice(0, 10) > window.lastDay) throw new Error(`@${profile.login} joined GitHub after ${window.year}.`);
  const range = window.firstDay + ".." + window.lastDay;
  const search = (query: string, size: number) => get<Search>("/search/issues?" + new URLSearchParams({
    q: `author:${login} is:public created:${range} ${query}`, per_page: String(size), sort: "created", order: "desc",
  }));
  const notes = [
    ...datedNotes(window),
    "Public activity uses GitHub Search results for indexed commits on default branches, plus issues and pull requests opened in this year. It excludes reviews and private contributions.",
    "Merged counts are for pull requests opened and merged within the selected date range.",
  ];
  const commitQuery = new URLSearchParams({
    q: `author:${login} author-date:${range} is:public`, per_page: "100", sort: "author-date", order: "desc",
  });
  const [pull, issue, merged, projects, commits] = await Promise.all([
    search("is:pr", 100), search("is:issue", 100),
    search(`is:pr is:merged merged:${range}`, 1), getProjects(),
    get<CommitSearch>("/search/commits?" + commitQuery),
  ]);

  if (pull.incomplete_results || issue.incomplete_results) throw new Error("GitHub returned an incomplete search. Try again to generate an accurate public Wrap.");
  const allItems = !commits.incomplete_results && commits.items.length === commits.total_count &&
    pull.items.length === pull.total_count && issue.items.length === issue.total_count;
  const counts = new Map<string, number>();
  let datesCovered = allItems;
  if (allItems) {
    const timestamps = [...pull.items, ...issue.items].map(item => item.created_at)
      .concat(commits.items.map(item => item.commit.author.date));
    for (const timestamp of timestamps) {
      const instant = new Date(timestamp);
      if (!Number.isFinite(instant.getTime())) { datesCovered = false; break; }
      const date = instant.toISOString().slice(0, 10);
      if (date < window.firstDay || date > window.lastDay) { datesCovered = false; break; }
      counts.set(date, (counts.get(date) ?? 0) + 1);
    }
  }
  if (!datesCovered) notes.push("A public daily calendar is shown when GitHub returns dates in the selected UTC window for all search results, up to 100 per type.");
  if (commits.incomplete_results) notes.push("GitHub did not return a complete public commit count.");
  if (merged.incomplete_results) notes.push("GitHub did not return a complete merged pull request count.");
  if (projects.capped) notes.push("Repository highlights include up to 300 of this user's newest public repositories.");
  return {
    mode: "public", window, login: profile.login, name: profile.name || profile.login, avatar: profile.avatar_url,
    pulls: pull.total_count, issues: issue.total_count, merged: merged.incomplete_results ? null : merged.total_count,
    commits: commits.incomplete_results ? null : commits.total_count, reviews: null, repositories: projects.capped ? null : projects.items.length, previous: null,
    daily: datesCovered ? makeDays(window, [...counts].map(([date, count]) => ({ date, count }))) : null,
    projects: projects.items.map(repo => ({ name: repo.full_name, url: repo.html_url, language: repo.language, count: 1 })),
    projectSample: projects.capped, notes,
  };

  async function getProjects() {
    const items: Repo[] = [];
    let capped = true;
    const start = Date.parse(window.start), end = Date.parse(window.end);
    for (let page = 1; page <= 3; page++) {
      const repos = await get<Repo[]>(`/users/${encodeURIComponent(login)}/repos?type=owner&sort=created&direction=desc&per_page=100&page=${page}`);
      items.push(...repos.filter(repo => {
        const created = Date.parse(repo.created_at);
        return !repo.fork && created >= start && created <= end;
      }));
      if (repos.length < 100 || repos.some(repo => repo.created_at.slice(0, 10) < window.firstDay)) {
        capped = false;
        break;
      }
    }
    items.sort((a, b) => b.stargazers_count - a.stargazers_count || a.full_name.localeCompare(b.full_name));
    return { items, capped };
  }
}

async function connectedWrap(login: string, window: WrapWindow, token: string, signal: AbortSignal): Promise<WrapReport> {
  if (!token) throw new Error("Connect a GitHub token in Settings to use the contribution calendar.");
  const compare = window.year > 2008;
  const variables = {
    login, from: window.start, to: window.end,
    ...(compare ? { prevFrom: window.start.replace(/^\d{4}/, String(window.year - 1)), prevTo: window.end.replace(/^\d{4}/, String(window.year - 1)) } : {}),
  };
  const response = await fetch(API.base + "/graphql", {
    method: "POST", signal, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: connectedQuery(compare), variables }),
  });
  if (response.status === 401) throw new Error("GitHub rejected the token. Update it in Settings or use public activity.");
  if (response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0") {
    throw new RateLimitError(Number(response.headers.get("x-ratelimit-reset")) || undefined);
  }
  const result = await response.json() as { data?: { user: {
    login: string; name: string | null; avatarUrl: string; createdAt: string;
    current: Collection; previous?: { contributionCalendar: Calendar };
  } | null }; errors?: { message: string; type?: string }[] };
  if (result.errors?.some(error => error.type === "RATE_LIMITED")) throw new RateLimitError();
  const user = result.data?.user;
  if (!user && result.errors?.some(error => error.type === "NOT_FOUND")) throw new Error("GitHub couldn’t find that account.");
  if (!response.ok || result.errors?.length || !user) throw new Error("GitHub couldn’t read that contribution calendar. Check your token’s access or try public activity.");
  if (user.createdAt.slice(0, 10) > window.lastDay) throw new Error(`@${user.login} joined GitHub after ${window.year}.`);
  const { current } = user;
  const data: Daily[] = current.contributionCalendar.weeks.flatMap(week =>
    week.contributionDays.map(day => ({ date: day.date, count: day.contributionCount })));
  const notes = [
    ...datedNotes(window),
    "Connected activity follows GitHub’s contribution calendar rules and token visibility. Activity categories may differ from calendar totals.",
    "Repository and language highlights use up to 25 commit-contributing repositories returned by GitHub. Private repository names are omitted.",
  ];
  return {
    mode: "connected", window, login: user.login, name: user.name || user.login, avatar: user.avatarUrl,
    pulls: current.totalPullRequestContributions, issues: current.totalIssueContributions,
    commits: current.totalCommitContributions, reviews: current.totalPullRequestReviewContributions,
    repositories: current.totalRepositoryContributions, merged: null, daily: makeDays(window, data),
    previous: user.createdAt.slice(0, 10) < (variables.prevTo ?? "").slice(0, 10) ? user.previous?.contributionCalendar.totalContributions ?? null : null,
    projects: current.commitContributionsByRepository.filter(item => !item.repository.isPrivate && item.contributions.totalCount > 0)
      .map(({ repository, contributions }) => ({ name: repository.nameWithOwner, url: repository.url, language: repository.primaryLanguage?.name ?? null, count: contributions.totalCount }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    projectSample: true, notes,
  };
}

export function loadWrap(input: string, year: number, mode: WrapMode, token: string, signal: AbortSignal, now = new Date()) {
  const login = normalizeLogin(input), window = wrapWindow(year, now);
  return mode === "connected" ? connectedWrap(login, window, token, signal) : publicWrap(login, window, signal);
}
