import { describe, expect, it } from "vitest";
import { inputLimit, runUtility, utilities } from "../tools/utilities";

describe("toolbox catalog", () => {
  it("contains 100+ unique, deep-linkable utilities", () => {
    expect(utilities.length).toBeGreaterThan(100);
    expect(new Set(utilities.map(tool => tool.id)).size).toBe(utilities.length);
    expect(utilities.every(tool => /^[a-z0-9-]+$/.test(tool.id))).toBe(true);
  });

  it.each(utilities)("$title runs its example", async tool => {
    const values = Object.fromEntries(tool.fields.map(field => [field.key, field.sample]));
    const output = await runUtility(tool.id, values);
    expect(output).toEqual(expect.any(String));
    expect(output.length).toBeGreaterThan(0);
  });
});

describe("utility behavior", () => {
  it("supports JSON Pointer escapes and preserves prototype-sensitive data as data", async () => {
    const output = await runUtility("json-pointer", { input: '{"a/b":{"~key":"match"}}', pointer: "/a~1b/~0key" });
    expect(JSON.parse(output)).toBe("match");
    await expect(runUtility("json-pointer", { input: "{}", pointer: "/constructor" })).rejects.toThrow("No value");
    const merged = await runUtility("json-merge-patch", { input: '{"nested":{"keep":true,"remove":false}}', patch: '{"nested":{"remove":null},"__proto__":{"example":true}}' });
    expect(JSON.parse(merged).nested).toEqual({ keep: true });
    expect(Object.hasOwn(JSON.parse(merged), "__proto__")).toBe(true);
  });

  it("round-trips JSON numbers without rounding long integers or decimals", async () => {
    const input = '{"id":9223372036854775807,"ratio":0.123456789123456789}';
    expect(await runUtility("json-minify", { input })).toBe(input);
    expect(await runUtility("json-merge-patch", { input, patch: '{"id":9223372036854775808}' })).toContain("9223372036854775808");
    expect(await runUtility("yaml-to-json", { input: "id: 9223372036854775807" })).toContain("9223372036854775807");
  });

  it("handles quoted and multiline CSV and protects spreadsheet exports", async () => {
    const output = await runUtility("csv-to-json", { input: 'name,notes\n"Ada, L.","Line 1\nLine 2"', from: "Comma" });
    expect(JSON.parse(output)).toEqual([{ name: "Ada, L.", notes: "Line 1\nLine 2" }]);
    const escaped = await runUtility("json-to-csv", { input: '[{"cell":"=1+1"}]', to: "Comma" });
    expect(escaped).toContain("'=1+1");
    await expect(runUtility("csv-to-json", { input: "a,b\n1", from: "Comma" })).rejects.toThrow("same number");
  });

  it("round-trips Unicode through Base64URL and checks known SHA-256", async () => {
    const input = "π and 文 🙂";
    const encoded = await runUtility("base64-encode", { input, variant: "Base64URL" });
    expect(await runUtility("base64-decode", { input: encoded, variant: "Base64URL", output: "UTF-8 text" })).toBe(input);
    expect(await runUtility("hash-text", { input: "hello", algorithm: "SHA-256" })).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  });

  it("supports point-to-point subnets and IPv6 membership", async () => {
    expect(JSON.parse(await runUtility("subnet-calculator", { input: "192.0.2.1/31" }))).toMatchObject({
      network: "192.0.2.0", broadcast: null, firstUsable: "192.0.2.0", lastUsable: "192.0.2.1", usable: 2,
    });
    expect(JSON.parse(await runUtility("cidr-contains", { network: "2001:db8::/32", address: "2001:db9::1" })).isMember).toBe(false);
  });

  it("solves pivoted linear equations and checks academic calculations", async () => {
    expect(JSON.parse(await runUtility("linear-system", { input: "[[0,2],[1,3]]", b: "4,7" }))).toEqual([1, 2]);
    expect(JSON.parse(await runUtility("gpa", { courses: "4,3\n3,1", scale: "4" })).gpa).toBe(3.75);
    await expect(runUtility("date-offset", { start: "2026-02-30", days: "1" })).rejects.toThrow("does not exist");
  });

  it("rejects invalid inputs and oversized work", async () => {
    await expect(runUtility("json-format", { input: "{}", indent: "invalid" })).rejects.toThrow("valid value");
    await expect(runUtility("text-to-hex", { input: "a".repeat(inputLimit + 1) })).rejects.toThrow("too large");
    await expect(runUtility("nonexistent", {})).rejects.toThrow("Unknown utility");
  });
});

describe("format fidelity and workflow edge cases", () => {
  it("retains YAML comments, anchors, big integers, and multiple document boundaries", async () => {
    const input = "# defaults\nshared: &defaults\n  id: 9223372036854775807 # keep\nref: *defaults\n---\nnext: true\n";
    const output = await runUtility("yaml-format", { input, indent: "4 spaces" });
    expect(output).toContain("# defaults");
    expect(output).toContain("    id: 9223372036854775807 # keep");
    expect(output).toContain("ref: *defaults\n---\nnext: true");
    await expect(runUtility("yaml-to-json", { input: "&loop [*loop]" })).rejects.toThrow("Recursive");
    await expect(runUtility("yaml-to-json", { input: "!!set { a: null }" })).rejects.toThrow("YAML-specific");
    await expect(runUtility("yaml-to-json", { input: "1: value" })).rejects.toThrow("keys must be strings");
  });

  it("rejects JSON values that TOML would drop or round", async () => {
    await expect(runUtility("json-to-toml", { input: '{"present":null}' })).rejects.toThrow("cannot represent null");
    await expect(runUtility("json-to-toml", { input: '{"id":9223372036854775808}' })).rejects.toThrow("64-bit");
    const output = await runUtility("json-to-toml", { input: '{"id":9223372036854775807}' });
    expect(output).toBe("id = 9223372036854775807\n");
  });

  it("emits a structural patch with escaped paths, exact numbers, and correct removal order", async () => {
    const before = '{"k/~":[1,2,3],"same":1e2,"removed":true}';
    const after = '{"same":100,"k/~":[9223372036854775807],"new":true}';
    const patch = await runUtility("json-diff", { before, after });
    expect(JSON.parse(patch).map(({ op, path }: { op: string; path: string }) => [op, path])).toEqual([
      ["remove", "/removed"], ["replace", "/k~1~0/0"], ["remove", "/k~1~0/2"], ["remove", "/k~1~0/1"], ["add", "/new"],
    ]);
    expect(patch).toContain("9223372036854775807");
    expect(await runUtility("json-diff", { before: '{"a":1,"b":2}', after: '{"b":2,"a":1}' })).toBe("[]");
    expect(await runUtility("json-sort", { input: '{"2":2,"10":10,"a":{"2":2,"1":1}}' })).toMatch(/"10":[\s\S]*"2":[\s\S]*"1":[\s\S]*"2":/);
  });

  it("keeps significant CSV whitespace while escaping formula-like output", async () => {
    const output = await runUtility("csv-to-json", { input: 'label\n"  "\n"notes"', from: "Comma" });
    expect(JSON.parse(output)).toEqual([{ label: "  " }, { label: "notes" }]);
    const csv = await runUtility("json-to-csv", { input: '[{"formula":"  =1+1"}]', to: "Comma" });
    expect(csv).toContain("'  =1+1");
  });

  it("hashes real binary data and files of zero bytes", async () => {
    const binary = new Blob([new Uint8Array([0, 255, 32, 128])]);
    const result = JSON.parse(await runUtility("file-checksum", { algorithm: "SHA-256" }, { file: binary }));
    expect(result).toMatchObject({ bytes: 4, matches: null, digest: "12eda699b77e724e8aedcac0348e7918f394967aac761450bdfd99c881161d1a" });
    const emptyDigest = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    const empty = await runUtility("file-checksum", { algorithm: "SHA-256", expected: emptyDigest.toUpperCase() }, { file: new Blob() });
    expect(JSON.parse(empty)).toMatchObject({ bytes: 0, matches: true, digest: emptyDigest });
    await expect(runUtility("file-checksum", { algorithm: "SHA-256" })).rejects.toThrow("Choose");
  });

  it("decodes HTML5 references and rejects malformed Base64 and JWT structures", async () => {
    expect(await runUtility("html-unescape", { input: "&euro; &NotEqualTilde; &#128;" })).toBe("€ ≂̸ €");
    await expect(runUtility("base64-decode", { input: "Zh==", variant: "Base64", output: "Hex bytes" })).rejects.toThrow("padding bits");
    await expect(runUtility("jwt-inspect", { input: "W10.e30." })).rejects.toThrow("header");
    await expect(runUtility("jwt-inspect", { input: "eyJhbGciOiJub25lIn0.e30.eA" })).rejects.toThrow("signature segment");
  });

  it("creates literal cURL request bodies and preserves exact SQL numeric values", async () => {
    const curl = await runUtility("curl-builder", { url: "https://example.com/{a,b}", method: "POST", body: "@literal", headers: "Content-Type: text/plain" });
    expect(curl).toContain("--globoff");
    expect(curl).toContain("--data-raw '@literal'");
    const sql = await runUtility("sql-insert", { table: "items", input: '[{"id":9223372036854775807,"label":"Ada\u0027s"}]' });
    expect(sql).toContain("(9223372036854775807, E'Ada''s')");
    await expect(runUtility("sql-insert", { table: "items", input: "[1]" })).rejects.toThrow("objects");
  });

  it("extracts dotenv keys across multiline values without echoing data", async () => {
    const env = 'export FIRST="demo\nNOT_A_KEY=yes\ncontinued"\nSECOND=other\nFIRST=value';
    const output = await runUtility("env-inspect", { input: env });
    expect(JSON.parse(output)).toEqual({ names: ["FIRST", "SECOND"], duplicates: ["FIRST"] });
    await expect(runUtility("env-inspect", { input: 'KEY="unterminated' })).rejects.toThrow("Unclosed");
  });

  it("keeps statistics meaningful at large magnitudes", async () => {
    const x = "-1e100, 0, 1e100", y = "1e150, 0, -1e150";
    expect(await runUtility("pearson", { x, y })).toBe("-1");
    expect(JSON.parse(await runUtility("linear-regression", { x, y }))).toMatchObject({ slope: -1e50, rSquared: 1 });
    expect(await runUtility("percentile", { input: "-1e308, 1e308", percentile: "50" })).toBe("0");
  });

  it("handles repeated HTTP names and unknown MIME types without prototype lookups", async () => {
    expect(JSON.parse(await runUtility("query-to-json", { input: "id=1&id=2&constructor=value" }))).toEqual({ id: ["1", "2"], constructor: ["value"] });
    expect(await runUtility("mime-lookup", { input: "constructor" })).toBe("application/octet-stream");
  });
});
