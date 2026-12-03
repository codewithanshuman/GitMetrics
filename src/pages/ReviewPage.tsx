import { useEffect, useRef, useState } from "react";
import { errorText } from "../app/analysis";
import { useApp } from "../app/App";
import { saveFile } from "../lib/util";
import { loadReviewJob, parseReviewInput } from "../../tools/change-review/github";
import type { compareSnapshots } from "../../tools/change-review/compare";
import type { ReviewJob } from "../worker/review.worker";

type Report = ReturnType<typeof compareSnapshots>;

function analyze(job: ReviewJob, signal: AbortSignal) {
  return new Promise<Report>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("../worker/review.worker.ts", import.meta.url), { type: "module" });
    function finish() {
      worker.terminate();
      signal.removeEventListener("abort", abort);
    }
    function abort() {
      finish();
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<{ report?: Report; error?: string }>) => {
      finish();
      if (data.report) resolve(data.report);
      else reject(new Error(data.error ?? "Analysis failed."));
    };
    worker.onerror = event => {
      finish();
      reject(new Error(event.message || "The analysis worker could not start."));
    };
    worker.onmessageerror = () => {
      finish();
      reject(new Error("The analysis report could not be read."));
    };
    try {
      worker.postMessage(job);
    } catch (error) {
      finish();
      reject(error);
    }
  });
}

export function ReviewPage({ initialRepository = "" }: { initialRepository?: string }) {
  const { token } = useApp();
  const [repository, setRepository] = useState(initialRepository);
  const [base, setBase] = useState("");
  const [head, setHead] = useState("");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [report, setReport] = useState<Report>();
  const [reviewed, setReviewed] = useState("");
  const running = useRef<AbortController | null>(null);
  const pull = /\/pull\/[1-9]\d*(?:[/?#]|$)/.test(repository.trim());

  useEffect(() => {
    document.title = "Change review · GitMetrics";
    return () => running.current?.abort();
  }, []);

  async function run() {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setError("");
    setReport(undefined);
    try {
      const input = parseReviewInput(repository, base, head);
      const job = await loadReviewJob(input, token, controller.signal, setProgress);
      setProgress("Analyzing changes and tracing dependencies…");
      const result = await analyze(job, controller.signal);
      if (!controller.signal.aborted) {
        setReviewed(input.repo + (input.kind === "pull" ? " #" + input.number : ""));
        setReport(result);
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(errorText(reason, "loading the comparison"));
    } finally {
      if (running.current === controller) {
        running.current = null;
        if (!controller.signal.aborted) setProgress("");
      }
    }
  }

  return <div className="page review">
    <a className="tools-back" href="#tools">← All developer tools</a>
    <header className="head"><div><h1>Change review</h1>
      <p className="sub">Compare GitHub commits or a pull request to see what changed, what depends on it, and which tests to run.</p>
    </div></header>
    <form className="card review-form" onSubmit={event => { event.preventDefault(); void run(); }}>
      <label>GitHub repository or pull request
        <input type="text" required value={repository} placeholder="owner/repo or GitHub pull request URL"
          onChange={event => setRepository(event.target.value)} disabled={!!progress} spellCheck={false} />
      </label>
      {!pull && <div className="review-refs">
        <label>Base ref<input required value={base} onChange={event => setBase(event.target.value)} disabled={!!progress} placeholder="Branch, tag, or commit SHA" spellCheck={false} /></label>
        <label>Head ref<input required value={head} onChange={event => setHead(event.target.value)} disabled={!!progress} placeholder="Branch, tag, or commit SHA" spellCheck={false} /></label>
      </div>}
      <div className="review-actions">
        <button className="btn pri" disabled={!!progress}>Review changes</button>
        {progress && <button type="button" className="btn" onClick={() => { running.current?.abort(); setProgress(""); }}>Cancel</button>}
        <span role="status">{progress}</span>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
    {report && <ReviewResults report={report} repository={reviewed} />}
  </div>;
}

function ReviewResults({ report, repository }: { report: Report; repository: string }) {
  const testStrategy = {
    "full-suite": "Run the full test suite",
    targeted: "Start with the tests below",
    "no-tests-selected": "No tests selected",
  }[report.testing.strategy];
  return <>
    <header className="head review-result-head">
      <div><h2>{repository}</h2><span className="mono sub">{report.comparison.base.slice(0, 12)} → {report.comparison.head.slice(0, 12)}</span></div>
      <button className="btn" onClick={() => saveFile("gitmetrics-change-review.json", "application/json", JSON.stringify({ repository, ...report }, null, 2))}>Download JSON</button>
    </header>
    <div className="review-results">
      <section className="card"><h2>Semantic diff</h2>
        {!report.changes.length && <p>No files changed between these commits.</p>}
        {report.changes.map(file => <details key={file.file}>
          <summary><span className="mono">{file.file}</span> · {file.status} · {file.symbols.length ? `${file.symbols.length} declaration changes` : {
            unsupported: "format outside structural analysis",
            "no-structural-change": "no structural change detected",
            "file-change": "file added or removed",
            semantic: "syntax changed",
          }[file.classification]}</summary>
          {file.symbols.map((symbol, index) => <div className="review-symbol" key={index}>
            <p><strong>{symbol.name}</strong> · {symbol.change}{symbol.api ? " · export" : ""}{symbol.signatureChanged ? " · signature changed" : ""}</p>
            <div className="review-refs">
              {symbol.before !== undefined && <div><span className="sub">Before</span><pre>{symbol.before}</pre></div>}
              {symbol.after !== undefined && <div><span className="sub">After</span><pre>{symbol.after}</pre></div>}
            </div>
          </div>)}
        </details>)}
      </section>
      <section className="card"><h2>Potential regressions</h2>
        {report.regressions.length ? <ul>{report.regressions.map((risk, index) => <li key={index}>
          <strong>{risk.symbol}</strong> <code>{risk.file}</code><p>{risk.reason}</p>
        </li>)}</ul> : <p>No API or syntax regressions flagged by static analysis.</p>}
      </section>
      <section className="card"><h2>Dependency impact</h2>
        {report.impact.length ? report.impact.map(({ file, trace, snapshot }) => <details key={file}>
          <summary className="mono">{file}</summary>
          <p>Dependency chain in the {snapshot} snapshot</p>
          <ol>{trace.map(step => <li key={step.importer}>
            <code>{step.importer}</code> references <code>{step.target}</code> through <code>{step.specifier}</code>
            {step.consumers.length > 0 && <span> in {step.consumers.join(", ")}</span>}
          </li>)}</ol>
        </details>) : <p>No dependent modules traced.</p>}
      </section>
      <section className="card"><h2>Smart testing</h2><p><strong>{testStrategy}</strong></p>
        {report.testing.files.length > 0 && <ul>{report.testing.files.map(file => <li key={file}><code>{file}</code></li>)}</ul>}
        {report.testing.untraced.map(file => <p key={file}>No test traced from <code>{file}</code>.</p>)}
        {report.testing.unsupported.map(file => <p key={file}>Structural analysis unavailable for <code>{file}</code>.</p>)}
        {report.testing.removedTests.map(file => <p key={file}>Removed test <code>{file}</code>.</p>)}
      </section>
    </div>
    <p className="sub">Static analysis covers TypeScript and JavaScript and follows relative module references. Runtime behavior and project aliases may require additional review.</p>
  </>;
}
