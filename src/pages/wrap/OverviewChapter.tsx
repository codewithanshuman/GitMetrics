import { Flame, FolderGit2, GitPullRequest, Moon, Search, Ship, Sparkles } from "lucide-react";
import { summarizeWrap, wrapPersona, type WrapReport } from "../../core/wrap/summary";
import { fmt } from "../../lib/util";
import "./overview.css";

const icons = { moon: Moon, flame: Flame, review: GitPullRequest, ship: Ship, search: Search, folder: FolderGit2, spark: Sparkles };

export function OverviewChapter({ report }: { report: WrapReport }) {
  const summary = summarizeWrap(report);
  const persona = wrapPersona(report, summary);
  const Icon = icons[persona.icon as keyof typeof icons];
  const metric = report.mode === "connected" ? "GitHub contributions" :
    report.commits === null ? "Public PRs and issues opened" : "Indexed public commits, PRs and issues";
  const categories = [
    { name: "Commits", count: report.commits, color: "#dbff8b" },
    { name: "Pull requests", count: report.pulls, color: "#8cdad0" },
    { name: "Issues", count: report.issues, color: "#ffb389" },
    { name: "Reviews", count: report.reviews, color: "#b9bafa" },
  ].filter((row): row is {name: string; count: number; color: string} => row.count !== null);
  const total = categories.reduce((sum, row) => sum + row.count, 0);
  const change = report.previous !== null ? summary.total - report.previous : null;
  const relative = change !== null && report.previous ? Math.round(change * 100 / report.previous) : null;

  return <div className="wrap-overview">
    <div className="wrap-cover">
      <div>
        <p className="wrap-slide-tag"><Icon size={18} aria-hidden="true" /> YOUR BUILDER TYPE</p>
        <h3>{persona.name}</h3>
        <p>{persona.line}</p>
        <span className="wrap-persona-evidence">{persona.evidence}</span>
      </div>
      <div className="wrap-cover-metric">
        <strong>{fmt(summary.total)}</strong>
        <span>{metric}</span>
        {change !== null && <small>{change > 0 ? "+" : ""}{fmt(change)}{relative !== null && ` (${relative > 0 ? "+" : ""}${fmt(relative)}%)`} vs. {report.window.year - 1}{report.window.partial ? " through the same date" : ""}</small>}
      </div>
    </div>
    <div className="wrap-overview-mix">
      <h4>Activity by type</h4>
      {total > 0 && <div aria-hidden="true" className="wrap-overview-bar">
        {categories.filter(row => row.count > 0).map(row => <i key={row.name} style={{flexGrow: row.count, background: row.color}} />)}
      </div>}
      <dl>{categories.map(row => <div key={row.name}>
        <dt><i style={{background: row.color}} />{row.name}</dt><dd>{fmt(row.count)}</dd>
      </div>)}</dl>
      {report.mode === "connected" && <p>GitHub tracks these activity types separately from its calendar total.</p>}
    </div>
  </div>;
}
