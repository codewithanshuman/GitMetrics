import { isLosslessNumber, parse } from "lossless-json";
import { useState } from "react";

type Branch = Record<string, unknown> | unknown[];

function isBranch(value: unknown): value is Branch {
  return Boolean(value) && typeof value === "object" && !isLosslessNumber(value);
}

export function parseUtilityTree(output: string | undefined) {
  if (output === undefined || !/^\s*[\[{]/.test(output)) return undefined;
  try {
    const value: unknown = parse(output);
    return isBranch(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function Leaf({ name, value }: { name: string; value: unknown }) {
  const text = isLosslessNumber(value) ? value.toString() : JSON.stringify(value);
  return <li className="workbench-tree-leaf"><b>{name}</b><code>{text}</code></li>;
}

function TreeNode({ name, value, depth }: { name: string; value: Branch; depth: number }) {
  const [open, setOpen] = useState(depth === 0);
  const [page, setPage] = useState(0);
  const keys = open ? Object.keys(value) : undefined;
  const count = Array.isArray(value) ? value.length : keys?.length;
  const type = Array.isArray(value) ? "Array" : "Object";
  const pageSize = 50;
  const offset = page * pageSize;
  return <li>
    <details open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary><b>{name}</b> <small>{type}{count !== undefined && ` · ${count}`}</small></summary>
      {keys && depth < 20 && <ul>
        {keys.slice(offset, offset + pageSize).map(key => {
          const child = (value as Record<string, unknown>)[key];
          return isBranch(child) ? <TreeNode name={key} value={child} depth={depth + 1} key={key} /> :
            <Leaf name={key} value={child} key={key} />;
        })}
        {keys.length > pageSize && <li className="workbench-tree-pages">
          <button type="button" className="btn sm" disabled={!page} onClick={() => setPage(index => index - 1)}>Previous</button>
          <span>{offset + 1}–{Math.min(offset + pageSize, keys.length)} of {keys.length}</span>
          <button type="button" className="btn sm" disabled={offset + pageSize >= keys.length} onClick={() => setPage(index => index + 1)}>Next</button>
        </li>}
      </ul>}
      {open && depth >= 20 && <p className="sub">Use Text view to read deeper values.</p>}
    </details>
  </li>;
}

export function UtilityResultTree({ value }: { value: Branch }) {
  return <ul className="workbench-tree" aria-label="JSON result tree"><TreeNode name="Root" value={value} depth={0} /></ul>;
}
