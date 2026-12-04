import { decodeHTML } from "entities";
import { area, binaryFile, fail, field, pick, pretty, single, textInput, utility } from "./model";

const encode = (value: string) => new TextEncoder().encode(value);
const decode = (value: Uint8Array) => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(value);
const hex = (value: Uint8Array) => Array.from(value, byte => byte.toString(16).padStart(2, "0")).join("");
function fromHex(value: string) {
  const clean = value.replace(/[\s:]/g, "").replace(/^0x/i, "");
  if (!/^(?:[\da-f]{2})+$/i.test(clean)) fail("Enter complete hexadecimal byte pairs.");
  return Uint8Array.from(clean.match(/../g)!, pair => parseInt(pair, 16));
}
function base64(bytes: Uint8Array) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
function unbase64(text: string, url = false) {
  const clean = text.replace(/\s/g, "");
  if (!(url ? /^[a-z\d_-]*={0,2}$/i : /^[a-z\d+/]*={0,2}$/i).test(clean) ||
    clean.replace(/=+$/, "").length % 4 === 1 || (clean.includes("=") && clean.length % 4 !== 0)) fail("Invalid Base64 input.");
  const binary = atob(clean.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  const encoded = base64(bytes).replace(/=+$/, "");
  const canonical = url ? encoded.replace(/\+/g, "-").replace(/\//g, "_") : encoded;
  if (canonical !== clean.replace(/=+$/, "")) fail("Base64 contains nonzero trailing padding bits.");
  return bytes;
}
const digest = async (value: string, algorithm: string) => hex(new Uint8Array(await crypto.subtle.digest(algorithm, encode(value))));
const digestField = pick("algorithm", "Hash algorithm", ["SHA-256", "SHA-384", "SHA-512", "SHA-1"]);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);


export const encodingTools = [
  utility("base64-encode", "Base64 encoder", "Encode Unicode text as UTF-8 Base64 or unpadded Base64URL.", [{ ...textInput("Hello, 世界"), optional: true }, pick("variant", "Alphabet", ["Base64", "Base64URL"])],
    ({ input, variant }) => {
      const encoded = base64(encode(input));
      return variant === "Base64" ? encoded : encoded.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }),
  utility("base64-decode", "Base64 decoder", "Decode Base64 or Base64URL to UTF-8 text or raw hexadecimal bytes.", [{ ...textInput("SGVsbG8sIOS4lueVjA==", "Base64"), optional: true }, pick("variant", "Alphabet", ["Base64", "Base64URL"]), pick("output", "Output", ["UTF-8 text", "Hex bytes"])],
    ({ input, variant, output }) => {
      const bytes = unbase64(input, variant === "Base64URL");
      return output === "UTF-8 text" ? decode(bytes) : hex(bytes);
    }),
  single("url-encode", "URL component encoder", "Percent-encode a string for a single URL segment or parameter.", textInput("name=Ada & Lin"), encodeURIComponent),
  single("url-decode", "URL component decoder", "Decode percent-escaped UTF-8 in a URL segment or parameter.", textInput("name%3DAda%20%26%20Lin", "Encoded component"), decodeURIComponent),
  single("html-escape", "HTML escaper", "Escape HTML metacharacters for text and quoted attributes.", textInput('<p>Tom & "Ada"</p>'), escapeHtml),
  single("html-unescape", "HTML entity decoder", "Decode HTML5 named and numeric character references.", textInput("&lt;p&gt;Ada &#38; Lin&lt;/p&gt;", "HTML entities"), value => decodeHTML(value)),
  single("text-to-hex", "Text to UTF-8 hex", "Inspect the hexadecimal bytes of a Unicode string.", textInput("Hello, π"), value => hex(encode(value)).match(/../g)?.join(" ") ?? ""),
  single("hex-to-text", "Hex to UTF-8 text", "Decode hexadecimal byte pairs and report invalid UTF-8.", textInput("48 65 6c 6c 6f", "Hexadecimal bytes"), value => decode(fromHex(value))),
  single("text-to-binary", "Text to binary", "Show each UTF-8 byte as an eight-bit binary group.", textInput("Hello"), value =>
    Array.from(encode(value), byte => byte.toString(2).padStart(8, "0")).join(" ")),
  single("binary-to-text", "Binary to text", "Decode groups of eight bits as UTF-8 text.", textInput("01001000 01101001", "Binary bytes"), value => {
    const clean = value.replace(/\s/g, "");
    if (!/^(?:[01]{8})+$/.test(clean)) fail("Enter complete groups of eight bits.");
    return decode(Uint8Array.from(clean.match(/.{8}/g)!, byte => parseInt(byte, 2)));
  }),
  single("unicode-code-points", "Unicode code point inspector", "List each Unicode scalar with its position and UTF-8 bytes.", textInput("Aπ🙂"), value =>
    Array.from(value, (character, i) => `${i}\tU+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}\t${hex(encode(character))}\t${JSON.stringify(character)}`).join("\n")),
  single("json-string-escape", "JSON string escaper", "Turn arbitrary text into a quoted JSON string literal.", textInput('Line 1\n"Line 2"'), value => JSON.stringify(value)),
  single("json-string-unescape", "JSON string decoder", "Decode escape sequences in a quoted JSON string.", textInput('"Hello\\nworld"', "JSON string literal"), value => {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "string" ? parsed : fail("Expected a quoted JSON string.");
  }),
  utility("hash-text", "Text hash", "Compute SHA digests locally using Web Crypto.", [{ ...textInput("hello"), optional: true }, digestField], ({ input, algorithm }) => digest(input, algorithm)),
  utility("hash-compare", "Hash comparison", "Hash text and compare against an expected hexadecimal digest.", [{ ...textInput("hello"), optional: true }, digestField, field("expected", "Expected hex digest", "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824")],
    async ({ input, algorithm, expected }) => {
      const actual = await digest(input, algorithm);
      if (!/^[a-f\d]+$/i.test(expected.trim()) || expected.trim().length !== actual.length) fail(`Expected a ${actual.length}-character hex digest.`);
      return pretty({ matches: actual === expected.trim().toLowerCase(), algorithm, actual });
    }),
  utility("file-checksum", "File checksum", "Hash any file locally and optionally compare it with a published hexadecimal checksum.", [
    binaryFile("file", "Input file", "hello"), digestField,
    { ...field("expected", "Expected hex digest (optional)", "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"), optional: true },
  ], async ({ algorithm, expected }, { file }) => {
    const actual = hex(new Uint8Array(await crypto.subtle.digest(algorithm, await file.arrayBuffer())));
    const reference = expected.trim().toLowerCase();
    if (reference && (!/^[a-f\d]+$/.test(reference) || reference.length !== actual.length)) fail(`Expected a ${actual.length}-character hex digest.`);
    return pretty({ algorithm, bytes: file.size, digest: actual, matches: reference ? actual === reference : null });
  }),
  utility("hmac", "HMAC generator", "Sign a text message locally with HMAC and a UTF-8 key.", [{ ...textInput("message", "Message"), optional: true }, field("key", "Signing key", "example-key"), digestField],
    async ({ input, key, algorithm }) => {
      const signingKey = await crypto.subtle.importKey("raw", encode(key), { name: "HMAC", hash: algorithm }, false, ["sign"]);
      return hex(new Uint8Array(await crypto.subtle.sign("HMAC", signingKey, encode(input))));
    }),
  single("jwt-inspect", "JWT inspector", "Decode JWT claims and show time fields. Signature verification is not performed.", area("input", "JWT", "eyJhbGciOiJub25lIn0.eyJzdWIiOiJzdHVkZW50IiwiaWF0IjoxNzM1Njg5NjAwfQ."), value => {
    const parts = value.trim().split(".");
    if (parts.length !== 3 || !parts[0] || !parts[1] || parts.some(part => !/^[a-z\d_-]*$/i.test(part))) fail("Expected a three-part compact JWT.");
    const header = JSON.parse(decode(unbase64(parts[0], true)));
    if (!header || typeof header !== "object" || Array.isArray(header) || typeof header.alg !== "string" || !header.alg) {
      fail("Expected a JWT header with an algorithm.");
    }
    if (Boolean(parts[2]) === (header.alg === "none")) fail("The signature segment is inconsistent with the declared algorithm.");
    if (parts[2]) unbase64(parts[2], true);
    const claims = JSON.parse(decode(unbase64(parts[1], true)));
    if (!claims || typeof claims !== "object" || Array.isArray(claims)) fail("Expected a JWT claims object.");
    const dates = Object.fromEntries(["iat", "nbf", "exp"].flatMap(key => {
      const date = new Date(claims[key] * 1000);
      return typeof claims[key] === "number" && Number.isFinite(date.getTime()) ? [[key, date.toISOString()]] : [];
    }));
    return pretty({ header, claims, dates, signaturePresent: Boolean(parts[2]), signatureVerified: false });
  }),
];
