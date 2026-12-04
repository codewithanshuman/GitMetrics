import { compareLosslessNumber, isInteger, isLosslessNumber, parse, stringify, toSafeNumberOrThrow } from "lossless-json";
import Papa from "papaparse";
import { parseAllDocuments, parseDocument, stringify as yamlStringify } from "yaml";
import { parse as tomlParse, stringify as tomlStringify } from "smol-toml";
import { area, fail, field, lines, pick, single, textInput, utility } from "./model";

const input = (example: string) => textInput(example, "JSON");
const json = (text: string): unknown => {
  try { return parse(text); } catch (error) { return fail("Invalid JSON. " + (error as Error).message); }
};
const writeJson = (value: unknown, indent?: number | string) =>
  stringify(value, (_key, item) => {
    if (typeof item === "number" && !Number.isFinite(item)) fail("JSON cannot represent non-finite numbers.");
    return item;
  }, indent) ?? fail("No JSON value was produced.");
const pretty = (value: unknown) => writeJson(value, 2);
const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value) && !isLosslessNumber(value);
function convertNumbers(value: unknown, target: "yaml" | "toml"): unknown {
  if (target === "toml" && value === null) fail("TOML cannot represent null. Remove the null values before converting.");
  if (isLosslessNumber(value)) {
    const raw = value.toString();
    if (isInteger(raw) && !Number.isSafeInteger(Number(raw))) {
      const exact = BigInt(raw);
      if (target === "toml" && BigInt.asIntN(64, exact) !== exact) fail("A TOML integer must fit in a signed 64-bit value.");
      return exact;
    }
    return toSafeNumberOrThrow(raw);
  }
  if (Array.isArray(value)) return value.map(item => convertNumbers(item, target));
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, convertNumbers(item, target)]));
  return value;
}
const object = (value: unknown): Record<string, unknown> => {
  if (!isObject(value)) fail("Expected a JSON object.");
  return value;
};
function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) fail("Expected a JSON array.");
  return value;
}
function writeSorted(value: unknown, depth = 0): string {
  if (depth > 100) fail("JSON nesting exceeds 100 levels.");
  const indent = "  ".repeat(depth);
  const childIndent = indent + "  ";
  const collection = Array.isArray(value) ? ["[", "]", value.map(item => writeSorted(item, depth + 1))] as const :
    isObject(value) ? ["{", "}", Object.keys(value).sort().map(key => JSON.stringify(key) + ": " + writeSorted(value[key], depth + 1))] as const : null;
  if (!collection) return writeJson(value);
  const [open, close, items] = collection;
  return items.length ? open + "\n" + childIndent + items.join(",\n" + childIndent) + "\n" + indent + close : open + close;
}
function merge(base: unknown, patch: unknown): unknown {
  if (!isObject(patch)) return patch;
  const entries = new Map(Object.entries(isObject(base) ? base : {}));
  for (const [key, value] of Object.entries(object(patch))) {
    if (value === null) entries.delete(key);
    else entries.set(key, merge(entries.get(key), value));
  }
  return Object.fromEntries(entries);
}
const yamlOptions = { intAsBigInt: true, strict: true } as const;

function yamlToJson(text: string) {
  const document = parseDocument(text, yamlOptions);
  const problem = document.errors[0] ?? document.warnings[0];
  if (problem) fail(problem.message);
  const ancestors = new Set<object>();
  function plain(value: unknown): unknown {
    if (!(value instanceof Map) && !Array.isArray(value)) {
      if (value !== null && typeof value === "object") fail("This YAML-specific value cannot be represented in JSON.");
      return value;
    }
    if (ancestors.has(value)) fail("Recursive YAML aliases cannot be represented in JSON.");
    if (ancestors.size >= 100) fail("YAML nesting exceeds 100 levels.");
    ancestors.add(value);
    const result = Array.isArray(value) ? value.map(plain) : Object.fromEntries([...value].map(([key, item]) => {
      if (typeof key !== "string") fail("JSON object keys must be strings. Quote non-text YAML keys before converting.");
      return [key, plain(item)];
    }));
    ancestors.delete(value);
    return result;
  }
  return pretty(plain(document.toJS({ mapAsMap: true, maxAliasCount: 25 })));
}

type JsonPatch = { op: "remove"; path: string } | { op: "add" | "replace"; path: string; value: unknown };

function diffJson(before: unknown, after: unknown) {
  const patch: JsonPatch[] = [];
  const encode = (key: string) => key.replaceAll("~", "~0").replaceAll("/", "~1");
  function visit(a: unknown, b: unknown, path: string, depth: number) {
    if (depth > 100) fail("JSON nesting exceeds 100 levels.");
    if (a === b || (isLosslessNumber(a) && isLosslessNumber(b) && compareLosslessNumber(a, b) === 0)) return;
    if (Array.isArray(a) && Array.isArray(b)) {
      for (let i = 0; i < Math.min(a.length, b.length); i++) visit(a[i], b[i], path + "/" + i, depth + 1);
      for (let i = a.length - 1; i >= b.length; i--) patch.push({ op: "remove", path: path + "/" + i });
      for (let i = a.length; i < b.length; i++) patch.push({ op: "add", path: path + "/" + i, value: b[i] });
    } else if (isObject(a) && isObject(b)) {
      for (const key of Object.keys(a)) {
        if (!Object.hasOwn(b, key)) patch.push({ op: "remove", path: path + "/" + encode(key) });
      }
      for (const [key, value] of Object.entries(b)) {
        const next = path + "/" + encode(key);
        if (Object.hasOwn(a, key)) visit(a[key], value, next, depth + 1);
        else patch.push({ op: "add", path: next, value });
      }
    } else {
      patch.push({ op: "replace", path, value: b });
    }
  }
  visit(before, after, "", 0);
  return pretty(patch);
}

function parseCsv(text: string, delimiter: string) {
  const result = Papa.parse<string[]>(text, { delimiter, skipEmptyLines: true });
  if (result.errors.length) fail(result.errors[0].message);
  if (result.data.length === 0) fail("The table is empty.");
  const width = result.data[0].length;
  if (result.data.some(row => row.length !== width)) fail("Every row must have the same number of columns.");
  return result.data;
}
const csv = "name,score\nAda,92\nLin,87";
const delimiter = (value: string) => value === "Tab" ? "\t" : value === "Semicolon" ? ";" : ",";
const sep = (key: string, label: string) => pick(key, label, ["Comma", "Tab", "Semicolon"]);
function toTs(value: unknown): string {
  if (value === null) return "null";
  if (isLosslessNumber(value)) return "number";
  if (Array.isArray(value)) return value.length ? `Array<${[...new Set(value.map(toTs))].join(" | ")}>` : "unknown[]";
  if (typeof value === "object") return "{ " + Object.entries(object(value)).map(([key, item]) => JSON.stringify(key) + ": " + toTs(item)).join("; ") + " }";
  return typeof value;
}

export const dataTools = [
  utility("json-format", "JSON formatter", "Indent and normalize JSON with configurable spacing.", [input('{"name":"Ada","scores":[92,87]}'), pick("indent", "Indentation", ["2 spaces", "4 spaces", "Tab"])],
    ({ input, indent }) => writeJson(json(input), indent === "Tab" ? "\t" : parseInt(indent))),
  single("json-minify", "JSON minifier", "Validate JSON and strip whitespace outside strings.", input('{ "active": true }'), value => writeJson(json(value))),
  single("json-validate", "JSON validator", "Check syntax and identify the type of the root value.", input('{"ready":true}'), value => {
    const parsed = json(value);
    return "Valid JSON\nRoot: " + (Array.isArray(parsed) ? "array" : parsed === null ? "null" : isLosslessNumber(parsed) ? "number" : typeof parsed);
  }),
  single("json-sort", "JSON key sorter", "Sort object keys recursively while preserving array order.", input('{"z":1,"a":{"y":2,"b":3}}'), value => writeSorted(json(value))),
  utility("json-pointer", "JSON Pointer lookup", "Read a nested value using an RFC 6901 JSON Pointer.", [input('{"users":[{"name":"Ada"}]}'), { ...field("pointer", "JSON Pointer (empty for root)", "/users/0/name"), optional: true }],
    ({ input, pointer }) => {
      let value = json(input);
      if (pointer && !pointer.startsWith("/")) fail("A nonempty pointer must start with /.");
      for (const token of pointer ? pointer.slice(1).split("/") : []) {
        if (/~(?![01])/.test(token)) fail("Use ~0 for ~ and ~1 for /.");
        const key = token.replace(/~1/g, "/").replace(/~0/g, "~");
        if ((!isObject(value) && !Array.isArray(value)) || (Array.isArray(value) && !/^(?:0|[1-9]\d*)$/.test(key)) || !Object.hasOwn(value, key)) fail(`No value at segment "${key}".`);
        value = (value as Record<string, unknown>)[key];
      }
      return pretty(value);
    }),
  utility("json-merge-patch", "JSON Merge Patch", "Apply RFC 7396 rules, including deletion with null.", [input('{"name":"Ada","active":true}'), area("patch", "Merge patch", '{"active":null,"score":92}')],
    ({ input, patch }) => pretty(merge(json(input), json(patch)))),
  utility("json-diff", "JSON structural diff", "Generate an RFC 6902 JSON Patch from two JSON documents, independent of object key order.", [
    area("before", "Before (JSON)", '{"roles":["reader"],"enabled":true}'),
    area("after", "After (JSON)", '{"roles":["reader","editor"],"enabled":false}'),
  ], ({ before, after }) => diffJson(json(before), json(after))),
  single("json-to-typescript", "JSON to TypeScript", "Infer a TypeScript type from the values in a JSON example.", input('{"name":"Ada","scores":[92,87]}'), value => "export type Data = " + toTs(json(value)) + ";"),
  single("json-to-yaml", "JSON to YAML", "Convert a JSON document to readable YAML.", input('{"course":"CS","credits":3}'), value => yamlStringify(convertNumbers(json(value), "yaml"))),
  single("yaml-to-json", "YAML to JSON", "Parse YAML with duplicate-key and alias-expansion checks.", textInput("course: CS\ncredits: 3", "YAML"), yamlToJson),
  utility("yaml-format", "YAML formatter", "Format a YAML stream with configurable indentation while keeping comments and anchors.", [
    textInput("# Course settings\ncourse: CS\ncredits:   3", "YAML"), pick("indent", "Indentation", ["2 spaces", "4 spaces"]),
  ], ({ input, indent }) => {
    const documents = parseAllDocuments(input, yamlOptions);
    for (const doc of documents) if (doc.errors[0]) fail(doc.errors[0].message);
    return documents.map(doc => doc.toString({ indent: parseInt(indent, 10) })).join("");
  }),
  single("toml-to-json", "TOML to JSON", "Read TOML tables and convert them to JSON.", textInput('[project]\nname = "demo"\nversion = "1.0.0"', "TOML"), value => pretty(tomlParse(value, { integersAsBigInt: true }))),
  single("json-to-toml", "JSON to TOML", "Convert a JSON object into TOML tables and keys.", input('{"project":{"name":"demo","version":"1.0.0"}}'), value => tomlStringify(object(convertNumbers(json(value), "toml")) as Parameters<typeof tomlStringify>[0])),
  utility("csv-to-json", "CSV to JSON", "Read delimited records with quoted cells and preserve cell values as strings.", [textInput(csv, "Table"), sep("from", "Delimiter")], ({ input, from }) => {
    const [headers, ...rows] = parseCsv(input, delimiter(from));
    if (headers.some(header => !header.trim()) || new Set(headers).size !== headers.length) fail("Column names must be nonempty and unique.");
    return pretty(rows.map(row => Object.fromEntries(headers.map((key, i) => [key, row[i]]))));
  }),
  utility("json-to-csv", "JSON to CSV", "Write records as a table, using all keys as columns.", [input('[{"name":"Ada","score":92},{"name":"Lin","score":87}]'), sep("to", "Delimiter")], ({ input, to }) => {
    const rows = array(json(input)).map(object);
    const fields = [...new Set(rows.flatMap(row => Object.keys(row)))];
    return Papa.unparse({ fields, data: rows.map(row => fields.map(key => {
      const value = Object.hasOwn(row, key) ? row[key] : null;
      return value && typeof value === "object" ? writeJson(value) : value;
    })) }, { delimiter: delimiter(to), escapeFormulae: /^[\t\r\n]|^\s*[=+@-]/u });
  }),
  utility("table-delimiter", "Table delimiter converter", "Change delimiters without breaking quoted or multiline cells.", [textInput(csv, "Table"), sep("from", "Source delimiter"), pick("to", "Output delimiter", ["Tab", "Comma", "Semicolon"])], ({ input, from, to }) =>
    Papa.unparse(parseCsv(input, delimiter(from)), { delimiter: delimiter(to), escapeFormulae: /^[\t\r\n]|^\s*[=+@-]/u })),
  utility("csv-transpose", "Table transpose", "Flip rows and columns in a rectangular table.", [textInput(csv, "Table"), sep("from", "Delimiter")], ({ input, from }) => {
    const rows = parseCsv(input, delimiter(from));
    return Papa.unparse(rows[0].map((_, i) => rows.map(row => row[i])), { delimiter: delimiter(from), escapeFormulae: /^[\t\r\n]|^\s*[=+@-]/u });
  }),
  single("ndjson-to-json", "NDJSON to JSON array", "Parse a stream of one JSON value per nonblank line.", textInput('{"id":1}\n{"id":2}', "NDJSON"), value => pretty(lines(value).flatMap((line, i) => {
    if (!line.trim()) return [];
    try { return [json(line)]; } catch { return fail(`Invalid JSON on line ${i + 1}.`); }
  }))),
  single("json-to-ndjson", "JSON array to NDJSON", "Write each array element on its own line for logging and pipelines.", input('[{"id":1},{"id":2}]'), value => array(json(value)).map(row => writeJson(row)).join("\n")),
];
