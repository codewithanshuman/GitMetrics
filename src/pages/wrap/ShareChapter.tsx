import { useLayoutEffect, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpRight, ChartColumn, Fingerprint, Images, Link2, RectangleVertical, Square } from "lucide-react";
import type { WrapReport } from "../../core/wrap/summary";
import { posterSizes, publicWrapLink, renderWrapPoster, saveWrapImage, type PosterDesign, type PosterFormat } from "../../lib/wrapShare";
import "./share.css";

export function ShareChapter({ report }: { report: WrapReport }) {
  const [design, setDesign] = useState<PosterDesign>("builder");
  const [format, setFormat] = useState<PosterFormat>("square");
  const [description, setDescription] = useState("");
  const [drawingError, setDrawingError] = useState("");
  const [message, setMessage] = useState("");
  const [manualCopy, setManualCopy] = useState(false);
  const [saving, setSaving] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const url = publicWrapLink(report, window.location.href);

  useLayoutEffect(() => {
    if (!canvas.current) return;
    try {
      setDescription(renderWrapPoster(canvas.current, report, design, format));
      setDrawingError("");
    } catch {
      setDrawingError("Your browser couldn’t render the poster. You can still share the public link.");
    }
    setMessage("");
  }, [report, design, format]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setManualCopy(false);
      setMessage("Public Wrap link copied.");
    } catch {
      setManualCopy(true);
      setMessage("Select and copy the public link below.");
    }
  }

  async function download() {
    if (!canvas.current) return;
    setSaving(true);
    try {
      await saveWrapImage(canvas.current, report, design, format);
      setMessage("Share image downloaded.");
    } catch {
      setMessage("The poster couldn’t be downloaded. Try again or copy the public link.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="wrap-poster-studio">
    <div className="wrap-poster-controls">
      <p className="wrap-slide-tag"><Images size={18} aria-hidden="true" /> SHARE YOUR WRAP</p>
      <h3>Make your poster.</h3>
      <fieldset className="wrap-poster-options">
        <legend>Design</legend>
        <label><input type="radio" name="wrap-poster-design" value="builder" checked={design === "builder"} onChange={() => setDesign("builder")} />
          <span><Fingerprint size={17} aria-hidden="true" /> Builder type</span></label>
        <label><input type="radio" name="wrap-poster-design" value="activity" checked={design === "activity"} onChange={() => setDesign("activity")} />
          <span><ChartColumn size={17} aria-hidden="true" /> Activity</span></label>
      </fieldset>
      <fieldset className="wrap-poster-options">
        <legend>Format</legend>
        <label><input type="radio" name="wrap-poster-format" value="square" checked={format === "square"} onChange={() => setFormat("square")} />
          <span><Square size={16} aria-hidden="true" /> Square · 1:1</span></label>
        <label><input type="radio" name="wrap-poster-format" value="story" checked={format === "story"} onChange={() => setFormat("story")} />
          <span><RectangleVertical size={16} aria-hidden="true" /> Story · 9:16</span></label>
      </fieldset>
      {report.mode === "connected" && <p className="wrap-poster-scope">This poster uses connected totals and may include private activity visible to your token. Shared links open the public Wrap.</p>}
      {report.dailySource === "public-profile" && design === "activity" && <p className="wrap-poster-scope">The public profile calendar can include anonymous private contributions shared by the account owner.</p>}
      <div className="wrap-poster-actions">
        <button type="button" className="wrap-primary" onClick={() => void download()} disabled={saving || Boolean(drawingError)}>
          <ArrowDownToLine size={17} aria-hidden="true" />{saving ? "Saving PNG…" : "Download PNG"}
        </button>
        <button type="button" className="wrap-secondary" onClick={() => void copyLink()}><Link2 size={16} aria-hidden="true" />Copy public link</button>
      </div>
      <a className="wrap-poster-permalink" href={url} target="_blank" rel="noreferrer">Open public Wrap <ArrowUpRight size={14} aria-hidden="true" /></a>
      {message && <p className="wrap-poster-status" role="status">{message}</p>}
      {manualCopy && <input aria-label="Public Wrap link" className="wrap-poster-manual" readOnly value={url} onFocus={event => event.currentTarget.select()} />}
    </div>
    <figure className="wrap-poster-preview">
      {drawingError && <p role="alert">{drawingError}</p>}
      <canvas ref={canvas} hidden={Boolean(drawingError)} role="img" aria-label={description} data-format={format} />
      {!drawingError && <figcaption>PNG <span aria-hidden="true">/</span> {posterSizes[format].width} × {posterSizes[format].height} px</figcaption>}
    </figure>
  </div>;
}
