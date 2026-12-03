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
