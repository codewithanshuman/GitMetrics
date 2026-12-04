import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, CalendarDays, Check, CircleHelp, Flame,
  FolderGit2, GitCommitHorizontal, GitPullRequest, Link2, Moon, Search, Ship, Sparkles, UserRound,
} from "lucide-react";
import { useApp } from "../app/App";
import { errorText, isLimit } from "../app/analysis";
import { loadWrap } from "../core/wrap/github";
import { latestWrapYear, months, normalizeLogin, summarizeWrap, weekdays, wrapPersona, type WrapMode, type WrapReport } from "../core/wrap/summary";
import { fmt } from "../lib/util";
import { saveWrapImage } from "../lib/wrapShare";
import "./wrap.css";

const art = [0, 1, 2, 3, 4, 5, 6].flatMap(row => Array.from({ length: 15 }, (_, col) => {
  const glow = Math.max(0, 5 - Math.round(Math.hypot(col - 9, (row - 3) * 1.5)));
  return (glow > 0 && (row * 3 + col) % 5 === 0) ? Math.min(4, glow + 1) : Math.max(0, glow - (row * 7 + col * 13) % 4);
}));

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
  const shouldFocus = useRef(false);
  const incompleteYear = new Date().getUTCFullYear() === year;

  useEffect(() => {
    document.title = "GitHub Wrap · GitMetrics";
    if (initialLogin && initialYear) void run(initialLogin, initialYear, "public", false);
    return () => controller.current?.abort();
  }, [initialLogin, initialYear]);

  useEffect(() => {
    if (report && shouldFocus.current) {
      shouldFocus.current = false;
      reportHeading.current?.focus();
    }
  }, [report]);

  async function run(value: string, selectedYear: number, selectedMode: WrapMode, focus = true) {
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
      const data = await loadWrap(clean, selectedYear, selectedMode, token, signal);
      if (!request.signal.aborted) {
        shouldFocus.current = focus;
        setReport(data);
      }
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
    <header className="wrap-intro">
      <div className="wrap-intro-copy">
        <p className="wrap-kicker"><Sparkles size={17} aria-hidden="true" /> GITHUB WRAP <span>{year}</span></p>
        <h1>Your code.<br /><em>Your year.</em></h1>
        <p>See what you shipped, when you hit your stride, and what kind of developer you were this year.</p>
      </div>
      <div className="wrap-hero-art" aria-hidden="true">
        <div className="wrap-art-calendar">{art.map((level, i) => <i key={i} data-level={level} />)}</div>
        <div className="wrap-art-icon"><GitCommitHorizontal size={70} strokeWidth={1.25} /></div>
        <span>{year}</span>
      </div>
    </header>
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
        <button className="wrap-primary" disabled={loading}>Build my Wrap <ArrowRight size={17} aria-hidden="true" /></button>
      </div>
      <div className="wrap-form-note">
        <CalendarDays size={16} aria-hidden="true" />
        <p>{incompleteYear ? `${year} updates through December 31 UTC.` : "A new Wrap opens each December. Past years stay available."}
          {" "}{mode === "public" ? "Public activity covers indexed commits, pull requests, issues, and repository highlights." :
            "The contribution calendar uses your GitHub token and may include activity visible only to you."}</p>
      </div>
      {mode === "connected" && !token && <button type="button" className="btn sm" onClick={openSettings}>Connect a GitHub token</button>}
      {loading && <div className="wrap-load"><span className="wrap-spinner" aria-hidden="true" /><p role="status">Gathering your GitHub activity…</p>
        <button className="btn sm" type="button" onClick={() => { controller.current?.abort(); controller.current = undefined; setLoading(false); }}>Cancel</button>
      </div>}
      {error && <div className="wrap-error" role="alert"><p>{error}</p>
        {mode === "connected" && <button type="button" className="btn sm" onClick={() => { setMode("public"); void run(login, year, "public"); }}>Try public activity</button>}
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

const chapters = ["Overview", "Rhythm", "Collaboration", "Projects", "Share"];
const personaIcons = { moon: Moon, flame: Flame, review: GitPullRequest, ship: Ship, search: Search, folder: FolderGit2, spark: Sparkles };

function Stat({ value, label }: { value: number | string; label: string }) {
  return <div><dt>{label}</dt><dd>{typeof value === "number" ? fmt(value) : value}</dd></div>;
}

function WrapStory({ report }: { report: WrapReport }) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const reduce = useReducedMotion();
  const s = summarizeWrap(report);
  const persona = wrapPersona(report, s);
  const PersonaIcon = personaIcons[persona.icon as keyof typeof personaIcons];
  const metric = report.mode === "connected" ? "GitHub contributions" :
    report.commits === null ? "Public PRs and issues opened" : "Public commits, PRs and issues found";
  const change = report.previous === null ? null : s.total - report.previous;
  const relative = change !== null && report.previous ? Math.round(change * 100 / report.previous) : null;

  function show(next: number) {
    if (next === index || next < 0 || next >= chapters.length) return;
    setDirection(next > index ? 1 : -1);
    setIndex(next);
    setStatus("");
  }

  async function share() {
    const url = new URL(location.pathname, location.origin);
    url.hash = `wrap/${report.window.year}/${encodeURIComponent(report.login)}`;
    try {
      await navigator.clipboard.writeText(url.href);
      setStatus("Public Wrap link copied.");
    } catch {
      setStatus("Clipboard unavailable. Use the public link below.");
    }
  }

  async function download() {
    setSaving(true);
    try {
      await saveWrapImage(report);
      setStatus("Share image downloaded.");
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const slides: ReactNode[] = [
    <div className="wrap-cover">
      <div>
        <p className="wrap-slide-tag"><PersonaIcon size={18} aria-hidden="true" /> YOUR BUILDER TYPE</p>
        <h3>{persona.name}</h3>
        <p>{persona.line}</p>
      </div>
      <div className="wrap-cover-metric">
        <strong>{fmt(s.total)}</strong>
        <span>{metric}</span>
        {change !== null && <small>{change > 0 ? "+" : ""}{fmt(change)}{relative !== null && ` (${relative > 0 ? "+" : ""}${fmt(relative)}%)`} vs. {report.window.year - 1}{report.window.partial ? " through the same date" : ""}</small>}
      </div>
    </div>,
    <div className="wrap-rhythm">
      <p className="wrap-slide-tag"><Activity size={18} aria-hidden="true" /> ACTIVITY RHYTHM</p>
      <h3>When you hit your stride</h3>
      {report.daily ? <>
        {!s.total ? <p>No {metric.toLowerCase()} were recorded in this calendar.</p> : <dl className="wrap-stats">
          <Stat label="Active days" value={s.active} />
          <Stat label="Longest streak" value={`${fmt(s.longest)} ${s.longest === 1 ? "day" : "days"}`} />
          <Stat label="Busiest weekday" value={weekdays[s.weekday]} />
          {s.peak && <Stat label="Peak day" value={`${prettyDay(s.peak.date)} · ${fmt(s.peak.count)}`} />}
        </dl>}
        <WrapCalendar report={report} summary={s} />
      </> : <p className="wrap-panel-note">GitHub returned aggregate results with limited daily coverage. Use the contribution calendar for a complete daily view.</p>}
    </div>,
    <div>
      <p className="wrap-slide-tag"><GitPullRequest size={18} aria-hidden="true" /> COLLABORATION</p>
      <h3>Code is a team sport.</h3>
      <dl className="wrap-stats wrap-stats-large">
        <Stat label="Pull requests opened" value={report.pulls} />
        <Stat label="Issues opened" value={report.issues} />
        {report.reviews !== null && <Stat label="Pull request reviews" value={report.reviews} />}
        {report.commits !== null && <Stat label={report.mode === "public" ? "Indexed public commits" : "Commit contributions"} value={report.commits} />}
        {report.merged !== null && <Stat label="Opened and merged in this period" value={report.merged} />}
      </dl>
    </div>,
    <div>
      <p className="wrap-slide-tag"><FolderGit2 size={18} aria-hidden="true" /> THE PROJECTS</p>
      <h3>Where your code landed</h3>
      {report.repositories !== null && <p className="wrap-panel-note">{fmt(report.repositories)} {report.mode === "public" ? "original public repositories created" : "repository creation contributions"}.</p>}
      {report.projects.length ? <div className="wrap-projects">
        <div>
          <h4>{report.mode === "connected" ? "Top visible repositories by commits" : "New public repositories, by current stars"}</h4>
          <ol>{report.projects.slice(0, 5).map(repo => <li key={repo.name}>
            <a href={repo.url} target="_blank" rel="noreferrer">{repo.name}</a>
            {report.mode === "connected" && <span>{fmt(repo.count)} commits</span>}
          </li>)}</ol>
        </div>
        {!!s.languages.length && <div>
          <h4>{report.mode === "connected" ? "Primary languages · weighted by commits" : "Primary languages · by repository"}</h4>
          {s.languages.slice(0, 5).map(([language, count]) => <div className="wrap-language" key={language}>
            <span>{language}</span><strong>{fmt(count)}</strong><progress value={count} max={s.languages[0][1]} aria-label={language} />
          </div>)}
        </div>}
      </div> : <p className="wrap-panel-note">No visible repositories matched this highlight.</p>}
      {report.projectSample && <p className="wrap-panel-note">Repository and language highlights use the repositories returned by GitHub.</p>}
    </div>,
    <div className="wrap-share">
      <div>
        <p className="wrap-slide-tag"><Sparkles size={18} aria-hidden="true" /> SHARE YOUR WRAP</p>
        <h3>One year.<br />One good story.</h3>
        <p>Send a public recap link or save a share card from the results you’re viewing.</p>
        {report.mode === "connected" && <p className="wrap-panel-note">A downloaded card may include activity totals from your connected account. The link opens public activity only.</p>}
      </div>
      <div className="wrap-share-actions">
        <button className="wrap-primary" type="button" onClick={() => void share()}><Link2 size={18} aria-hidden="true" /> Copy public link</button>
        <button className="wrap-secondary" type="button" onClick={() => void download()} disabled={saving}><ArrowDownToLine size={18} aria-hidden="true" /> Download share card</button>
        <a href={`#wrap/${report.window.year}/${encodeURIComponent(report.login)}`}>Open public Wrap <ArrowRight size={14} aria-hidden="true" /></a>
        {status && <p role="status"><Check size={15} aria-hidden="true" /> {status}</p>}
      </div>
    </div>,
  ];

  return <div className="wrap-story" aria-label="GitHub Wrap story" onKeyDown={event => {
    if (event.altKey || event.ctrlKey || event.metaKey || (event.target as HTMLElement).matches("select,input")) return;
    if (event.key === "ArrowLeft") { event.preventDefault(); show(index - 1); }
    if (event.key === "ArrowRight") { event.preventDefault(); show(index + 1); }
  }}>
    <nav className="wrap-chapters" aria-label="Wrap chapters">{chapters.map((label, step) => <button key={label} type="button"
      aria-current={index === step ? "step" : undefined} onClick={() => show(step)}>{label}</button>)}</nav>
    <div className="wrap-stage">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div className="wrap-slide" data-slide={index} key={index}
          initial={reduce ? false : { opacity: 0, x: direction * 18 }} animate={{ opacity: 1, x: 0 }}
          exit={reduce ? { opacity: 1 } : { opacity: 0, x: -direction * 14 }}
          transition={{ duration: reduce ? 0 : .19, ease: "easeOut" }}>
          {slides[index]}
        </motion.div>
      </AnimatePresence>
    </div>
    <footer className="wrap-controls">
      <button type="button" className="wrap-secondary" disabled={!index} onClick={() => show(index - 1)}><ArrowLeft size={17} aria-hidden="true" /> Back</button>
      <span aria-live="polite">{index + 1} / {chapters.length} · {chapters[index]}</span>
      <button type="button" className="wrap-primary" disabled={index === chapters.length - 1} onClick={() => show(index + 1)}>Next <ArrowRight size={17} aria-hidden="true" /></button>
    </footer>
  </div>;
}

function WrapCalendar({ report, summary }: { report: WrapReport; summary: ReturnType<typeof summarizeWrap> }) {
  const [month, setMonth] = useState(summary.month);
  const [selectedDay, setSelectedDay] = useState(summary.peak?.date);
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
        <span className="wrap-month-bar"><i style={{ height: Math.max(3, value / Math.max(1, ...summary.byMonth) * 100) + "%" }} /></span><small>{months[i]}</small>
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
