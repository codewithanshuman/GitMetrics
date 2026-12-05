export const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY = 86_400_000;

export function latestWrapYear(now = new Date()) {
  return now.getUTCFullYear() - Number(now.getUTCMonth() !== 11);
}

export function wrapWindow(year: number, now = new Date()) {
  if (!Number.isInteger(year) || year < 2008 || year > latestWrapYear(now)) {
    throw new Error("Choose a released year. A new GitHub Wrap opens every December.");
  }
  const start = new Date(Date.UTC(year, 0, 1)).toISOString();
  const partial = year === now.getUTCFullYear();
  const end = partial ? now.toISOString() : new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999)).toISOString();
  return { year, start, end, partial, firstDay: start.slice(0, 10), lastDay: end.slice(0, 10) };
}

export type WrapWindow = ReturnType<typeof wrapWindow>;
export type WrapMode = "public" | "connected";
export type Daily = { date: string; count: number };
export interface WrapRepository { name: string; url: string; language: string | null; count: number }
export interface WrapReport {
  mode: WrapMode;
  window: WrapWindow;
  login: string;
  name: string;
  avatar: string;
  joined?: string;
  pulls: number;
  issues: number;
  commits: number | null;
  reviews: number | null;
  repositories: number | null;
  merged: number | null;
  shipping?: import("./shipping").ShippingHighlights;
  daily: Daily[] | null;
  dailySource?: "public-profile";
  previous: number | null;
  previousDaily?: Daily[];
  projects: WrapRepository[];
  activityProjects?: import("./projects").ProjectActivity;
  projectSample: boolean;
  notes: string[];
}

export function normalizeLogin(input: string) {
  const login = input.trim().replace(/^https?:\/\/(?:www\.)?github\.com\//i, "").replace(/^@|\/$/g, "");
  if (!/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login) || login.includes("--")) throw new Error("Enter a GitHub username or profile URL.");
  return login;
}

export function makeDays(window: WrapWindow, input: Daily[]) {
  const counts = new Map(input.map(day => [day.date, day.count]));
  const result: Daily[] = [];
  for (let time = Date.parse(window.firstDay); time <= Date.parse(window.lastDay); time += DAY) {
    const date = new Date(time).toISOString().slice(0, 10);
    result.push({ date, count: counts.get(date) ?? 0 });
  }
  return result;
}

export function summarizeWrap(report: WrapReport) {
  const byMonth = Array<number>(12).fill(0), byWeekday = Array<number>(7).fill(0);
  let active = 0, streak = 0, longest = 0, sum = 0;
  let peak: Daily | undefined;
  for (const day of report.daily ?? []) {
    sum += day.count;
    if (!day.count) {
      streak = 0;
      continue;
    }
    active++;
    streak++;
    longest = Math.max(longest, streak);
    byMonth[Number(day.date.slice(5, 7)) - 1] += day.count;
    byWeekday[new Date(day.date + "T00:00:00Z").getUTCDay()] += day.count;
    if (!peak || day.count > peak.count) peak = day;
  }
  const total = report.daily && report.dailySource !== "public-profile" ? sum : report.pulls + report.issues + (report.commits ?? 0);
  const month = byMonth.indexOf(Math.max(...byMonth));
  const weekday = byWeekday.indexOf(Math.max(...byWeekday));
  const languageCounts = new Map<string, number>();
  for (const project of report.projects) {
    if (project.language) languageCounts.set(project.language, (languageCounts.get(project.language) ?? 0) + project.count);
  }
  const languages = [...languageCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return { total, calendarTotal: sum, active, longest, peak, byMonth, byWeekday, month, weekday, languages };
}

function numberOf(n: number, noun: string, plural = noun + "s") {
  return `${n.toLocaleString()} ${n === 1 ? noun : plural}`;
}

export function wrapPersona(report: WrapReport, s: ReturnType<typeof summarizeWrap>) {
  const pullsAndIssues = `You opened ${numberOf(report.pulls, "pull request")} and ${numberOf(report.issues, "issue")}.`;
  const calendarName = report.mode === "connected" ? "your connected calendar" : report.dailySource === "public-profile"
    ? "your public profile calendar" : "your indexed public activity";
  if (s.total === 0 && s.calendarTotal === 0 && !report.repositories) {
    if (report.commits === null || report.repositories === null) {
      return { name: "The Uncharted Chapter", line: "A few pages are missing from this edition.", evidence: "GitHub returned no activity in the available records and could not confirm all totals.", icon: "search" };
    }
    return { name: "The Quiet Build", line: "Every good story has a quiet chapter. Your next commit is a fine plot twist.", evidence: "The available records show no activity for this period.", icon: "moon" };
  }
  if (s.longest >= 14) return { name: "The Streak Machine", line: "Your calendar has excellent uptime. Your keyboard might need a vacation.", evidence: `Your longest run on ${calendarName} lasted ${numberOf(s.longest, "day")}.`, icon: "flame" };
  if (report.reviews && report.reviews >= Math.max(5, report.pulls)) return { name: "The Merge Whisperer", line: "You made code better one thoughtful comment at a time. LGTM, with feeling.", evidence: `GitHub credited ${numberOf(report.reviews, "pull request review")} and ${numberOf(report.pulls, "opened pull request")}.`, icon: "review" };
  if (report.pulls >= 5 && report.pulls >= report.issues * 2) return { name: "The Shipwright", line: "You kept opening pull requests. The main branch could hear you coming.", evidence: pullsAndIssues, icon: "ship" };
  if (report.issues >= 5 && report.issues > report.pulls) return { name: "The Bug Detective", line: "You made your case, attached the receipts, and left the issue tracker better than you found it.", evidence: pullsAndIssues, icon: "search" };
  if (report.repositories && report.repositories >= 3) return { name: "The Side Quest Collector", line: "Some people make to-do lists. You make repositories.", evidence: report.mode === "connected" ? `GitHub credited ${numberOf(report.repositories, "repository creation contribution")}.` : `You created ${numberOf(report.repositories, "original public repository", "original public repositories")}.`, icon: "folder" };
  if (s.calendarTotal > 0 && s.active >= 5 && s.byWeekday[0] + s.byWeekday[6] > s.calendarTotal / 2) {
    return { name: "The Weekend Wizard", line: "Monday to Friday had the meetings. Saturday and Sunday got the magic.", evidence: `${Math.round(100 * (s.byWeekday[0] + s.byWeekday[6]) / s.calendarTotal)}% of activity on ${calendarName} landed on Saturday or Sunday.`, icon: "spark" };
  }
  const evidence = s.active ? `You had activity on ${numberOf(s.active, "day")} during this period.` :
    report.commits === null ? `${pullsAndIssues} GitHub could not confirm your commit count.` :
    `GitHub found ${numberOf(report.commits, "commit")}, ${numberOf(report.pulls, "pull request")} and ${numberOf(report.issues, "issue")}.`;
  return { name: "The Steady Builder", evidence, line: "A little progress adds up. This year left a trail you can actually see.", icon: "spark" };
}
