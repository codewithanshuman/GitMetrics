import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, ClipboardPaste, Copy, FlaskConical, Play, RotateCcw, Search, Star } from "lucide-react";
import { toolCatalog } from "../app/toolCatalog";
import { binaryLimit, inputLimit, utilities, utilityById, utilityGroups } from "../../tools/utilities";
import { saveFile, store } from "../lib/util";
import { UtilityResultTree, parseUtilityTree } from "./UtilityResultTree";
import { ToolGlyph } from "./UtilityIcons";

const categories = [
  { id: "gitmetrics", title: "GitMetrics", count: Object.keys(toolCatalog).length },
  ...utilityGroups.map(group => ({ id: group.id, title: group.title, count: group.tools.length })),
];
const cards = [
  ...Object.entries(toolCatalog).map(([id, tool]) => ({ ...tool, id, group: "gitmetrics", href: `#tools/${id}`, search: tool.keywords })),
  ...utilities.map(tool => ({
    ...tool, href: `#tools/util/${tool.id}`, search: tool.id.replaceAll("-", " ") + " " + tool.fields.map(field => field.label).join(" "),
  })),
];

const downloadTypes: Record<string, [extension: string, mime: string]> = {
  "json-diff": ["json", "application/json"], "file-checksum": ["json", "application/json"],
  "json-format": ["json", "application/json"], "json-minify": ["json", "application/json"],
  "json-sort": ["json", "application/json"], "json-merge-patch": ["json", "application/json"],
  "yaml-to-json": ["json", "application/json"], "toml-to-json": ["json", "application/json"],
  "ndjson-to-json": ["json", "application/json"], "csv-to-json": ["json", "application/json"],
  "json-to-csv": ["csv", "text/csv"], "json-to-ndjson": ["ndjson", "application/x-ndjson"],
  "json-to-yaml": ["yaml", "application/yaml"], "yaml-format": ["yaml", "application/yaml"],
  "json-to-toml": ["toml", "application/toml"], "json-to-typescript": ["ts", "text/plain"],
  "sql-insert": ["sql", "text/plain"], "text-diff": ["diff", "text/plain"],
};

export function Toolbox() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [pinned, setPinned] = useState<string[]>(() => {
    const saved = store.get<unknown>("gm.pinned-tools", []);
    return Array.isArray(saved) ? saved.filter((item): item is string => typeof item === "string") : [];
  });

  function toggle(id: string) {
    const next = pinned.includes(id) ? pinned.filter(item => item !== id) : [...pinned, id];
    setPinned(next);
    store.set("gm.pinned-tools", next);
  }

  const visible = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return cards.filter(card => {
      const text = `${card.title} ${card.description} ${card.search} ${categories.find(group => group.id === card.group)?.title}`.toLowerCase();
      return (filter === "all" || filter === card.group || (filter === "pinned" && pinned.includes(card.id))) &&
        terms.every(term => text.includes(term));
    });
  }, [query, filter, pinned]);

  return <>
    <header className="toolbox-hero">
      <div className="toolbox-hero-content">
        <h1>Developer tools</h1>
        <p>{cards.length} tools for building software, studying, and working with data.</p>
        <div className="toolbox-search">
          <Search size={19} aria-hidden="true" />
          <input type="search" aria-label="Search developer tools" placeholder="Find a tool, e.g. JSON, subnet, GPA" value={query} onChange={event => setQuery(event.target.value)} />
        </div>
      </div>
    </header>
    <div className="toolbox-layout">
      <nav className="toolbox-nav" aria-label="Tool categories">
        <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}><span>All tools</span><small>{cards.length}</small></button>
        <button type="button" aria-pressed={filter === "pinned"} onClick={() => setFilter("pinned")}><span><Star size={15} aria-hidden="true" /> Saved</span><small>{pinned.length}</small></button>
        {categories.map(group => <button key={group.id} type="button" aria-pressed={filter === group.id} onClick={() => setFilter(group.id)}>
          <span>{group.title}</span><small>{group.count}</small>
        </button>)}
      </nav>
      <div className="toolbox-content">
        <p className="sub toolbox-count" role="status">{visible.length} {visible.length === 1 ? "tool" : "tools"} shown</p>
        {!visible.length && <p className="card">{filter === "pinned" && !query ? "Use the star on a tool card to save it here." : "No matching tools. Try a different search or category."}</p>}
        {categories.map(group => {
          const shown = visible.filter(tool => tool.group === group.id);
          if (!shown.length) return null;
          return <section className="toolbox-section" key={group.id} aria-labelledby={`tool-group-${group.id}`}>
            <h2 id={`tool-group-${group.id}`}>{group.title}</h2>
            <ul className="tools-grid">
              {shown.map(tool => <li className="toolbox-card" key={tool.id}>
                <a href={tool.href}>
                  <ToolGlyph group={group.id} id={tool.id} />
                  <strong>{tool.title}</strong>
                  <p>{tool.description}</p>
                  <ArrowRight size={15} className="toolbox-card-arrow" aria-hidden="true" />
                </a>
                <button type="button" className="tool-star" aria-pressed={pinned.includes(tool.id)}
                  aria-label={`${pinned.includes(tool.id) ? "Unsave" : "Save"} ${tool.title}`} onClick={() => toggle(tool.id)}>
                  <Star size={16} aria-hidden="true" />
                </button>
              </li>)}
            </ul>
          </section>;
        })}
      </div>
    </div>
  </>;
}

export function UtilityPage({ id }: { id: string }) {
  const tool = utilityById.get(id);
  const initial = () => Object.fromEntries(tool?.fields.map(field => [field.key, field.kind === "select" ? field.sample : ""]) ?? []);
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [attachments, setAttachments] = useState<Record<string, File>>({});
  const [sourceKey, setSourceKey] = useState("");
  const [resultView, setResultView] = useState<"text" | "tree">("text");
  const [output, setOutput] = useState<string>();
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [stale, setStale] = useState(false);
  const active = useRef<{ worker: Worker; timeout: ReturnType<typeof setTimeout> }>();
  const file = useRef<HTMLInputElement>(null);
  const binary = useRef<HTMLInputElement>(null);
  const areas = tool?.fields.filter(field => field.kind === "area") ?? [];
  const source = areas.find(field => field.key === sourceKey) ?? areas[0];
  const tree = useMemo(() => parseUtilityTree(output), [output]);
  const uploadJob = useRef(0);
  const category = categories.find(group => group.id === tool?.group);

  function dispose() {
    if (!active.current) return;
    active.current.worker.terminate();
    clearTimeout(active.current.timeout);
    active.current = undefined;
  }

  useEffect(() => {
    document.title = (tool?.title ?? "Unknown tool") + " · GitMetrics";
    return () => { dispose(); uploadJob.current++; };
  }, [tool]);

  function edit(key: string, value: string) {
    uploadJob.current++;
    setValues(previous => ({ ...previous, [key]: value }));
    setError("");
    setStatus("");
    if (output !== undefined) setStale(true);
  }

  function loadExample() {
    if (!tool) return;
    uploadJob.current++;
    setAttachments({});
    if (binary.current) binary.current.value = "";
    setValues(Object.fromEntries(tool.fields.map(field => [field.key, field.sample])));
    setError("");
    setStatus("Example loaded.");
    setStale(output !== undefined);
  }

  async function readFile(selected: File | undefined) {
    if (!selected || !source) return;
    const job = ++uploadJob.current;
    if (selected.size > inputLimit) {
      setError("Choose a text file up to 256 KiB.");
      return;
    }
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await selected.arrayBuffer());
      if (job !== uploadJob.current) return;
      if (text.includes("\0")) throw new Error("Not a text file.");
      edit(source.key, text);
      setStatus("File loaded.");
    } catch {
      if (job === uploadJob.current) setError("Couldn’t read this file as UTF-8 text.");
    }
  }

  async function paste() {
    if (!source) return;
    const job = ++uploadJob.current;
    try {
      const text = await navigator.clipboard.readText();
      if (job !== uploadJob.current) return;
      if (new TextEncoder().encode(text).byteLength > inputLimit) {
        setError("Clipboard text is larger than 256 KiB.");
        return;
      }
      edit(source.key, text);
      setStatus("Pasted from clipboard.");
    } catch {
      if (job === uploadJob.current) setError("Clipboard access is unavailable. Paste directly into the text field.");
    }
  }

  function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tool || working) return;
    uploadJob.current++;
    setWorking(true);
    setError("");
    setStatus("Running…");
    setStale(output !== undefined);
    const finish = (result?: string, message?: string) => {
      dispose();
      setWorking(false);
      if (!message) setOutput(result);
      setError(message ?? "");
      setStale(Boolean(message) && output !== undefined);
      setStatus(message ? "" : result === "" ? "Completed with an empty result." : "Result ready.");
    };

    try {
      const worker = new Worker(new URL("../worker/utility.worker.ts", import.meta.url), { type: "module" });
      active.current = { worker, timeout: setTimeout(() => finish(undefined, "The operation took too long. Try a smaller or simpler input."), 8000) };
      worker.onmessage = ({ data }: MessageEvent<{ output?: string; error?: string }>) => finish(data.output, data.error);
      worker.onerror = () => finish(undefined, "Couldn’t start the tool. Reload the page and try again.");
      worker.onmessageerror = () => finish(undefined, "Couldn’t read the tool result.");
      worker.postMessage({ id, values, files: attachments });
    } catch {
      finish(undefined, "Couldn’t start the tool in this browser.");
    }
  }

  async function copy() {
    if (output === undefined) return;
    try {
      await navigator.clipboard.writeText(output);
      setStatus("Copied to clipboard.");
    } catch {
      setStatus("Clipboard access is unavailable. Select and copy the result.");
    }
  }

  if (!tool) return <div className="page"><h1>Tool unavailable</h1><a href="#tools">Back to all developer tools</a></div>;

  const [extension, mime] = downloadTypes[id] ?? ["txt", "text/plain"];
  const colorValues = /^(?:color-|rgb-to-hex|hex-to-)/.test(id) && output
    ? output.split("\n").filter(line => /^(?:#[a-f\d]{6}|(?:rgb|hsl)\([\d.%, ]+\))$/i.test(line)) : [];

  return <div className="page workbench">
    <a className="tools-back" href="#tools">← All developer tools</a>
    <header className="workbench-heading">
      <ToolGlyph group={tool.group} id={tool.id} size={27} />
      <div><span className="sub">{category?.title}</span><h1>{tool.title}</h1><p>{tool.description}</p></div>
    </header>
    <div className="workbench-grid">
      <form className="workbench-panel" onSubmit={run} onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && event.key === "Enter") event.currentTarget.requestSubmit();
      }}>
        <div className="workbench-panel-head">
          <h2>Input</h2>
          <div className="workbench-actions">
            <button className="btn sm" type="button" disabled={working} onClick={loadExample}><FlaskConical size={15} aria-hidden="true" /> Example</button>
            {source && <>
              {areas.length > 1 && <select aria-label="Input for paste or file" disabled={working} value={source.key} onChange={event => {
                uploadJob.current++;
                setSourceKey(event.target.value);
              }}>{areas.map(field => <option key={field.key} value={field.key}>{field.label}</option>)}</select>}
              <button className="btn sm" type="button" disabled={working} onClick={() => void paste()}><ClipboardPaste size={15} aria-hidden="true" /> Paste</button>
              <button className="btn sm" type="button" disabled={working} onClick={() => file.current?.click()}><ArrowUpFromLine size={15} aria-hidden="true" /> Open text file</button>
              <input hidden type="file" ref={file} aria-label="Text file" onChange={event => { void readFile(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} /></>}
            <button className="btn sm" type="button" disabled={working} onClick={() => {
              uploadJob.current++;
              if (binary.current) binary.current.value = "";
              setAttachments({}); setSourceKey(""); setResultView("text");
              setValues(initial()); setOutput(undefined); setError(""); setStatus(""); setStale(false);
            }}><RotateCcw size={15} aria-hidden="true" /> Reset</button>
          </div>
        </div>
        <div className="workbench-fields">
          {tool.fields.map(field => <label key={field.key} className={(field.kind === "area" || field.kind === "file") ? "workbench-wide" : undefined}>{field.label}
            {field.kind === "file" ? <>
              <input type="file" ref={binary} required={!values[field.key]} disabled={working} onChange={event => {
                const selected = event.target.files?.[0];
                edit(field.key, "");
                if (selected && selected.size > binaryLimit) {
                  event.target.value = "";
                  setAttachments({});
                  setError("Files must be 32 MiB or smaller.");
                  return;
                }
                setAttachments(selected ? { [field.key]: selected } : {});
              }} />
              <small className="sub">{values[field.key] ? "Using the built-in example file." : "Any file type up to 32 MiB."}</small>
            </> : field.kind === "area" ? <textarea rows={tool.fields.length > 1 ? 6 : 12} spellCheck={false} required={!field.optional} disabled={working}
              value={values[field.key] ?? ""} onChange={event => edit(field.key, event.target.value)} /> :
              field.kind === "select" ? <select disabled={working} value={values[field.key]} onChange={event => edit(field.key, event.target.value)}>
                {field.choices?.map(value => <option key={value}>{value}</option>)}
              </select> : <input spellCheck={false} autoComplete="off" type={field.key === "key" ? "password" : "text"} required={!field.optional}
                disabled={working} value={values[field.key] ?? ""} onChange={event => edit(field.key, event.target.value)} />}
          </label>)}
        </div>
        <div className="workbench-actions">
          <button className="btn pri" disabled={working}><Play size={15} aria-hidden="true" /> Run tool</button>
          {working && <button className="btn" type="button" onClick={() => { dispose(); setWorking(false); setStatus("Cancelled."); }}>Cancel</button>}
        </div>
        {error && <p className="workbench-error" role="alert">{error}</p>}
        <p className="sub" role="status">{status}</p>
      </form>
      <section className="workbench-panel" aria-label="Tool result" aria-busy={working}>
        <div className="workbench-panel-head">
          <h2>Result</h2>
          <div className="workbench-actions">
            {tree && <>
              <button className="btn sm" type="button" aria-pressed={resultView === "text"} onClick={() => setResultView("text")}>Text</button>
              <button className="btn sm" type="button" aria-pressed={resultView === "tree"} onClick={() => setResultView("tree")}>JSON tree</button>
            </>}
            <button className="btn sm" type="button" disabled={stale || working || output === undefined} onClick={() => void copy()}><Copy size={15} aria-hidden="true" /> Copy</button>
            <button className="btn sm" type="button" disabled={stale || working || output === undefined}
              onClick={() => output !== undefined && saveFile(`${id}.${extension}`, mime + ";charset=utf-8", output)}><ArrowDownToLine size={15} aria-hidden="true" /> Download</button>
          </div>
        </div>
        {stale && <p className="sub">Run with the updated inputs to refresh this result.</p>}
        {!!colorValues.length && <div className="workbench-swatches">{colorValues.map((value, i) =>
          <div key={i}><span style={{ backgroundColor: value }} /><code>{value}</code></div>)}</div>}
        {tree && resultView === "tree" ? <UtilityResultTree key={output} value={tree} /> : output !== undefined ? <textarea className="workbench-output" aria-label="Result text" spellCheck={false} readOnly value={output} />
          : <div className="workbench-empty">Run the tool to see its result.</div>}
      </section>
    </div>
  </div>;
}
