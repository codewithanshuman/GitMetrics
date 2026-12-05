import { useEffect, useRef, useState, type FormEvent } from "react";
import { Activity, ArrowRight, CalendarDays, CircleHelp, GitPullRequest, UserRound } from "lucide-react";
import { useApp } from "../app/App";
import { errorText, isLimit } from "../app/analysis";
import { loadWrap } from "../core/wrap/github";
import { fetchPublicCalendar } from "../core/wrap/publicCalendar";
import { latestWrapYear, months, normalizeLogin, summarizeWrap, weekdays, type WrapMode, type WrapReport } from "../core/wrap/summary";
import { fmt } from "../lib/util";
import { ComparisonChapter } from "./wrap/ComparisonChapter";
import { MomentumChapter } from "./wrap/MomentumChapter";
import { OverviewChapter } from "./wrap/OverviewChapter";
import { ProjectsChapter } from "./wrap/ProjectsChapter";
import { ShareChapter } from "./wrap/ShareChapter";
import { ShippingChapter } from "./wrap/ShippingChapter";
import { StoryDeck } from "./wrap/StoryDeck";
import { WrapHero } from "./wrap/WrapHero";
import "./wrap.css";

const prettyDay = (day: string) => new Intl.DateTimeFormat(undefined, { timeZone: "UTC", month: "short", day: "numeric" })
  .format(new Date(day + "T00:00:00Z"));

export function WrapPage({ initialLogin = "", initialYear }: { initialLogin?: string; initialYear?: number }) {
  const { token, openSettings } = useApp();
  const latest = latestWrapYear();
  const [login, setLogin] = useState(initialLogin);
  const [year, setYear] = useState(initialYear && initialYear >= 2008 && initialYear <= latest ? initialYear : latest);
  const [mode, setMode] = useState<WrapMode>("public");
  const [report, setReport] = useState<WrapReport>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const controller = useRef<AbortController>();
  const reportHeading = useRef<HTMLHeadingElement>(null);

  const incompleteYear = new Date().getUTCFullYear() === year;

  useEffect(() => {
    document.title = "GitHub Wrap · GitMetrics";
    if (initialLogin && initialYear) void run(initialLogin, initialYear, "public");
    return () => controller.current?.abort();
  }, [initialLogin, initialYear]);

  useEffect(() => {
    if (report) reportHeading.current?.focus();
  }, [report]);

  async function run(value: string, selectedYear: number, selectedMode: WrapMode) {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setError("");
    setRateLimited(false);
    setReport(undefined);
    setLoading(true);
    try {
      const clean = normalizeLogin(value);
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(25_000)]);
      let data = await loadWrap(clean, selectedYear, selectedMode, token, signal);
      if (data.mode === "public" && !data.daily) {
        const daily = await fetchPublicCalendar(data.login, data.window, request.signal);
        if (daily) data = { ...data, daily, dailySource: "public-profile", notes: [...data.notes,
          "Daily charts use the public GitHub profile calendar when search results omit dates. This can include anonymous counts of private work the account owner shares publicly. Overview and project totals still use public search."
        ] };
      }
      if (!request.signal.aborted) setReport(data);
    } catch (reason) {
      if (!request.signal.aborted) {
        setError((reason as Error).name === "TimeoutError" ? "GitHub took too long to respond. Try building your Wrap again." :
          errorText(reason, "loading GitHub Wrap"));
        setRateLimited(isLimit(reason));
      }
    } finally {
      if (controller.current === request) {
        request.abort();
        controller.current = undefined;
        setLoading(false);
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(login, year, mode);
  }

  return <div className="page github-wrap">
    <WrapHero year={year} />
    <form className="wrap-form" onSubmit={submit}>
      <div className="wrap-fields">
        <label><span id="wrap-account-label">GitHub account</span>
          <span className="wrap-user-field"><UserRound size={17} aria-hidden="true" /><input aria-labelledby="wrap-account-label" required placeholder="Username or GitHub profile URL" value={login}
            onChange={event => setLogin(event.target.value)} autoComplete="off" spellCheck={false} maxLength={120} disabled={loading} /></span>
        </label>
        <label><span id="wrap-year-label">Year</span><select aria-labelledby="wrap-year-label" value={year} onChange={event => setYear(Number(event.target.value))} disabled={loading}>
          {Array.from({ length: Math.max(1, latest - 2007) }, (_, index) => latest - index).map(value => <option key={value}>{value}</option>)}
        </select></label>
        <label><span id="wrap-source-label">Data source</span><select aria-labelledby="wrap-source-label" value={mode} onChange={event => setMode(event.target.value as WrapMode)} disabled={loading}>
          <option value="public">Public activity</option>
          <option value="connected">Contribution calendar</option>
        </select></label>
        <button className="wrap-primary" disabled={loading || (mode === "connected" && !token)}>Build my Wrap <ArrowRight size={17} aria-hidden="true" /></button>
      </div>
      <div className="wrap-form-note">
        <CalendarDays size={16} aria-hidden="true" />
        <p>{incompleteYear ? `${year} updates through December 31 UTC.` : "A new Wrap opens each December. Past years stay available."}
          {" "}{mode === "public" ? "Public mode uses GitHub search and public profile data." :
            "The contribution calendar uses your GitHub token and may include activity visible only to you."}</p>
      </div>
      {mode === "connected" && !token && <button type="button" className="btn sm" onClick={openSettings}>Connect a GitHub token</button>}
      {loading && <div className="wrap-load"><span className="wrap-spinner" aria-hidden="true" /><p role="status">Gathering your GitHub activity…</p>
        <button className="btn sm" type="button" onClick={() => { controller.current?.abort(); controller.current = undefined; setLoading(false); }}>Cancel</button>
      </div>}
      {error && <div className="wrap-error" role="alert"><p>{error}</p>
        {mode === "connected" && <button type="button" className="btn sm" onClick={() => { setMode("public"); void run(login, year, "public"); }}>Try public activity</button>}
        {rateLimited && mode === "public" && token && <button type="button" className="btn sm" onClick={() => {
          setMode("connected"); void run(login, year, "connected");
        }}>Use connected calendar</button>}
        {(mode === "connected" || rateLimited) && <button type="button" className="btn sm" onClick={openSettings}>GitHub settings</button>}
      </div>}
    </form>
    {report && <section className="wrap-report" aria-labelledby="wrap-report-heading">
      <header className="wrap-report-head">
        <div className="wrap-profile">
          {report.avatar && <img src={report.avatar} width="52" height="52" alt="" />}
          <div>
          <span className="wrap-scope"><span />{report.mode === "connected" ? "Contribution calendar" : "Public activity"}</span>
          <h2 id="wrap-report-heading" ref={reportHeading} tabIndex={-1}>{report.window.year} Wrap for @{report.login}</h2>
          <p>{report.name !== report.login && `${report.name} · `}{report.window.partial ? `Year to date · Through ${prettyDay(report.window.lastDay)} (UTC)` : "January–December · UTC"}</p>
          </div>
        </div>
        <a className="btn sm" href={`https://github.com/${encodeURIComponent(report.login)}`} target="_blank" rel="noreferrer">GitHub profile</a>
      </header>
      <WrapStory report={report} />
      <details className="wrap-notes">
        <summary><CircleHelp size={16} aria-hidden="true" /> Data and methodology</summary>
        <ul>{report.notes.map(note => <li key={note}>{note}</li>)}</ul>
      </details>
    </section>}
  </div>;
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return <div><dt>{label}</dt><dd>{typeof value === "number" ? fmt(value) : value}</dd></div>;
}

function RhythmChapter({ report }: { report: WrapReport }) {
  const s = summarizeWrap(report);
  return <div className="wrap-rhythm">
      <p className="wrap-slide-tag"><Activity size={18} aria-hidden="true" /> ACTIVITY RHYTHM</p>
      <h3>When you hit your stride</h3>
      {report.daily ? <>
        <p className="wrap-panel-note">{report.dailySource === "public-profile"
          ? "Daily counts from this public GitHub profile can include anonymous private contributions shared by its owner."
          : report.mode === "connected" ? "Daily contribution counts from your connected GitHub calendar." : "Daily counts of indexed public commits, pull requests and issues."}</p>
        {!s.calendarTotal ? <p>No activity was recorded in this calendar.</p> : <dl className="wrap-stats">
          <Stat label="Active days" value={s.active} />
          <Stat label="Longest streak" value={`${fmt(s.longest)} ${s.longest === 1 ? "day" : "days"}`} />
          <Stat label="Busiest weekday" value={weekdays[s.weekday]} />
          {s.peak && <Stat label="Peak day" value={`${prettyDay(s.peak.date)} · ${fmt(s.peak.count)}`} />}
        </dl>}
        <WrapCalendar report={report} summary={s} />
      </> : <p className="wrap-panel-note">GitHub returned aggregate results with limited daily coverage. Use the contribution calendar for a complete daily view.</p>}
  </div>;
}

function CollaborationChapter({ report }: { report: WrapReport }) {
  return <div>
      <p className="wrap-slide-tag"><GitPullRequest size={18} aria-hidden="true" /> COLLABORATION</p>
      <h3>Code is a team sport.</h3>
      <dl className="wrap-stats wrap-stats-large">
        <Stat label="Pull requests opened" value={report.pulls} />
        <Stat label="Issues opened" value={report.issues} />
        {report.reviews !== null && <Stat label="Pull request reviews" value={report.reviews} />}
        {report.commits !== null && <Stat label={report.mode === "public" ? "Indexed public commits" : "Commit contributions"} value={report.commits} />}
        {report.merged !== null && <Stat label="Opened and merged in this period" value={report.merged} />}
      </dl>
      <ShippingChapter report={report} />
  </div>;
}

function WrapStory({ report }: { report: WrapReport }) {
  const chapters = [
    { label: "Overview", content: <OverviewChapter report={report} /> },
    { label: "Rhythm", content: <RhythmChapter report={report} /> },
    { label: "Momentum", content: <MomentumChapter report={report} /> },
    { label: "Collaboration", content: <CollaborationChapter report={report} /> },
    { label: "Projects", content: <ProjectsChapter report={report} /> },
    { label: "Year over year", content: <ComparisonChapter report={report} /> },
    { label: "Share", content: <ShareChapter report={report} /> },
  ];
  return <StoryDeck chapters={chapters} title={`${report.window.year} Wrap for @${report.login}`} />;
}

function WrapCalendar({ report, summary }: { report: WrapReport; summary: ReturnType<typeof summarizeWrap> }) {
  const [month, setMonth] = useState(summary.month);
  const [selectedDay, setSelectedDay] = useState(() => {
    const inMonth = report.daily?.filter(day => Number(day.date.slice(5, 7)) === summary.month + 1);
    return inMonth?.reduce((peak, day) => day.count > peak.count ? day : peak).date;
  });
  const days = report.daily?.filter(day => Number(day.date.slice(5, 7)) === month + 1) ?? [];
  const offset = days[0] ? new Date(days[0].date + "T00:00:00Z").getUTCDay() : 0;
  const scale = Math.max(1, summary.peak?.count ?? 1);
  const selected = days.find(day => day.date === selectedDay);
  return <div className="wrap-calendars">
    <div>
      <h4>Activity by month</h4>
      <div className="wrap-months">{summary.byMonth.map((value, i) => <button key={months[i]} type="button" aria-pressed={month === i}
        aria-label={`${months[i]}, ${fmt(value)} activities`} onClick={() => { setMonth(i); setSelectedDay(undefined); }}
        disabled={i + 1 > Number(report.window.lastDay.slice(5, 7))}>
        <span className="wrap-month-bar"><i style={{ height: value / Math.max(1, ...summary.byMonth) * 100 + "%" }} /></span><small>{months[i]}</small>
      </button>)}</div>
    </div>
    <div>
      <h4>{months[month]} · {fmt(summary.byMonth[month])} activities</h4>
      <div className="wrap-days" aria-label={`${months[month]} daily activity`}>
        {weekdays.map(day => <small key={day}>{day.slice(0, 2)}</small>)}
        {Array.from({ length: offset }, (_, i) => <i aria-hidden="true" key={`offset-${i}`} />)}
        {days.map(day => <button type="button" title={`${prettyDay(day.date)} · ${fmt(day.count)} activities`} key={day.date}
          onClick={() => setSelectedDay(day.date)} aria-pressed={day.date === selectedDay}
          aria-label={`${prettyDay(day.date)}, ${fmt(day.count)} activities`}
          data-level={day.count ? Math.max(1, Math.ceil(4 * day.count / scale)) : 0}>{Number(day.date.slice(-2))}</button>)}
      </div>
      <p className="wrap-day-detail" role="status">{selected ? `${prettyDay(selected.date)} · ${fmt(selected.count)} activities` : "Select a day to see its activity."}</p>
    </div>
  </div>;
}
