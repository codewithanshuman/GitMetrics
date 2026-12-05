import { useState } from "react";
import { ArrowUpRight, GitMerge, GitPullRequest, MessageSquare, Timer } from "lucide-react";
import type { WrapReport } from "../../core/wrap/summary";
import { publicPullQuery } from "../../core/wrap/shipping";
import { fmt } from "../../lib/util";
import "./shipping.css";

const shortNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat(undefined, { timeZone: "UTC", month: "short", day: "numeric" });
const plural = (n: number, word: string) => `${fmt(n)} ${word}${n === 1 ? "" : "s"}`;

function duration(ms: number) {
  if (ms < 60_000) return "<1 min";
  if (ms < 3_600_000) return `${shortNumber.format(ms / 60_000)} min`;
  if (ms < 86_400_000) return `${shortNumber.format(ms / 3_600_000)} hr`;
  const days = shortNumber.format(ms / 86_400_000);
  return `${days} ${days === shortNumber.format(1) ? "day" : "days"}`;
}

const views = [
  { key: "discussed", label: "Most discussed", icon: MessageSquare },
  { key: "fastest", label: "Fastest merge", icon: GitMerge },
  { key: "latest", label: "Latest opened", icon: GitPullRequest },
] as const;
type View = typeof views[number]["key"];

export function ShippingChapter({ report }: { report: WrapReport }) {
  const [selected, setSelected] = useState<View>("discussed");
  const shipping = report.shipping;
  const searchUrl = "https://github.com/search?" + new URLSearchParams({
    q: publicPullQuery(report.login, report.window), type: "pullrequests",
  });
  const options = views.filter(view => shipping?.[view.key]);
  const view = options.find(view => view.key === selected) ?? options[0];
  const pull = view && shipping?.[view.key];
  return <section className="wrap-shipping" aria-label="Public pull request highlights">
    <div className="wrap-shipping-heading">
      <h4>Pull request highlights</h4>
      <a href={searchUrl} target="_blank" rel="noreferrer">All public PRs <ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>
    {shipping && pull ? <>
      <div className="wrap-shipping-grid">
        <div className="wrap-shipping-median">
          <span><Timer size={17} aria-hidden="true" /> Median time to merge</span>
          <strong>{shipping.medianMergeMs === null ? "—" : duration(shipping.medianMergeMs)}</strong>
          <small>{shipping.merged ? `From ${plural(shipping.merged, "sampled PR")} opened and merged in this period.` :
            "No sampled PR opened and merged in this period."}</small>
        </div>
        <div className="wrap-shipping-feature">
          <div className="wrap-shipping-views" role="group" aria-label="Choose a pull request highlight">
            {options.map(option => <button key={option.key} type="button" onClick={() => setSelected(option.key)}
              aria-pressed={view.key === option.key}><option.icon size={13} aria-hidden="true" />{option.label}</button>)}
          </div>
          <div className="wrap-shipping-pull" aria-live="polite" aria-atomic="true">
            <span>{pull.repository} #{pull.number}</span>
            <a href={pull.url} target="_blank" rel="noreferrer">{pull.title} <ArrowUpRight size={17} aria-hidden="true" /></a>
            <small>Opened {date.format(new Date(pull.opened))}
              {pull.mergeMs !== null && ` · Merged in ${duration(pull.mergeMs)}`}
              {pull.comments !== null && ` · ${plural(pull.comments, "comment")}`}</small>
          </div>
        </div>
      </div>
      <p className="wrap-shipping-source">Based on {shipping.capped ? "the newest " : ""}{plural(shipping.sampled, "public PR")} returned by GitHub. Discussion uses current conversation comment counts.</p>
    </> : <p className="wrap-shipping-source">{shipping ? "GitHub returned no public pull request details for this period." :
      "Public pull request details are unavailable for this recap."}</p>}
  </section>;
}
