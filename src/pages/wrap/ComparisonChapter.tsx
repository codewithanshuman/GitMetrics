import { useEffect, useState } from "react";
import { ChartNoAxesCombined, RotateCcw } from "lucide-react";
import { compareCalendars } from "../../core/wrap/comparison";
import { fetchPublicCalendar } from "../../core/wrap/publicCalendar";
import { months, wrapWindow, type Daily, type WrapReport } from "../../core/wrap/summary";
import { fmt } from "../../lib/util";
import "./comparison.css";

type CalendarPair = { current: Daily[]; previous: Daily[] };
const loaded = new WeakMap<WrapReport, CalendarPair>();

function existingPair(report: WrapReport) {
  if (report.mode === "connected" && report.daily && report.previousDaily) {
    return { current: report.daily, previous: report.previousDaily };
  }
  return loaded.get(report);
}

export function ComparisonChapter({ report }: { report: WrapReport }) {
  const [pair, setPair] = useState(() => existingPair(report));
  const [attempt, setAttempt] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const [measure, setMeasure] = useState<"contributions" | "active">("contributions");
  const [month, setMonth] = useState<number | null>(null);
  const year = report.window.year;
  const joinedLater = Boolean(report.joined && report.joined > `${year - 1}${report.window.lastDay.slice(4)}`);
  const eligible = year > 2008 && !joinedLater;
  useEffect(() => {
    if (!eligible || report.mode === "connected" || loaded.has(report)) return;
    const request = new AbortController();
    const prevWindow = wrapWindow(year - 1);
    const current = report.dailySource === "public-profile" && report.daily
      ? Promise.resolve(report.daily)
      : fetchPublicCalendar(report.login, report.window, request.signal);
    const previous = fetchPublicCalendar(report.login, prevWindow, request.signal);
    void Promise.all([current, previous]).then(([a, b]) => {
      if (request.signal.aborted) return;
      if (!a || !b) { setUnavailable(true); return; }
      const result = { current: a, previous: b };
      loaded.set(report, result);
      setPair(result);
    }).catch(() => { if (!request.signal.aborted) setUnavailable(true); });
    return () => request.abort();
  }, [report, year, eligible, attempt]);

  const rows = pair ? compareCalendars(pair.current, pair.previous, report.window) : [];
  const now = rows.reduce((sum, row) => sum + row.now[measure], 0);
  const then = rows.reduce((sum, row) => sum + row.then[measure], 0);
  const peakChange = rows.reduce((best, row) => Math.abs(row.now[measure] - row.then[measure]) >
    Math.abs(best.now[measure] - best.then[measure]) ? row : best, rows[0]);
  const selected = rows[month ?? peakChange?.month ?? 0];
  const max = Math.max(1, ...rows.flatMap(row => [row.now[measure], row.then[measure]]));
  const unit = measure === "active" ? "active days" : "contributions";
  const difference = now - then;
  const lastDate = new Intl.DateTimeFormat(undefined, {month: "long", day: "numeric", timeZone: "UTC"}).format(new Date(report.window.lastDay));
  function retry() { setUnavailable(false); setAttempt(value => value + 1); }

  return <div className="wrap-comparison">
    <p className="wrap-slide-tag"><ChartNoAxesCombined size={18} aria-hidden="true" /> YEAR OVER YEAR</p>
    <h3>Your year in perspective</h3>
    {year <= 2008 ? <p>GitHub Wrap’s archive starts in 2008. Choose a later year to compare two calendars.</p>
      : joinedLater ? <p>@{report.login} joined GitHub on {report.joined}, after the comparison period ended.</p>
      : !pair ? <div className="comparison-message" role="status">
        {report.mode === "connected" ? <p>GitHub did not supply a comparable calendar for {year - 1} for this account.</p> :
          unavailable ? <><p>GitHub’s public profile calendars for these two years are unavailable. The rest of your Wrap is ready.</p>
            <button type="button" className="wrap-secondary" onClick={retry}><RotateCcw size={15} /> Retry comparison</button></> :
          <p><span className="wrap-spinner" aria-hidden="true" /> Loading the {year - 1} and {year} public calendars…</p>}
      </div> :
      <>
        <p>{report.mode === "connected" ? "Connected contribution calendars" : "Public profile contribution calendars"} for {year - 1} and {year}{report.window.partial ? `, both through ${lastDate} UTC.` : ", January through December."}</p>
        <div className="comparison-switch" role="group" aria-label="Comparison measure">
          {(["contributions", "active"] as const).map(key => <button key={key} type="button" aria-pressed={measure === key}
            onClick={() => { setMeasure(key); setMonth(null); }}>{key === "active" ? "Active days" : "Contributions"}</button>)}
        </div>
        <div className="comparison-main">
          <div className="comparison-summary">
            <small>{year} · {unit}</small><strong>{fmt(now)}</strong>
            <span>{difference === 0 ? "Level with" : `${fmt(Math.abs(difference))} ${difference > 0 ? "more" : "fewer"} than`} {year - 1}</span>
            <p>{fmt(then)} {unit} in the previous period.</p>
          </div>
          <div className="comparison-plot">
            <div className="comparison-legend"><span>{year - 1}</span><span>{year}</span></div>
            <div className="comparison-bars" role="group" aria-label={`Monthly ${unit} comparison`}>
              {rows.map(row => <button key={row.month} type="button" aria-pressed={selected.month === row.month}
                aria-label={`${months[row.month]}, ${year - 1}: ${row.then[measure]} ${unit}, ${year}: ${row.now[measure]} ${unit}`}
                onClick={() => setMonth(row.month)}>
                <span className="comparison-bar-pair" aria-hidden="true">
                  <i style={{height: `${row.then[measure] / max * 100}%`}} /><i style={{height: `${row.now[measure] / max * 100}%`}} />
                </span><small>{months[row.month]}</small>
              </button>)}
            </div>
            <p className="comparison-reading" role="status"><strong>{months[selected.month]}</strong> · {fmt(selected.then[measure])} in {year - 1} → {fmt(selected.now[measure])} in {year}</p>
          </div>
        </div>
        {report.mode === "public" && <p className="comparison-footnote">These charts include the contributions visible on the public profile. GitHub can include anonymous private contributions when the account owner shares them.</p>}
      </>}
  </div>;
}
