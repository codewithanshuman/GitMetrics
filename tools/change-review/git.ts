import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, relative, isAbsolute, sep } from "node:path";

import type { Snapshot } from "./snapshot";

export function repository(cwd: string) {
  function git(args: string[], directory = cwd) {
    return execFileSync("git", args, {
      cwd: directory, encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  }

  const root = git(["rev-parse", "--show-toplevel"]).trimEnd();

  function snapshot(ref?: string): Snapshot {
    if (ref !== undefined) {
      const commit = git(["rev-parse", "--verify", "--end-of-options", ref + "^{commit}"], root).trim();
      const entries = git(["ls-tree", "-rz", commit], root).split("\0").filter(Boolean);
      const blobs = new Map<string, string>();
      const files = new Set<string>();
      for (const entry of entries) {
        const tab = entry.indexOf("\t");
        const [mode, , object] = entry.slice(0, tab).split(" ");
        const file = entry.slice(tab + 1);
        files.add(file);
        if (mode === "100644" || mode === "100755") blobs.set(file, object);
      }
      return { files, read: file => {
        const object = blobs.get(file);
        return object ? git(["cat-file", "blob", object], root) : undefined;
      } };
    }

    const files = new Set(git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"], root)
      .split("\0").filter(file => file && exists(file)));
    return { files, read: file => {
      const absolute = join(root, file);
      if (!lstatSync(absolute).isFile()) return undefined;
      const canonical = realpathSync(absolute);
      const fromRoot = relative(root, canonical);
      if (fromRoot === ".." || fromRoot.startsWith(".." + sep) || isAbsolute(fromRoot)) return undefined;
      return readFileSync(absolute, "utf8");
    } };

    function exists(file: string) {
      try {
        lstatSync(join(root, file));
        return true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT" || (error as NodeJS.ErrnoException).code === "ENOTDIR") return false;
        throw error;
      }
    }
  }

  function changed(base: string, head?: string) {
    const args = ["diff", "--no-ext-diff", "--no-renames", "--name-only", "-z", base];
    if (head !== undefined) args.push(head);
    const files = git([...args, "--"], root).split("\0").filter(Boolean);
    if (head === undefined) files.push(...git(["ls-files", "-z", "--others", "--exclude-standard"], root)
      .split("\0").filter(Boolean));
    return [...new Set(files)].sort();
  }

  function revision(ref: string) {
    return git(["rev-parse", "--verify", "--end-of-options", ref + "^{commit}"], root).trim();
  }

  return { snapshot, changed, revision };
}
