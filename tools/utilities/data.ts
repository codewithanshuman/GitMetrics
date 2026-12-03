import { isInteger, isLosslessNumber, parse, stringify, toSafeNumberOrThrow } from "lossless-json";
import Papa from "papaparse";
import { parse as yamlParse, stringify as yamlStringify } from "yaml";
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
function convertNumbers(value: unknown): unknown {
  if (isLosslessNumber(value)) {
    const raw = value.toString();
    if (isInteger(raw) && !Number.isSafeInteger(Number(raw))) return BigInt(raw);
    return toSafeNumberOrThrow(raw);
  }
  if (Array.isArray(value)) return value.map(convertNumbers);
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, convertNumbers(item)]));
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
const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted);
  if (isObject(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(object(value)[key])]));
  return value;
};
function merge(base: unknown, patch: unknown): unknown {
  if (!isObject(patch)) return patch;
  const entries = new Map(Object.entries(isObject(base) ? base : {}));
  for (const [key, value] of Object.entries(object(patch))) {
    if (value === null) entries.delete(key);
    else entries.set(key, merge(entries.get(key), value));
  }
  return Object.fromEntries(entries);
}
function parseCsv(text: string, delimiter: string) {
  const result = Papa.parse<string[]>(text, { delimiter, skipEmptyLines: "greedy" });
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
  single("json-sort", "JSON key sorter", "Sort object keys recursively while preserving array order.", input('{"z":1,"a":{"y":2,"b":3}}'), value => pretty(sorted(json(value)))),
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
  single("json-to-typescript", "JSON to TypeScript", "Infer a TypeScript type from the values in a JSON example.", input('{"name":"Ada","scores":[92,87]}'), value => "export type Data = " + toTs(json(value)) + ";"),
  single("json-to-yaml", "JSON to YAML", "Convert a JSON document to readable YAML.", input('{"course":"CS","credits":3}'), value => yamlStringify(convertNumbers(json(value)))),
  single("yaml-to-json", "YAML to JSON", "Parse YAML with duplicate-key and alias-expansion checks.", textInput("course: CS\ncredits: 3", "YAML"), value => pretty(yamlParse(value, { maxAliasCount: 25, intAsBigInt: true }))),
  single("yaml-format", "YAML formatter", "Re-serialize YAML with consistent indentation and quoting.", textInput("course: CS\ncredits:   3", "YAML"), value => yamlStringify(yamlParse(value, { maxAliasCount: 25, intAsBigInt: true }))),
  single("toml-to-json", "TOML to JSON", "Read TOML tables and convert them to JSON.", textInput('[project]\nname = "demo"\nversion = "1.0.0"', "TOML"), value => pretty(tomlParse(value, { integersAsBigInt: true }))),
  single("json-to-toml", "JSON to TOML", "Convert a JSON object into TOML tables and keys.", input('{"project":{"name":"demo","version":"1.0.0"}}'), value => tomlStringify(object(convertNumbers(json(value))) as Parameters<typeof tomlStringify>[0])),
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
    })) }, { delimiter: delimiter(to), escapeFormulae: true });
  }),
  utility("table-delimiter", "Table delimiter converter", "Change delimiters without breaking quoted or multiline cells.", [textInput(csv, "Table"), sep("from", "Source delimiter"), pick("to", "Output delimiter", ["Tab", "Comma", "Semicolon"])], ({ input, from, to }) =>
    Papa.unparse(parseCsv(input, delimiter(from)), { delimiter: delimiter(to), escapeFormulae: true })),
  utility("csv-transpose", "Table transpose", "Flip rows and columns in a rectangular table.", [textInput(csv, "Table"), sep("from", "Delimiter")], ({ input, from }) => {
    const rows = parseCsv(input, delimiter(from));
    return Papa.unparse(rows[0].map((_, i) => rows.map(row => row[i])), { delimiter: delimiter(from), escapeFormulae: true });
  }),
  single("ndjson-to-json", "NDJSON to JSON array", "Parse a stream of one JSON value per nonblank line.", textInput('{"id":1}\n{"id":2}', "NDJSON"), value => pretty(lines(value).flatMap((line, i) => {
    if (!line.trim()) return [];
    try { return [json(line)]; } catch { return fail(`Invalid JSON on line ${i + 1}.`); }
  }))),
  single("json-to-ndjson", "JSON array to NDJSON", "Write each array element on its own line for logging and pipelines.", input('[{"id":1},{"id":2}]'), value => array(json(value)).map(row => writeJson(row)).join("\n")),
];
