import { useRef, useState, type DragEvent } from "react";
import { useApp } from "../app/App";

const SKIP = /^(node_modules|\.git|dist|build|vendor|__pycache__|\.next)$/;
async function walk(en: FileSystemEntry, base: string, out: { path: string; file: File }[]) {
  if (en.isFile) { const f = await new Promise<File>((ok, no) => (en as FileSystemFileEntry).file(ok, no)); out.push({ path: base + en.name, file: f }); return; }
  if (SKIP.test(en.name)) return;
  const rd = (en as FileSystemDirectoryEntry).createReader();
  for (;;) { const b = await new Promise<FileSystemEntry[]>((ok, no) => rd.readEntries(ok, no)); if (!b.length) break; for (const c of b) await walk(c, base + en.name + "/", out); }
}

export function LocalCodePicker() {
  const { analyzeLocal } = useApp();
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const zip = useRef<HTMLInputElement>(null);
  const dir = useRef<HTMLInputElement | null>(null);
  const fromZip = (file: File) => analyzeLocal({ kind: "zip", file, name: file.name.replace(/\.zip$/i, "") });
  const drop = async (e: DragEvent) => {
    e.preventDefault(); setOver(false);
    const it = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry()).filter((x): x is FileSystemEntry => !!x), f0 = e.dataTransfer.files[0];
    setError("");
    if (!it.length) {
      if (f0 && /\.zip$/i.test(f0.name)) return fromZip(f0);
      setError("Choose or drop a ZIP file or folder.");
      return;
    }
    if (f0 && it[0].isFile && /\.zip$/i.test(it[0].name)) return fromZip(f0);
    try {
      const files: { path: string; file: File }[] = [];
      for (const entry of it) await walk(entry, "", files);
      if (!files.length) throw new Error("No files were found in that selection.");
      analyzeLocal({ kind: "files", files, name: it[0].name });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Those files couldn’t be read.");
    }
  };
  return <div className={"drop" + (over ? " on" : "")} role="group" aria-label="Analyze local code" onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <span>Drop a ZIP file or folder here. It’s counted on this device and nothing is uploaded.</span>
      <button className="btn sm" onClick={() => zip.current?.click()}>Choose .zip</button><button className="btn sm" onClick={() => dir.current?.click()}>Choose folder</button>
      <input ref={zip} type="file" accept=".zip" hidden aria-label="Choose a zip file" onChange={e => e.target.files?.[0] && fromZip(e.target.files[0])} />
      <input ref={el => { dir.current = el; el?.setAttribute("webkitdirectory", ""); }} type="file" hidden aria-label="Choose a folder" onChange={e => { const fl = e.target.files; if (fl?.length) analyzeLocal({ kind: "files", files: [...fl].map(f => ({ path: f.webkitRelativePath || f.name, file: f })), name: (fl[0].webkitRelativePath || "folder").split("/")[0] }); }} />
      {error && <p role="alert">{error}</p>}
    </div>;
}
