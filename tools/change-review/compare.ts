import { sourceFile, type Snapshot } from "./snapshot";
import { readModule, syntaxErrors, type Dependency } from "./source";

const testFile = /(?:^|\/)(?:tests?|__tests__)\/|\.(?:spec|test)\.[^.]+$/i;

interface Step extends Dependency {
  importer: string;
}

export function compareSnapshots(
  base: Snapshot, head: Snapshot, changedFiles: string[], comparison: { base: string; head: string },
) {
  const before = index(changedFiles.length ? base : { ...base, files: new Set<string>() });
  const after = index(changedFiles.length ? head : { ...head, files: new Set<string>() });
  const regressions: { file: string; symbol: string; reason: string }[] = [];

  const changes = changedFiles.map(file => {
    const previousModule = before.modules.get(file);
    const currentModule = after.modules.get(file);
    const old = previousModule?.units;
    const next = currentModule?.units;
    const errors = syntaxErrors(file, currentModule?.text);
    if (errors.length) {
      const previousErrors = new Set(syntaxErrors(file, previousModule?.text));
      for (const reason of errors.filter(error => !previousErrors.has(error))) {
        regressions.push({ file, symbol: "(syntax)", reason });
      }
    }
    const symbols = [...new Set([...old?.keys() ?? [], ...next?.keys() ?? []])].flatMap(key => {
      const previous = old?.get(key);
      const current = next?.get(key);
      if (previous && current && previous.text === current.text && previous.exported === current.exported) return [];
      const unit = current ?? previous!;
      const signatureChanged = Boolean(previous && current && previous.signature !== current.signature);
      const api = Boolean(previous?.exported || current?.exported);
      const stillExported = current?.exported || [...next?.values() ?? []].some(
        candidate => candidate.name === unit.name && candidate.exported,
      );
      if (previous?.exported && !stillExported) {
        regressions.push({ file, symbol: unit.name, reason: "Previously exported declaration was removed or made private. Check callers and re-exports." });
      } else if (previous?.exported && current?.exported && signatureChanged) {
        const reason = (current.required ?? 0) > (previous.required ?? 0)
          ? "Public function now requires more arguments. Check existing call sites."
          : "Public function signature changed. Check caller compatibility.";
        regressions.push({ file, symbol: unit.name, reason });
      }
      return [{
        name: unit.name, kind: unit.kind, api, signatureChanged,
        before: previous?.text, after: current?.text,
        change: !previous ? "added" : !current ? "removed" : "modified",
      }];
    });
    const status = !before.files.has(file) ? "added" : !after.files.has(file) ? "removed" : "modified";
    const classification = !old && !next ? "unsupported" : symbols.length || errors.length ? "semantic" :
      status === "modified" ? "no-structural-change" : "file-change";
    return { file, status, classification, symbols };
  });

  for (const [file, module] of after.modules) {
    const previous = before.modules.get(file);
    if (!previous) continue;
    for (const { specifier, target } of previous.dependencies) {
      if (!module.unresolved.has(specifier) || after.modules.has(target)) continue;
      if (regressions.some(risk => risk.file === file && risk.symbol === specifier)) continue;
      regressions.push({ file, symbol: specifier, reason: `This import previously resolved to ${target}, which is missing from the head snapshot.` });
    }
  }

  const roots = changes.filter(change => change.classification === "semantic" || change.classification === "file-change")
    .map(change => change.file);
  const impacted = new Map<string, { file: string; trace: Step[]; snapshot: "base" | "head" }>();
  const covered = new Set<string>();
  for (const [snapshot, graph] of [["head", after], ["base", before]] as const) {
    for (const root of roots) {
      const queue = [{ file: root, trace: [] as Step[] }];
      const seen = new Set([root]);
      for (const { file, trace } of queue) {
        if (trace.length) {
          const existing = impacted.get(file);
          if (!existing || trace.length < existing.trace.length) impacted.set(file, { file, trace, snapshot });
          if (after.modules.has(file) && testFile.test(file)) covered.add(root);
        }
        for (const step of graph.dependents.get(file) ?? []) {
          if (seen.has(step.importer)) continue;
          seen.add(step.importer);
          queue.push({ file: step.importer, trace: [...trace, step] });
        }
      }
    }
  }

  const tests = [...new Set([...roots, ...impacted.keys()])]
    .filter(file => after.modules.has(file) && testFile.test(file)).sort();
  const untraced = roots.filter(file => !testFile.test(file) && !covered.has(file));
  const unsupported = changes.filter(change => change.classification === "unsupported").map(change => change.file);
  const removedTests = roots.filter(file => testFile.test(file) && !after.modules.has(file));
  const fullSuite = untraced.length > 0 || unsupported.length > 0 || removedTests.length > 0;

  return {
    comparison,
    changes,
    regressions,
    impact: [...impacted.values()].sort((a, b) => a.file.localeCompare(b.file)),
    testing: {
      strategy: fullSuite ? "full-suite" : tests.length ? "targeted" : "no-tests-selected",
      files: tests, untraced, unsupported, removedTests,
    },
  };
}

function index(snapshot: Snapshot) {
  const modules = new Map<string, NonNullable<ReturnType<typeof readModule>>>();
  const dependents = new Map<string, Step[]>();
  for (const file of [...snapshot.files].filter(file => sourceFile.test(file)).sort()) {
    const module = readModule(file, snapshot);
    if (!module) continue;
    modules.set(file, module);
    for (const dependency of module.dependencies) {
      const entries = dependents.get(dependency.target) ?? [];
      entries.push({ ...dependency, importer: file });
      dependents.set(dependency.target, entries);
    }
  }
  return { files: snapshot.files, modules, dependents };
}
