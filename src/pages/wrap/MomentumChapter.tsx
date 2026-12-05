import { useId, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Flame, TrendingUp, Waves } from "lucide-react";
import { analyzeMomentum, type ActivityWindow } from "../../core/wrap/momentum";
import { months, type Daily, type WrapReport } from "../../core/wrap/summary";
import { fmt } from "../../lib/util";
import "./momentum.css";

const dayLabel = new Intl.DateTimeFormat("en", { timeZone: "UTC", month: "short", day: "numeric" });
const asDate = (day: string) => new Date(day + "T00:00:00Z");
const formatDay = (day: string) => dayLabel.format(asDate(day));
const rangeLabel = ({ start, end }: ActivityWindow) => dayLabel.formatRange(asDate(start), asDate(end));
const monthOf = (day: string) => Number(day.slice(5, 7)) - 1;

export function MomentumChapter({ report }: { report: WrapReport }) {
  const [quarter, setQuarter] = useState<number | null>(null);
  const [month, setMonth] = useState<number | null>(null);
  const lastMonth = monthOf(report.window.lastDay);
  const availableMonths = months.map((_, i) => i)
    .filter(i => i <= lastMonth && (quarter === null || Math.floor(i / 3) === quarter));
  const period = useMemo(() => (report.daily ?? []).filter(day => {
    const i = monthOf(day.date);
    return (quarter === null || Math.floor(i / 3) === quarter) && (month === null || month === i);
  }), [report.daily, quarter, month]);
  const publicCalendar = report.dailySource === "public-profile";
  const indexedActivity = report.mode === "public" && !publicCalendar;
  const noun = indexedActivity ? "public activity" : "contribution";
  const plural = indexedActivity ? "public activities" : "contributions";

  return <section className="wrap-momentum" aria-label="Activity momentum">
    <p className="wrap-slide-tag"><Waves size={18} aria-hidden="true" /> MOMENTUM</p>
    <h3>Find your hot streak.</h3>
    {report.daily === null ? <p className="wrap-panel-note">GitHub returned totals for this year with incomplete dates. Choose Contribution calendar in Data source to explore your weekly pace and streaks.</p> : <>
      <div className="wm-filters">
        <div className="wm-quarters" role="group" aria-label="Explore a quarter">
          {[null, 0, 1, 2, 3].map(q => <button key={q ?? "year"} type="button" aria-pressed={q === quarter}
            disabled={q !== null && q * 3 > lastMonth} onClick={() => { setQuarter(q); setMonth(null); }}>
            {q === null ? "Year" : `Q${q + 1}`}
          </button>)}
        </div>
        <label className="wm-month">Month
          <select value={month ?? ""} onChange={event => setMonth(event.target.value === "" ? null : Number(event.target.value))}>
            <option value="">All months</option>
            {availableMonths.map(i => <option key={i} value={i}>{months[i]}</option>)}
          </select>
        </label>
      </div>
      <MomentumPeriod key={`${quarter}-${month}`} days={period} noun={noun} plural={plural} />
      {publicCalendar && <p className="wm-source">Source · Public GitHub profile calendar, including any private contribution counts shared on that profile.</p>}
    </>}
  </section>;
}

function MomentumPeriod({ days, noun, plural }: { days: Daily[]; noun: string; plural: string }) {
  const { weeks, peakWeek, longestStreak, activeDays, total } = useMemo(() => analyzeMomentum(days), [days]);
  const rolling = weeks.length > 0;
  const points = rolling ? weeks : days.map(day => ({ start: day.date, end: day.date, count: day.count }));
  const peakIndex = peakWeek ? weeks.indexOf(peakWeek) : points.reduce((best, point, i) => point.count > points[best].count ? i : best, 0);
  const [selected, setSelected] = useState(peakIndex);
  const gradientId = useId();
  const point = points[selected];
  if (!point) return <p className="wrap-panel-note">This period has no calendar dates available.</p>;
  const max = Math.max(1, ...points.map(value => value.count));
  const x = (i: number) => points.length === 1 ? 500 : i * 1000 / (points.length - 1);
  const y = (count: number) => 96 - (count / max) * 91;
  const line = points.map((value, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(2)},${y(value.count).toFixed(2)}`).join(" ");
  const selectedLabel = `${fmt(point.count)} ${point.count === 1 ? noun : plural}`;

  return <div className="wm-period">
    <div className="wm-chart">
      <div className="wm-chart-head">
        <div>
          <h4>{rolling ? "Rolling seven-day activity" : "Daily activity"}</h4>
          <div className="wm-current"><strong>{fmt(point.count)}</strong> <span>{point.count === 1 ? noun : plural}</span></div>
        </div>
        <span className="wm-readout">{rangeLabel(point)}</span>
      </div>
      <div className="wm-graph">
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
            <stop offset="0%" stopColor="currentColor" stopOpacity=".32" />
            <stop offset="100%" stopColor="currentColor" stopOpacity=".015" />
          </linearGradient></defs>
          {[5, 50, 96].map(row => <line className="wm-grid-line" key={row} x1="0" y1={row} x2="1000" y2={row} />)}
          <path d={`${line} L${x(points.length - 1)},96 L${x(0)},96 Z`} fill={`url(#${gradientId})`} />
          <path className="wm-trace" d={line} />
        </svg>
        <div className="wm-cursor" style={{ left: x(selected) / 10 + "%" }} aria-hidden="true">
          <i style={{ top: y(point.count) + "%" }} />
        </div>
        {points.length > 1 && <input className="wm-scrubber" type="range" min={0} max={points.length - 1} value={selected}
          aria-label={rolling ? "Explore seven-day activity windows" : "Explore daily activity"}
          aria-valuetext={`${rangeLabel(point)}, ${selectedLabel}`}
          onChange={event => setSelected(Number(event.target.value))} />}
      </div>
      <div className="wm-axis" aria-hidden="true"><span>{formatDay(points[0].end)}</span><span>{formatDay(points[points.length - 1].end)}</span></div>
      <div className="wm-chart-foot">
        <span>{rolling ? "Each point covers the seven days ending on that date." : "Fewer than seven days have elapsed in this period."}</span>
        {points.length > 1 && <div className="wm-step">
          <button type="button" aria-label="Previous activity window" disabled={!selected} onClick={() => setSelected(selected - 1)}><ChevronLeft size={16} /></button>
          <button type="button" aria-label="Next activity window" disabled={selected === points.length - 1} onClick={() => setSelected(selected + 1)}><ChevronRight size={16} /></button>
        </div>}
      </div>
    </div>
    <dl className="wm-metrics">
      <div><dt><TrendingUp size={15} aria-hidden="true" /> Busiest seven days</dt>
        <dd><strong>{peakWeek ? fmt(peakWeek.count) : "—"}</strong>
          <small>{peakWeek ? `${peakWeek.count === 1 ? noun : plural} · ${rangeLabel(peakWeek)}` : rolling ? "No activity in this period" : "Needs seven calendar days"}</small></dd>
      </div>
      <div><dt><Flame size={15} aria-hidden="true" /> Longest streak</dt>
        <dd><strong>{longestStreak?.count ?? 0} <span>{longestStreak?.count === 1 ? "day" : "days"}</span></strong>
          <small>{longestStreak ? rangeLabel(longestStreak) : "No active days in this period"}</small></dd>
      </div>
    </dl>
    <p className="wm-coverage">{fmt(total)} {total === 1 ? noun : plural} across {fmt(activeDays)} active {activeDays === 1 ? "day" : "days"} · {formatDay(days[0].date)} – {formatDay(days[days.length - 1].date)} UTC</p>
  </div>;
}
