import { useState } from "react";
import { LocalCodePicker } from "../ui/LocalCodePicker";
import { useApp } from "../app/App";
import { recents, watchlist } from "../app/analysis";
import { compact } from "../lib/util";
import { Sparkline } from "../ui/charts";
import { PixelEdge, PixelIcon } from "../ui/parts";

const mascot = import.meta.env.BASE_URL + "octocat.png";
const DESK: [string, string, string, string][] = [["folder", "Code map", "6%", "16%"], ["chart", "Health", "11%", "60%"], ["bomb", "Secrets", "4%", "38%"], ["lens", "Architecture", "86%", "14%"], ["floppy", "Reports", "89%", "42%"], ["trash", "Tech debt", "83%", "66%"]];

const FEATS = [["Architecture map", "See how every file connects, with circular imports flagged."], ["Health score", "One grade from six dimensions, with every input shown."], ["Source scan", "Finds leaked secrets, risky calls and TODO debt."], ["Vulnerability scan", "Checks dependencies against the OSV.dev database."], ["Pull request review", "Paste a PR link for an instant risk assessment."], ["Private by design", "Runs in your browser. Your code never reaches our servers."]];

export function Landing() {
  const { go } = useApp(), [q, setQ] = useState("");
  const watch = watchlist(), rec = recents();
  return <div className="land">
    <section className="hero">
      {DESK.map(([icon, label, x, y]) => <div key={label} className="desk" style={{ left: x, top: y }}><PixelIcon name={icon} /><span>{label}</span></div>)}
      <div className="sky">
    <h1>See what’s really inside any repo</h1>
    <div className="paperwin"><p className="lede">Architecture, health, security and team dynamics for any GitHub repository, in about a minute. <mark>No sign-in and no server.</mark></p></div>
    <form className="bigform" onSubmit={e => { e.preventDefault(); go(q); }}><span className="pre">github.com/</span><input autoFocus aria-label="Repository, as owner/name, a GitHub URL, a pull request link, or @user" placeholder="owner/repo, a pull request link, or @user" autoComplete="off" spellCheck={false} required value={q} onChange={e => setQ(e.target.value)} /><button className="btn pri">Analyze</button></form>
    <div className="chips">{[["pallets/flask", "pallets/flask"], ["expressjs/express", "expressjs/express"], ["Compare both", "pallets/flask expressjs/express"], ["@pallets", "@pallets"]].map(([l, v]) => <button key={v} className="chip" onClick={() => go(v)}>{l}</button>)}</div>
      </div>
      <img className="mascot" src={mascot} alt="" />
      <PixelEdge />
    </section>
    <div className="land-in">
    <LocalCodePicker />
    {watch.length > 0 && <section className="recent"><h2>Watchlist</h2><div className="rgrid">{watch.map(r => <button key={r.name} className="rcard" onClick={() => go(r.name)}><div><strong>{r.name}</strong><small>{r.health != null ? `health ${r.health}` : "not scored"}{r.lines != null ? ` · ${compact(r.lines)} lines` : ""}</small></div>{r.series && r.series.length > 1 && <Sparkline values={r.series} />}</button>)}</div></section>}
    {rec.length > 0 && <section className="recent"><h2>Recent</h2><div className="rgrid">{rec.map(r => <button key={r.name} className="rcard" onClick={() => go(r.name)}><div><strong>{r.name}</strong><small>{r.lines != null ? compact(r.lines) + " lines" : ""}{r.grade ? ` · grade ${r.grade}` : ""}</small></div></button>)}</div></section>}
    <div className="feats">{FEATS.map(([t, d]) => <div key={t}><h3>{t}</h3><p>{d}</p></div>)}</div>
  </div></div>;
}
