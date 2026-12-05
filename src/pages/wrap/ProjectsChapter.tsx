import { useState } from "react";
import { ArrowUpRight, CircleDot, FolderGit2, GitCommitHorizontal, GitPullRequest } from "lucide-react";
import { activityCount, activityKinds, projectRanking, projectUrl, type ProjectMetric } from "../../core/wrap/projects";
import { summarizeWrap, type WrapReport } from "../../core/wrap/summary";
import { fmt } from "../../lib/util";
import "./projects.css";

const labels = { all: "activity", commits: "commits", pulls: "pull requests", issues: "issues" };
const percent = (count: number, total: number) => count > 0 && count / total < .01 ? "<1%" : Math.round(100 * count / total) + "%";
const icons = { commits: GitCommitHorizontal, pulls: GitPullRequest, issues: CircleDot };

export function ProjectsChapter({ report }: { report: WrapReport }) {
  const connected = report.mode === "connected";
  const [metric, setMetric] = useState<ProjectMetric>(connected ? "commits" : "all");
  const [selection, setSelection] = useState("");
  const [limit, setLimit] = useState(5);
  const { ranked, observed, total } = projectRanking(report, metric);
  const selected = ranked.find(repo => repo.name === selection) ?? ranked[0];
  const otherOwners = ranked.filter(repo => repo.name.split("/")[0].toLowerCase() !== report.login.toLowerCase()).length;
  const primaryCount = selected ? activityCount(selected, metric) : 0;
  const complete = total !== null && total === observed;
  const label = metric === "all" ? "activities" : labels[metric];
  const created = report.projects.filter(repo => projectUrl(repo.name));
  const languages = summarizeWrap(report).languages;
  const languageTotal = languages.reduce((sum, [, count]) => sum + count, 0);
  const scope = connected ? "Counts cover the public repositories in GitHub’s list of up to 25 commit-contributing repositories."
    : "GitHub returns up to 100 of the latest indexed commits, 100 opened pull requests and 100 opened issues.";

  return <section className="wrap-repo-map">
    <p className="wrap-slide-tag"><FolderGit2 size={18} aria-hidden="true" /> PROJECTS</p>
    <h3>Where your work landed</h3>
    <div className="wrp-project-summary">
      <p>{fmt(ranked.length)} public {ranked.length === 1 ? "repository" : "repositories"} in this view
        {observed > 0 && <> · {fmt(observed)} {label}</>}</p>
      {!connected && <label>Rank by <select value={metric} onChange={event => {
        setMetric(event.target.value as ProjectMetric);
        setSelection("");
        setLimit(5);
      }}>
        <option value="all">All activity</option><option value="commits">Commits</option>
        <option value="pulls">Pull requests</option><option value="issues">Issues</option>
      </select></label>}
    </div>

    {selected ? <div className="wrp-project-grid">
      <div className="wrp-project-rank">
        <ol aria-label="Ranked repositories">
          {ranked.slice(0, limit).map((repo, i) => <li key={repo.name}>
            <button type="button" aria-pressed={repo.name === selected.name} onClick={() => setSelection(repo.name)}>
              <small aria-hidden="true">{String(i + 1).padStart(2, "0")}</small>
              <span>{repo.name}<i aria-hidden="true" style={{ width: `${100 * activityCount(repo, metric) / activityCount(ranked[0], metric)}%` }} /></span>
              <b>{fmt(activityCount(repo, metric))}</b>
            </button>
          </li>)}
        </ol>
        {limit < ranked.length && <button type="button" className="wrp-project-more" onClick={() => setLimit(limit + 10)}>
          Show {fmt(Math.min(ranked.length - limit, 10))} more repositories
        </button>}
      </div>
      <div className="wrp-project-focus" aria-live="polite">
        <span className="wrp-project-owner">{selected.name.split("/")[0]}</span>
        <h4><a href={projectUrl(selected.name)} target="_blank" rel="noreferrer">{selected.name.split("/")[1]} <ArrowUpRight size={18} aria-hidden="true" /></a></h4>
        <p><strong>{percent(primaryCount, observed)}</strong> of the {label} shown here</p>
        {!connected && <dl>{activityKinds.map(kind => {
          const Icon = icons[kind];
          return <div key={kind}><dt><Icon size={14} aria-hidden="true" /> {labels[kind]}</dt><dd>{fmt(selected[kind])}</dd></div>;
        })}</dl>}
        {connected && <dl><div><dt>Commit contributions</dt><dd>{fmt(selected.commits)}</dd></div>
          <div><dt>Primary language</dt><dd>{report.projects.find(repo => repo.name === selected.name)?.language ?? "Unspecified"}</dd></div></dl>}
      </div>
    </div> : <p className="wrp-project-empty">{connected ? "GitHub returned no public repositories with commit contributions for this period."
      : total === 0 ? `GitHub found no public ${label} in this period.` : "GitHub returned no repository names for this activity."}</p>}

    <p className="wrp-project-source">{otherOwners > 0 && <>{fmt(otherOwners)} of {fmt(ranked.length)} repositories in this ranking belong to other accounts. </>}{!complete && total !== null && <>Repository counts cover {fmt(observed)} of {fmt(total)} {label}. </>}{scope}</p>
    <div className="wrp-project-context">
      <div>
        <h4>{connected ? "Repositories created" : "New public repositories"}</h4>
        {connected ? <p>{fmt(report.repositories)} repository creation contributions in this period.</p>
          : created.length ? <>
            <p>{report.projectSample ? `At least ${fmt(created.length)} found` : `${fmt(created.length)} created`} · Ranked by current stars</p>
            <details><summary>Explore repositories</summary>
              <ul>{created.map(repo => <li key={repo.name}><a href={projectUrl(repo.name)} target="_blank" rel="noreferrer">{repo.name} <ArrowUpRight size={12} aria-hidden="true" /></a></li>)}</ul>
            </details>
          </> : <p>{report.projectSample ? "No original public repositories from this period appeared among the 300 newest checked." : "No original public repositories were created in this period."}</p>}
      </div>
      <div>
        <h4>Language mix</h4>
        {languages.length ? <>
          <p>{connected ? "By commit count in the public repository list." : "By repository count among original public projects created this year."} Uses GitHub’s primary language where available.</p>
          <ul className="wrp-language-key">{languages.slice(0, 4).map(([name, count]) => <li key={name}>
            <span>{name}</span><strong>{percent(count, languageTotal)}</strong>
          </li>)}</ul>
          {languages.length > 4 && <details><summary>{fmt(languages.length - 4)} more languages</summary>
            <ul>{languages.slice(4).map(([name, count]) => <li key={name}>{name} · {percent(count, languageTotal)}</li>)}</ul>
          </details>}
        </> : <p>No primary language was reported for the repositories in this group.</p>}
      </div>
    </div>
  </section>;
}
