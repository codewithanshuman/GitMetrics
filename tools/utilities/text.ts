import { createTwoFilesPatch } from "diff";
import { marked } from "marked";
import { area, fail, field, integer, lines, pick, pretty, single, textInput, utility } from "./model";

const words = (text: string) => text.normalize("NFKC").replace(/([\p{Ll}\d])(\p{Lu})/gu, "$1 $2")
  .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2").match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
const lowerWords = (text: string) => words(text).map(word => word.toLowerCase());
const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
const wordList = (text: string) => [...segmenter.segment(text)].filter(x => x.isWordLike).map(x => x.segment);
const lineInput = textInput("pear\napple\npear\nplum", "Lines");
const beforeAfter = [area("before", "Before", "function greet() {\n  return 'Hello';\n}"), area("after", "After", "function greet(name) {\n  return 'Hello ' + name;\n}")];
function pattern(source: string, flags: string) {
  if (source.length > 4000) fail("Use a regex under 4,000 characters.");
  try { return new RegExp(source, flags); } catch (error) { return fail((error as Error).message); }
}

export const textTools = [
  utility("text-count", "Word and character count", "Measure words, graphemes, lines, UTF-8 bytes, and estimated reading time.", [textInput("A short paragraph about algorithms."), field("speed", "Reading speed (words/minute)", "230")], ({ input, speed }) => {
    const words = wordList(input).length;
    return pretty({ words, characters: [...new Intl.Segmenter().segment(input)].length, lines: lines(input).length,
      utf8Bytes: new TextEncoder().encode(input).length, readingSeconds: Math.ceil(60 * words / integer(speed, 1, 2000)) });
  }),
  single("word-frequency", "Word frequency", "Rank case-insensitive word occurrences in a document.", textInput("Code is read more than it is written."), value => {
    const counts = new Map<string, number>();
    for (const word of wordList(value.toLowerCase())) counts.set(word, (counts.get(word) ?? 0) + 1);
    return [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).map(([word, count]) => `${count}\t${word}`).join("\n");
  }),
  utility("text-diff", "Unified text diff", "Compare two versions and produce a unified patch with context.", beforeAfter,
    ({ before, after }) => createTwoFilesPatch("before", "after", before, after, "", "", { context: 3, timeout: 2000 }) ?? fail("The diff took too long. Try smaller inputs.")),
  utility("line-sort", "Line sorter", "Sort naturally so item2 appears before item10.", [lineInput, pick("order", "Order", ["Ascending", "Descending"])], ({ input, order }) => {
    const collator = new Intl.Collator(undefined, { numeric: true });
    return lines(input).sort((a, b) => collator.compare(a, b) * (order === "Ascending" ? 1 : -1)).join("\n");
  }),
  utility("line-dedupe", "Duplicate line remover", "Keep the first occurrence of each line, with optional case folding.", [lineInput, pick("mode", "Comparison", ["Exact", "Ignore case", "Ignore case and outer spaces"])], ({ input, mode }) => {
    const seen = new Set<string>();
    return lines(input).filter(line => {
      const key = mode === "Exact" ? line : mode === "Ignore case" ? line.toLowerCase() : line.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).join("\n");
  }),
  single("remove-empty-lines", "Blank line remover", "Remove whitespace-only lines and keep other content unchanged.", textInput("one\n  \n\ntwo"), text => lines(text).filter(line => line.trim()).join("\n")),
  utility("line-number", "Line numbering", "Prefix each line with a sequential number starting at a chosen value.", [lineInput, field("start", "First line number", "1")],
    ({ input, start }) => {
      const first = integer(start, 0, 1e9);
      return lines(input).map((line, i) => `${first + i}\t${line}`).join("\n");
    }),
  utility("line-wrap", "Line prefix and suffix", "Wrap lines for batch edits, SQL values, or documentation lists.", [lineInput, { ...field("prefix", "Prefix", "- "), optional: true }, { ...field("suffix", "Suffix", ""), optional: true }],
    ({ input, prefix, suffix }) => lines(input).map(line => prefix + line + suffix).join("\n")),
  utility("line-filter", "Line filter", "Keep or exclude lines matching a literal substring.", [lineInput, field("query", "Substring", "pear"), pick("mode", "Keep", ["Matching lines", "Non-matching lines"])],
    ({ input, query, mode }) => lines(input).filter(line => line.includes(query) === (mode === "Matching lines")).join("\n")),
  single("reverse-lines", "Line order reverser", "Reverse line order while preserving the text of each line.", lineInput, text => lines(text).reverse().join("\n")),
  utility("join-lines", "Line joiner", "Join multiple lines with a custom separator.", [lineInput, field("separator", "Separator", ", ")], ({ input, separator }) => lines(input).join(separator)),
  utility("split-text", "Text splitter", "Split text on a literal delimiter and put each item on its own line.", [textInput("Ada,Lin,Sam"), field("separator", "Delimiter", ",")], ({ input, separator }) => input.split(separator).join("\n")),
  utility("line-endings", "Line ending converter", "Normalize line endings for Unix, Windows, or classic Mac files.", [lineInput, pick("mode", "Line ending", ["LF (Unix)", "CRLF (Windows)", "CR (Classic Mac)"])],
    ({ input, mode }) => lines(input).join(mode.startsWith("CRLF") ? "\r\n" : mode.startsWith("CR") ? "\r" : "\n")),
  utility("unicode-normalize", "Unicode normalizer", "Normalize text to NFC, NFD, NFKC, or NFKD.", [textInput("cafe\u0301"), pick("form", "Normalization", ["NFC", "NFD", "NFKC", "NFKD"])], ({ input, form }) => input.normalize(form)),
  utility("case-converter", "Identifier case converter", "Convert identifiers between common naming conventions.", [textInput("HTTP response status"), pick("mode", "Style", ["camelCase", "PascalCase", "snake_case", "kebab-case", "SCREAMING_SNAKE_CASE", "Title Case"])],
    ({ input, mode }) => {
      const tokens = lowerWords(input);
      switch (mode) {
        case "camelCase": return tokens[0] ? tokens[0] + tokens.slice(1).map(capitalize).join("") : "";
        case "PascalCase": return tokens.map(capitalize).join("");
        case "snake_case": return tokens.join("_");
        case "kebab-case": return tokens.join("-");
        case "SCREAMING_SNAKE_CASE": return tokens.join("_").toUpperCase();
        default: return tokens.map(capitalize).join(" ");
      }
    }),
  single("slugify", "URL slug generator", "Create a lowercase URL slug with normalized accents and hyphens.", textInput("Résumé: My First Project!"),
    value => value.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")),
  utility("regex-test", "Regex tester", "Show match offsets, capture groups, and named captures.", [textInput("Lab 3 and Lab 14", "Test text"), field("pattern", "Pattern", "Lab (?<number>\\d+)"), { ...field("flags", "Flags", "gi"), optional: true }],
    ({ input, pattern: source, flags }) => {
      const regex = pattern(source, flags);
      const matches = regex.global ? [...input.matchAll(regex)] : [regex.exec(input)].filter(Boolean);
      if (matches.length > 10_000) fail("Too many matches. Narrow the pattern or reduce the text.");
      return pretty(matches.map(match => ({ match: match![0], index: match!.index, end: match!.index! + match![0].length, captures: match!.slice(1), groups: match!.groups })));
    }),
  utility("regex-replace", "Regex replacement", "Apply replacements with JavaScript capture references such as $1.", [textInput("Lab 3 and Lab 14"), field("pattern", "Pattern", "Lab (\\d+)"), { ...field("flags", "Flags", "g"), optional: true }, { ...field("replacement", "Replacement", "Exercise $1"), optional: true }],
    ({ input, pattern: source, flags, replacement }) => input.replace(pattern(source, flags), replacement)),
  utility("literal-replace", "Literal find and replace", "Replace all exact matches with no regular-expression syntax.", [textInput("notes.txt and ideas.txt"), field("from", "Find", ".txt"), { ...field("to", "Replace with", ".md"), optional: true }],
    ({ input, from, to }) => input.replaceAll(from, () => to)),
  single("markdown-html", "Markdown to HTML", "Convert Markdown, tables, and fenced code blocks to copyable HTML source.", textInput("# Project\n\n- First step\n- Second step", "Markdown"), value => marked.parse(value, { gfm: true, async: false })),
];
