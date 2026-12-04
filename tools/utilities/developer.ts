import { isLosslessNumber, parse } from "lossless-json";
import { area, fail, field, integer, lines, pick, pretty, single, textInput, utility } from "./model";

const shellQuote = (text: string) => {
  if (text.includes("\0")) fail("Shell arguments cannot contain NUL bytes.");
  return "'" + text.replace(/'/g, "'\"'\"'") + "'";
}
function randomInt(max: number) {
  const word = new Uint32Array(1);
  const range = 2 ** 32;
  const limit = range - range % max;
  do { crypto.getRandomValues(word); } while (word[0] >= limit);
  return word[0] % max;
}
function shuffle<T>(input: T[]) {
  for (let i = input.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [input[i], input[j]] = [input[j], input[i]];
  }
  return input;
}
const sampledLines = area("input", "One item per line", "Ada\nLin\nGrace\nEdsger\nJames");
function items(input: string) {
  const list = lines(input).map(x => x.trim()).filter(Boolean);
  if (!list.length) fail("Enter at least one item.");
  return list;
}
function gitignore(input: string) {
  const map: Record<string, string> = {
    "Node.js": "node_modules/\n.npm/\ncoverage/\n.next/\n",
    Python: "__pycache__/\n*.py[cod]\n.venv/\n.pytest_cache/\n",
    Java: "*.class\n.gradle/\ntarget/\n",
    Rust: "target/\n",
  };
  return map[input] + "dist/\nbuild/\n.env\n.env.*\n!.env.example\n.DS_Store\n";
}
const bodyInput = { ...area("body", "Request body (optional)", '{"message":"hello"}'), optional: true };

export const developerTools = [
  utility("uuid", "UUID v4 generator", "Generate a batch of cryptographically random UUIDs.", [field("count", "How many", "5")],
    ({ count }) => Array.from({ length: integer(count, 1, 500) }, () => crypto.randomUUID()).join("\n")),
  single("uuid-inspect", "UUID inspector", "Validate UUID text and identify its version and variant bits.", field("input", "UUID", "550e8400-e29b-41d4-a716-446655440000"), value => {
    const uuid = value.trim().toLowerCase();
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(uuid)) fail("Enter a canonical UUID.");
    const variant = parseInt(uuid[19], 16);
    return pretty({ uuid, special: /^0+$/.test(uuid.replace(/-/g, "")) ? "Nil" : /^f+$/.test(uuid.replace(/-/g, "")) ? "Max" : null,
      versionBits: parseInt(uuid[14], 16), variant: variant < 8 ? "NCS" : variant < 12 ? "RFC 9562" : variant < 14 ? "Microsoft" : "Reserved" });
  }),
  utility("secure-password", "Password generator", "Generate a random password using the selected character set.", [field("length", "Length", "24"), pick("mode", "Character set", ["Letters, digits and symbols", "Letters and digits", "Digits only"])], ({ length, mode }) => {
    const upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", lower = upper.toLowerCase(), digits = "0123456789";
    const alphabet = mode === "Digits only" ? digits : upper + lower + digits + (mode.includes("symbols") ? "!@#$%^&*_-+=?" : "");
    return Array.from({ length: integer(length, 8, 256) }, () => alphabet[randomInt(alphabet.length)]).join("");
  }),
  single("random-hex", "Random hex bytes", "Generate cryptographically random test data or token material.", field("input", "Bytes to generate", "32"), value =>
    Array.from(crypto.getRandomValues(new Uint8Array(integer(value, 1, 4096))), n => n.toString(16).padStart(2, "0")).join("")),
  utility("random-integers", "Random integer generator", "Sample unbiased integers from an inclusive range.", [field("min", "Minimum", "1"), field("max", "Maximum", "100"), field("count", "Count", "10")], ({ min, max, count }) => {
    const a = integer(min, -1e9, 1e9), b = integer(max, a, 1e9);
    return Array.from({ length: integer(count, 1, 1000) }, () => a + randomInt(b - a + 1)).join("\n");
  }),
  single("list-shuffle", "List shuffler", "Randomize list order with an unbiased shuffle.", sampledLines, value => shuffle(items(value)).join("\n")),
  utility("list-sample", "Random list sample", "Pick a fixed number of entries without replacement.", [sampledLines, field("count", "How many to pick", "2")], ({ input, count }) => {
    const list = items(input);
    return shuffle(list).slice(0, integer(count, 1, list.length)).join("\n");
  }),
  utility("random-teams", "Balanced team generator", "Shuffle names and distribute them evenly into teams.", [sampledLines, field("count", "Number of teams", "2")], ({ input, count }) => {
    const list = shuffle(items(input));
    const teams = Array.from({ length: integer(count, 1, Math.min(100, list.length)) }, () => [] as string[]);
    list.forEach((item, i) => teams[i % teams.length].push(item));
    return teams.map((team, i) => `Team ${i + 1}\n${team.join("\n")}`).join("\n\n");
  }),
  utility("sequence-generator", "Number sequence generator", "Create an arithmetic sequence with positive, negative, or fractional steps.", [field("start", "Start", "10"), field("step", "Step", "2"), field("count", "Terms", "12")], ({ start, step, count }) => {
    const valid = (s: string) => {
      if (!s.trim() || !Number.isFinite(Number(s))) fail("Start and step must be finite.");
      return Number(s);
    };
    const a = valid(start), d = valid(step);
    return Array.from({ length: integer(count, 1, 5000) }, (_, i) => {
      const v = a + d * i;
      return Number.isFinite(v) ? Number(v.toPrecision(14)) : fail("Sequence exceeds supported numeric range.");
    }).join("\n");
  }),
  utility("gitignore-generator", "Gitignore starter", "Build an editable starter ignore file for a common development stack.", [pick("stack", "Stack", ["Node.js", "Python", "Java", "Rust"])],
    ({ stack }) => gitignore(stack)),
  utility("git-commit", "Conventional commit builder", "Draft a conventional commit subject and an optional breaking-change footer.", [pick("type", "Commit type", ["feat", "fix", "docs", "refactor", "test", "build", "ci", "chore", "perf", "style"]), { ...field("scope", "Scope (optional)", "parser"), optional: true }, field("subject", "Summary", "support quoted fields"), { ...area("breaking", "Breaking change note (optional)", ""), optional: true }], ({ type, scope, subject, breaking }) => {
    if (scope && !/^[\w./-]+$/.test(scope)) fail("Use letters, numbers, dashes, dots, or slashes in the scope.");
    if (!subject.trim() || /[\r\n]/.test(subject)) fail("Use a one-line summary.");
    return `${type}${scope ? "(" + scope + ")" : ""}${breaking ? "!" : ""}: ${subject.trim()}${breaking ? "\n\nBREAKING CHANGE: " + breaking.trim() : ""}`;
  }),
  single("shell-quote", "POSIX shell argument escaper", "Quote a literal string as one POSIX shell argument.", textInput("Ada's notebook & notes.md"), shellQuote),
  utility("curl-builder", "cURL request builder", "Compose a copyable HTTP request command from a URL, method, headers, and body.", [field("url", "URL", "https://example.com/api"), pick("method", "Method", ["POST", "GET", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]), { ...area("headers", "Headers (one per line, optional)", "Content-Type: application/json"), optional: true }, bodyInput], ({ url, method, headers, body }) => {
    const endpoint = new URL(url);
    if (!["http:", "https:"].includes(endpoint.protocol)) fail("Enter an HTTP or HTTPS URL.");
    const pairs = lines(headers).filter(line => line.trim());
    if (pairs.some(line => !/^[\w-]+:/.test(line))) fail("Expected one Header-Name: value pair per line.");
    if (body && (method === "GET" || method === "HEAD")) fail("Choose a body-capable method or clear the body.");
    return ["curl", "--globoff", "--request " + method, ...pairs.map(line => "--header " + shellQuote(line)), ...(body ? ["--data-raw " + shellQuote(body)] : []), "--url " + shellQuote(endpoint.href)].join(" ");
  }),
  utility("sql-insert", "JSON to SQL INSERT", "Generate a PostgreSQL INSERT statement from a uniform array of JSON records.", [field("table", "Table name", "students"), area("input", "JSON records", '[{"name":"Ada","score":95},{"name":"Lin","score":89}]')], ({ table, input }) => {
    const name = table.trim();
    if (!/^[a-z_][a-z\d_]{0,62}$/i.test(name)) fail("Use a simple PostgreSQL table identifier.");
    const data: unknown = parse(input);
    if (!Array.isArray(data) || !data.length || data.some(row => !row || typeof row !== "object" || Array.isArray(row) || isLosslessNumber(row))) fail("Provide an array of nonempty JSON objects.");
    const keys = Object.keys(data[0]);
    if (!keys.length || data.some(row => Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key)))) fail("All records need the same columns.");
    const identifier = (col: string) => {
      if (!col || col.includes("\0") || new TextEncoder().encode(col).byteLength > 63) fail("Column names must contain 1–63 UTF-8 bytes and no NULs.");
      return '"' + col.replace(/"/g, '""') + '"';
    };
    const value = (item: unknown) => {
      if (item === null) return "NULL";
      if (typeof item === "boolean") return item ? "TRUE" : "FALSE";
      if (isLosslessNumber(item)) return item.toString();
      if (typeof item === "string" && !item.includes("\0")) return "E'" + item.replace(/\\/g, "\\\\").replace(/'/g, "''") + "'";
      return fail("SQL cells must be scalar JSON values without NUL bytes.");
    };
    return `INSERT INTO ${identifier(name)} (${keys.map(identifier).join(", ")}) VALUES\n${data.map(row => "  (" + keys.map(key => value(row[key])).join(", ") + ")").join(",\n")};`;
  }),
  single("env-inspect", "Environment variable name extractor", "List keys and duplicates from a dotenv file, including multiline quoted assignments, while omitting values.", textInput("APP_ENV=development\nPORT=3000\n# local settings\nPORT=4173", ".env contents"), value => {
    const names = new Set<string>(), duplicates = new Set<string>();
    const rows = lines(value.replace(/^\uFEFF/, ""));
    for (let i = 0; i < rows.length; i++) {
      const line = rows[i];
      if (!line.trim() || /^\s*#/.test(line)) continue;
      const match = /^\s*(?:export\s+)?([a-zA-Z_][\w]*)\s*=\s*(.*)$/.exec(line);
      if (!match) fail(`Invalid assignment on line ${i + 1}.`);
      const [, name, content] = match;
      const quote = content[0];
      if (quote === '"' || quote === "'" || quote === String.fromCharCode(96)) {
        const first = i;
        let remainder = content.slice(1);
        while (true) {
          let end = 0;
          for (; end < remainder.length; end++) {
            if (remainder[end] === "\\") { end++; continue; }
            if (remainder[end] === quote) break;
          }
          if (end < remainder.length) {
            if (!/^\s*(?:#.*)?$/.test(remainder.slice(end + 1))) fail(`Unexpected text after a quoted value on line ${i + 1}.`);
            break;
          }
          if (++i >= rows.length) fail(`Unclosed quoted value on line ${first + 1}.`);
          remainder = rows[i];
        }
      }
      if (names.has(name)) duplicates.add(name);
      names.add(name);
    }
    return pretty({ names: [...names], duplicates: [...duplicates] });
  }),
  utility("bitwise", "Fixed-width bitwise calculator", "Apply AND, OR, XOR, or NOT with exact unsigned 8-, 16-, 32-, or 64-bit results.", [field("a", "Operand A (decimal, 0x, 0b)", "0xff"), { ...field("b", "Operand B (ignored for NOT)", "0x3c"), optional: true }, pick("width", "Width in bits", ["8", "16", "32", "64"]), pick("op", "Operation", ["AND", "OR", "XOR", "NOT"])], ({ a, b, width, op }) => {
    const size = Number(width);
    const parse = (value: string) => {
      if (!/^(?:-?\d{1,100}|0x[\da-f]{1,100}|0b[01]{1,100})$/i.test(value.trim())) fail("Enter valid integer operands.");
      return BigInt.asUintN(size, BigInt(value.trim()));
    };
    const x = parse(a), y = op === "NOT" ? 0n : parse(b);
    const raw = (op === "AND" ? x & y : op === "OR" ? x | y : op === "XOR" ? x ^ y : ~x);
    const result = BigInt.asUintN(size, raw);
    return pretty({ unsignedDecimal: String(result), signedDecimal: String(BigInt.asIntN(size, result)), hexadecimal: "0x" + result.toString(16).padStart(size / 4, "0"), binary: result.toString(2).padStart(size, "0") });
  }),
];
