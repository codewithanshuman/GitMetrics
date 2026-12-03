import { parseArgs } from "node:util";
import { reviewChanges } from "./change-review";

const usage = `Usage: npm run tools -- review [--base <ref>] [--head <ref>] [--cwd <path>] [--json]

Review TypeScript and JavaScript changes. The default compares HEAD with the working tree.
Supply --head to compare two commits. Reports recommend tests without running them.`;

function showChange(before = "", after = "") {
  if (before === after) return;
  const previous = before ? before.split("\n") : [];
  const current = after ? after.split("\n") : [];
  let start = 0;
  while (start < previous.length && start < current.length && previous[start] === current[start]) start++;
  let end = 0;
  while (end < previous.length - start && end < current.length - start &&
    previous[previous.length - end - 1] === current[current.length - end - 1]) end++;
  for (const [marker, lines] of [["-", previous], ["+", current]] as const) {
    const changed = lines.slice(start, lines.length - end);
    for (const line of changed.slice(0, 3)) console.log(`    ${marker} ${JSON.stringify(line.trim().slice(0, 140))}`);
    if (changed.length > 3) console.log(`      … ${changed.length - 3} more lines`);
  }
}

function main() {
  const [tool, ...args] = process.argv.slice(2);
  if (!tool || tool === "--help" || tool === "-h") {
    console.log(usage);
    return;
  }
  if (tool !== "review") throw new Error("Unknown tool " + JSON.stringify(tool));
  const { values } = parseArgs({
    args,
    options: {
      base: { type: "string", default: "HEAD" },
      head: { type: "string" },
      cwd: { type: "string", default: process.cwd() },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }

  const report = reviewChanges({ cwd: values.cwd, base: values.base, head: values.head });
  if (values.json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`Change review · ${report.comparison.base.slice(0, 12)} → ${report.comparison.head}`);
  if (!report.changes.length) console.log("No changed files.");
  for (const change of report.changes) {
    console.log(`${change.status} ${JSON.stringify(change.file)} (${change.classification})`);
    for (const symbol of change.symbols) {
      console.log(`  ${symbol.change} ${symbol.api ? "exported " : ""}${symbol.name}${symbol.signatureChanged ? " (signature changed)" : ""}`);
      showChange(symbol.before, symbol.after);
    }
  }
  console.log("\nPotential regressions");
  if (!report.regressions.length) console.log("  No API regressions flagged.");
  for (const risk of report.regressions) console.log(`  ${risk.file} · ${risk.symbol}: ${risk.reason}`);
  console.log("\nDependency impact");
  if (!report.impact.length) console.log("  No dependent files traced.");
  for (const { trace, snapshot } of report.impact) {
    console.log(`  ${trace[0].target} (${snapshot})`);
    for (const { importer, specifier, consumers } of trace) {
      console.log(`    → ${importer} via ${specifier}${consumers.length ? ` [${consumers.join(", ")}]` : ""}`);
    }
  }
  console.log(`\nTesting · ${report.testing.strategy}`);
  for (const file of report.testing.files) console.log(`  ${file}`);
  for (const file of report.testing.untraced) console.log(`  No test traced from ${file}`);
  for (const file of report.testing.unsupported) console.log(`  Structural analysis unavailable for ${file}`);
  for (const file of report.testing.removedTests) console.log(`  Removed test ${file}`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
