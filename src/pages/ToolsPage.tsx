import { useEffect, useState, type FormEvent } from "react";
import { inputToHash, parseRepo } from "../app/analysis";
import { toolCatalog, type ToolId } from "../app/toolCatalog";
import { LocalCodePicker } from "../ui/LocalCodePicker";
import { TABS } from "./RepoPage";

type Launcher = Exclude<ToolId, "review" | "local">;

const inputs = {
  repository: { label: "GitHub repository", placeholder: "owner/repo or GitHub URL", action: "Analyze repository" },
  compare: { label: "Repositories to compare", placeholder: "owner/repo, owner/another-repo", action: "Compare repositories" },
  pull: { label: "GitHub pull request", placeholder: "https://github.com/owner/repo/pull/123", action: "Open pull request report" },
  profile: { label: "GitHub username", placeholder: "@username", action: "Open profile" },
} satisfies Record<Launcher, { label: string; placeholder: string; action: string }>;

const githubRepo = /^[\w-]+\/[\w.-]+$/;
const repoInput = /^(?:https?:\/\/(?:www\.)?github\.com\/)?[\w-]+\/[\w.-]+(?:@[^\s]+|\/tree\/[^\s]+|\/)?$/i;

function destination(tool: Launcher, input: string, tab: string) {
  const value = input.trim();
  if (tool === "repository") {
    const repo = repoInput.test(value) && parseRepo(value.replace(/\/$/, ""));
    if (!repo || !githubRepo.test(`${repo.o}/${repo.n}`)) throw new Error("Enter a repository as owner/repo or a GitHub repository URL.");
    const at = value.indexOf("@");
    const requestedRef = at >= 0 && !value.includes("/tree/") ? value.slice(at + 1) : repo.ref;
    const ref = requestedRef ? "@" + encodeURIComponent(requestedRef) : "";
    return `${repo.o}/${repo.n}${ref}~${tab}`;
  }
  if (tool === "compare") {
    const values = value.split(/[,\s]+/).filter(Boolean);
    if (values.length >= 2 && values.length <= 4 &&
      values.every(item => /^(?:https?:\/\/(?:www\.)?github\.com\/)?[\w-]+\/[\w.-]+\/?$/i.test(item))) {
      return inputToHash(values.join(" "));
    }
    throw new Error("Enter two to four repositories, separated by commas or spaces.");
  }
  if (tool === "pull") {
    if (/^(?:https?:\/\/(?:www\.)?github\.com\/)?[\w-]+\/[\w.-]+(?:\/pull\/|#)[1-9]\d*(?:[/?#].*)?$/i.test(value)) {
      return inputToHash(value);
    }
    throw new Error("Enter a GitHub pull request URL or owner/repo#123.");
  }
  const username = value.replace(/^@/, "").replace(/^https?:\/\/(?:www\.)?github\.com\//i, "").replace(/\/$/, "");
  if (/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(username)) return "@" + username;
  throw new Error("Enter a GitHub username or profile URL.");
}

export function ToolsPage({ tool }: { tool?: Exclude<ToolId, "review"> }) {
  const [value, setValue] = useState("");
  const [tab, setTab] = useState("overview");
  const [error, setError] = useState("");
  const entry = tool ? toolCatalog[tool] : undefined;
  const form = tool && tool !== "local" ? inputs[tool] : undefined;

  useEffect(() => { document.title = (entry?.title ?? "Developer tools") + " · GitMetrics"; }, [entry]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tool || tool === "local") return;
    try {
      const hash = destination(tool, value, tab);
      if (!hash) throw new Error("Check the GitHub address and try again.");
      location.hash = hash;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Check the input and try again.");
    }
  }

  return <div className="page tools-page">
    {entry && <a className="tools-back" href="#tools">← All developer tools</a>}
    <header className="head"><div>
      <h1>{entry?.title ?? "Developer tools"}</h1>
      {entry && <p className="sub">{entry.description}</p>}
    </div></header>
    {!tool && <ul className="tools-grid" aria-label="Developer tools">
      {Object.entries(toolCatalog).map(([id, item]) => <li key={id}>
        <a className="card tools-card" href={`#tools/${id}`}>
          <strong>{item.title}</strong><span className="sub">{item.description}</span>
        </a>
      </li>)}
    </ul>}
    {tool === "local" && <LocalCodePicker />}
    {form && <form className="card review-form tools-form" onSubmit={submit}>
      <label>{form.label}<input required autoComplete="off" spellCheck={false} value={value}
        onChange={event => { setValue(event.target.value); setError(""); }} placeholder={form.placeholder} /></label>
      {tool === "repository" && <label>Open report at<select value={tab} onChange={event => setTab(event.target.value)}>
        {TABS.map(([id, title]) => <option value={id} key={id}>{title}</option>)}
      </select></label>}
      <div><button className="btn pri">{form.action}</button></div>
      {error && <p role="alert">{error}</p>}
    </form>}
  </div>;
}
