import ipaddr from "ipaddr.js";
import { area, fail, field, integer, number, pick, pretty, rounded, single, textInput, utility } from "./model";

function httpUrl(input: string) {
  let url: URL;
  try { url = new URL(input.trim()); } catch { return fail("Enter a full HTTP or HTTPS URL."); }
  if (!["http:", "https:"].includes(url.protocol)) fail("Enter a full HTTP or HTTPS URL.");
  return url;
}

const url = field("input", "URL", "https://example.com/course?week=3&tag=cs&tag=lab#reading");
const parseIp = (value: string) => {
  const clean = value.trim();
  if (!clean.includes(":") && !ipaddr.IPv4.isValidFourPartDecimal(clean)) fail("Enter a dotted-decimal IPv4 or IPv6 address.");
  return ipaddr.parse(clean);
};
const statusCodes: Record<number, string> = {
  100: "Continue", 101: "Switching Protocols", 103: "Early Hints",
  200: "OK", 201: "Created", 202: "Accepted", 204: "No Content", 206: "Partial Content",
  300: "Multiple Choices", 301: "Moved Permanently", 302: "Found", 303: "See Other", 304: "Not Modified", 307: "Temporary Redirect", 308: "Permanent Redirect",
  400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 406: "Not Acceptable",
  408: "Request Timeout", 409: "Conflict", 410: "Gone", 412: "Precondition Failed", 413: "Content Too Large", 415: "Unsupported Media Type",
  418: "I'm a Teapot", 422: "Unprocessable Content", 425: "Too Early", 426: "Upgrade Required", 429: "Too Many Requests", 431: "Request Header Fields Too Large", 451: "Unavailable For Legal Reasons",
  500: "Internal Server Error", 501: "Not Implemented", 502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout",
};
const groups = ["", "Informational", "Success", "Redirection", "Client error", "Server error"];
const typeMap: Record<string, string> = {
  json: "application/json", ndjson: "application/x-ndjson", html: "text/html", css: "text/css", js: "text/javascript",
  mjs: "text/javascript", csv: "text/csv", tsv: "text/tab-separated-values", txt: "text/plain", md: "text/markdown", xml: "application/xml",
  yaml: "application/yaml", yml: "application/yaml", toml: "application/toml", pdf: "application/pdf", zip: "application/zip", gz: "application/gzip",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", svg: "image/svg+xml", gif: "image/gif", webp: "image/webp", avif: "image/avif",
  woff2: "font/woff2", mp3: "audio/mpeg", mp4: "video/mp4", wasm: "application/wasm",
};
function color(value: string) {
  const match = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim());
  if (!match) fail("Enter a 3- or 6-digit hex color, such as #243046.");
  const hex = match[1].length === 3 ? match[1].replace(/./g, digit => digit + digit) : match[1];
  return hex.match(/../g)!.map(pair => parseInt(pair, 16));
}
function luminance(value: string) {
  const [r, g, b] = color(value).map(value => {
    const channel = value / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b;
}
const hexRgb = (values: number[]) => "#" + values.map(value => value.toString(16).padStart(2, "0")).join("");

export const webTools = [
  single("url-inspect", "URL inspector", "Break a URL into its components, including repeated query parameters.", url, value => {
    const url = httpUrl(value);
    return pretty({ origin: url.origin, protocol: url.protocol, hostname: url.hostname, port: url.port, pathname: url.pathname, parameters: [...url.searchParams], fragment: url.hash });
  }),
  utility("url-builder", "URL query builder", "Add query parameters from a JSON object, including repeated values.", [url, area("params", "Parameters (JSON object)", '{"source":"newsletter","tag":["cs","tools"]}')], ({ input, params }) => {
    const target = httpUrl(input);
    const entries: unknown = JSON.parse(params);
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) fail("Use a JSON object for parameters.");
    for (const [key, value] of Object.entries(entries)) {
      target.searchParams.delete(key);
      for (const item of Array.isArray(value) ? value : [value]) {
        if (!["number", "string", "boolean"].includes(typeof item)) fail("Use strings, numbers, booleans, or arrays of those values.");
        target.searchParams.append(key, String(item));
      }
    }
    return target.href;
  }),
  single("query-to-json", "Query string to JSON", "Decode form-style query parameters and keep repeated names as arrays.", textInput("?tag=cs&tag=lab&name=Ada+Lovelace", "Query string"), value => {
    const grouped = new Map<string, string[]>();
    for (const [key, item] of new URLSearchParams(value.trim())) {
      const values = grouped.get(key);
      if (values) values.push(item);
      else grouped.set(key, [item]);
    }
    return pretty(Object.fromEntries(grouped));
  }),
  utility("resolve-url", "Relative URL resolver", "Resolve a relative path against a base URL like a browser.", [field("base", "Base URL", "https://example.com/course/week/"), field("path", "Relative path", "../notes?q=math")], ({ base, path }) => httpUrl(new URL(path, httpUrl(base)).href).href),
  single("http-status", "HTTP status lookup", "Find the reason phrase and response class for a status code.", field("input", "HTTP status code", "429"), value => {
    const code = integer(value, 100, 599);
    return pretty({ code, reason: statusCodes[code] ?? "No phrase in this reference", group: groups[Math.floor(code / 100)] });
  }),
  single("http-headers", "HTTP header parser", "Parse pasted HTTP headers and preserve repeated names.", textInput("Content-Type: application/json\nCache-Control: public, max-age=60\nVary: Accept", "Raw headers"), value => {
    const headers = new Map<string, string[]>();
    for (const line of value.trim().split(/\r?\n/)) {
      if (/^HTTP\/\d(?:\.\d)? /.test(line)) continue;
      const match = /^([!#$%&'*+.^_`|~\da-z-]+):[ \t]*(.*)$/i.exec(line);
      if (!match) fail("Expected one Header-Name: value pair per line.");
      const key = match[1].toLowerCase();
      const values = headers.get(key);
      if (values) values.push(match[2].trim());
      else headers.set(key, [match[2].trim()]);
    }
    return pretty(Object.fromEntries(headers));
  }),
  single("mime-lookup", "MIME type lookup", "Find the common media type for a filename or extension.", field("input", "Filename or extension", "report.pdf"), name => {
    const ext = name.trim().toLowerCase().split(".").at(-1)!;
    return Object.hasOwn(typeMap, ext) ? typeMap[ext] : "application/octet-stream";
  }),
  single("ip-inspect", "IP address inspector", "Identify IPv4 or IPv6, normalize it, and show its address range.", field("input", "IP address", "2001:0db8:0000::17"), value => {
    const ip = parseIp(value);
    return pretty({ version: ip.kind() === "ipv4" ? 4 : 6, normalized: ip.toString(), expanded: ip.toNormalizedString(), range: ip.range(), bytes: ip.toByteArray() });
  }),
  single("subnet-calculator", "IPv4 subnet calculator", "Compute the mask, network, broadcast, and usable addresses for a CIDR.", field("input", "IPv4 CIDR", "192.168.12.45/27"), value => {
    const [address, prefix, ...extra] = value.trim().split("/");
    const ip = parseIp(address);
    if (ip.kind() !== "ipv4" || prefix === undefined || extra.length) fail("Enter an IPv4 address followed by /prefix.");
    const bits = integer(prefix, 0, 32);
    const raw = ip.toByteArray().reduce((total, byte) => total * 256 + byte, 0);
    const size = 2 ** (32 - bits), first = Math.floor(raw / size) * size, last = first + size - 1;
    const format = (n: number) => [24, 16, 8, 0].map(shift => (n >>> shift) & 255).join(".");
    return pretty({ network: format(first), prefix: bits, netmask: format(2 ** 32 - size), broadcast: bits < 31 ? format(last) : null,
      firstUsable: format(first + Number(bits < 31)), lastUsable: format(last - Number(bits < 31)), addresses: size, usable: size - (bits < 31 ? 2 : 0) });
  }),
  utility("cidr-contains", "CIDR membership check", "Check whether an IPv4 or IPv6 address belongs to a same-family network.", [field("network", "Network", "2001:db8::/32"), field("address", "Address", "2001:db8::1")], ({ network, address }) => {
    const [value, width, ...extra] = network.trim().split("/");
    const target = parseIp(value);
    const ip = parseIp(address);
    if (width === undefined || extra.length) fail("Enter network address/prefix.");
    const bits = integer(width, 0, target.kind() === "ipv4" ? 32 : 128);
    const networkBytes = target.toByteArray();
    const isMember = ip.kind() === target.kind() && ip.toByteArray().every((byte, i) => {
      const active = Math.min(8, Math.max(0, bits - i * 8));
      return byte >> (8 - active) === networkBytes[i] >> (8 - active);
    });
    return pretty({ network, address: ip.toString(), isMember });
  }),
  single("ipv4-number", "IPv4 to integer", "Convert a dotted IPv4 address into its unsigned 32-bit integer.", field("input", "IPv4 address", "192.0.2.5"), value => {
    const ip = parseIp(value);
    if (ip.kind() !== "ipv4") fail("Expected IPv4.");
    return String(ip.toByteArray().reduce((total, byte) => total * 256 + byte, 0));
  }),
  single("integer-ipv4", "Integer to IPv4", "Convert an unsigned 32-bit integer into a dotted IPv4 address.", field("input", "Unsigned integer", "3221225989"), value => {
    const n = integer(value, 0, 0xffffffff);
    return [24, 16, 8, 0].map(shift => (n >>> shift) & 255).join(".");
  }),
  single("hex-to-rgb", "HEX to RGB", "Expand a CSS hex color to decimal RGB channels.", field("input", "Hex color", "#2965ff"), value => `rgb(${color(value).join(", ")})`),
  utility("rgb-to-hex", "RGB to HEX", "Convert three decimal channels into CSS hex notation.", [field("red", "Red (0–255)", "41"), field("green", "Green (0–255)", "101"), field("blue", "Blue (0–255)", "255")],
    ({ red, green, blue }) => hexRgb([red, green, blue].map(value => integer(value, 0, 255)))),
  single("hex-to-hsl", "HEX to HSL", "Express a CSS hex color as hue, saturation, and lightness.", field("input", "Hex color", "#2965ff"), value => {
    const [r, g, b] = color(value).map(channel => channel / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min, l = (max + min) / 2;
    const hue = !delta ? 0 : max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
    return `hsl(${rounded((60 * hue + 360) % 360)} ${rounded(delta ? 100 * delta / (1 - Math.abs(2 * l - 1)) : 0)}% ${rounded(100 * l)}%)`;
  }),
  utility("contrast-check", "WCAG contrast checker", "Compare foreground and background colors against WCAG text contrast thresholds.", [field("foreground", "Foreground hex", "#1c2530"), field("background", "Background hex", "#ffffff")], ({ foreground, background }) => {
    const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
    const ratio = (values[0] + .05) / (values[1] + .05);
    return pretty({ ratio: ratio.toFixed(3) + ":1", aaNormal: ratio >= 4.5, aaLarge: ratio >= 3, aaaNormal: ratio >= 7, aaaLarge: ratio >= 4.5 });
  }),
  utility("color-blend", "Color blender", "Blend two colors in sRGB at a selected percentage.", [field("start", "First hex color", "#f04d35"), field("end", "Second hex color", "#265ffa"), field("mix", "Percent of second color", "40")], ({ start, end, mix }) => {
    const t = number(mix) / 100;
    if (t < 0 || t > 1) fail("Enter a percentage from 0 to 100.");
    const a = color(start), b = color(end);
    return hexRgb(a.map((v, i) => Math.round(v + (b[i] - v) * t)));
  }),
  utility("color-palette", "Color tint and shade palette", "Generate evenly spaced tints, shades, or both from a base hex color.", [field("input", "Base hex color", "#2965ff"), field("steps", "Steps per direction", "4"), pick("mode", "Palette", ["Tints and shades", "Tints", "Shades"])], ({ input, steps, mode }) => {
    const base = color(input);
    const count = integer(steps, 1, 20);
    const palette = (target: number) => Array.from({ length: count }, (_, i) =>
      hexRgb(base.map(c => Math.round(c + (target - c) * (i + 1) / (count + 1)))));
    return [...(mode === "Tints" ? [] : palette(0).reverse()), hexRgb(base), ...(mode === "Shades" ? [] : palette(255))].join("\n");
  }),
];
