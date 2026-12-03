import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { reviewChanges } from "../tools/change-review";

let cwd: string;
function git(...args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}
function write(file: string, text: string) {
  const path = join(cwd, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
function commit() {
  git("add", "-A");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgSign=false", "commit", "-qm", "fixture");
  return git("rev-parse", "HEAD").trim();
}

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "gitmetrics-review-"));
  git("init", "-q");
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

describe("change review", () => {
  it("traces a signature change through a re-export to a test and identifies the caller", () => {
    write("service.ts", "export function lookup(id: number) { return id; }\n");
    write("index.ts", 'export { lookup } from "./service.js";\n');
    write("tests/service.test.ts", 'import { lookup } from "../index";\nfunction check() { return lookup(1); }\n');
    const base = commit();
    write("service.ts", "export function lookup(id: number, limit: number) { return id + limit; }\n");
    const head = commit();
    write("untracked.ts", "export const ignored = true;\n");
    const report = reviewChanges({ cwd, base, head });
    expect(report.changes).toHaveLength(1);
    expect(report.changes[0].symbols).toContainEqual(expect.objectContaining({
      name: "lookup", api: true, change: "modified", signatureChanged: true,
    }));
    expect(report.regressions[0].reason).toContain("requires more arguments");
    expect(report.testing).toMatchObject({ strategy: "targeted", files: ["tests/service.test.ts"] });
    const trace = report.impact.find(entry => entry.file === "tests/service.test.ts")?.trace;
    expect(trace?.map(step => step.target)).toEqual(["service.ts", "index.ts"]);
    expect(trace?.[1].consumers).toContain("check");
  });

  it("uses the base graph for deletions and includes new worktree tests", () => {
    write("src/api.ts", "export const enabled = true;\n");
    write("tests/api.test.ts", 'import { enabled } from "../src/api";\nconsole.log(enabled);\n');
    commit();
    rmSync(join(cwd, "src/api.ts"));
    write("tests/new.test.ts", "console.log(true);\n");
    const report = reviewChanges({ cwd, base: "HEAD" });
    expect(report.regressions).toContainEqual(expect.objectContaining({ symbol: "enabled" }));
    expect(report.regressions).toContainEqual(expect.objectContaining({
      file: "tests/api.test.ts", symbol: "../src/api", reason: expect.stringContaining("missing"),
    }));
    expect(report.impact).toContainEqual(expect.objectContaining({ file: "tests/api.test.ts", snapshot: "base" }));
    expect(report.testing.files).toEqual(["tests/api.test.ts", "tests/new.test.ts"]);
  });

  it("ignores comment and spacing edits and falls back for unsupported changes", () => {
    write("api.ts", "export const enabled = true;\n");
    commit();
    write("api.ts", "// explanation\nexport const enabled=true;\n");
    write("settings.json", "{}\n");
    const report = reviewChanges({ cwd, base: "HEAD" });
    expect(report.changes[0].classification).toBe("no-structural-change");
    expect(report.testing).toMatchObject({ strategy: "full-suite", unsupported: ["settings.json"] });
  });

  it("flags newly introduced syntax errors", () => {
    write("api.ts", "export const enabled = true;\n");
    commit();
    write("api.ts", "export const enabled = ;\n");
    const report = reviewChanges({ cwd, base: "HEAD" });
    expect(report.regressions).toContainEqual(expect.objectContaining({ symbol: "(syntax)" }));
    expect(report.testing.strategy).toBe("full-suite");
  });
});
