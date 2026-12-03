import {
  ArrowDownUp, Binary, BookOpen, Braces, Calculator, CalendarDays, Clock3, CodeXml, Combine,
  Database, FileCode2, FileDiff, FileText, FlaskConical, GitCompareArrows, GitPullRequest,
  Globe, GraduationCap, Hash, KeyRound, Layers3, ListFilter, ListOrdered, ListRestart,
  Network, Palette, Percent, Regex, Ruler, ScanLine, SearchCode, ShieldCheck, Shuffle, Sigma, Table2, Terminal,
  TextCursorInput, UserRound, WandSparkles, Workflow, WrapText, Zap, type LucideIcon,
} from "lucide-react";

const groups: Record<string, LucideIcon> = {
  gitmetrics: GitPullRequest, data: Database, text: FileText, encoding: Binary,
  web: Globe, math: Calculator, study: GraduationCap, developer: Terminal,
};
const toolIcons: [RegExp, LucideIcon][] = [
  [/^repository$|^local$/, FileCode2], [/^compare$/, GitCompareArrows], [/^profile$/, UserRound],
  [/^review$|diff|compare/, FileDiff], [/validate|contrast-check/, ShieldCheck],
  [/pointer|inspect/, SearchCode], [/merge|blend/, Combine], [/format|wrap/, WrapText],
  [/^json-(?:minify|sort)$|^ndjson/, Braces], [/csv|table|matrix/, Table2],
  [/yaml|toml|html|typescript|sql/, CodeXml], [/regex/, Regex], [/sort|transpose|converter|(?:^|-)to-/, ArrowDownUp],
  [/number|sequence|frequency/, ListOrdered], [/dedupe|remove|filter/, ListFilter], [/reverse|split|join|wrap/, ListRestart],
  [/text-count|case|literal|slug|unicode/, TextCursorInput], [/base64|hex|binary|bitwise/, Binary],
  [/hash|uuid/, Hash], [/hmac|jwt|password|random-hex/, KeyRound], [/url|http|mime|query/, Globe],
  [/ip|cidr|subnet/, Network], [/color|contrast|rgb|hsl/, Palette], [/date|schedule/, CalendarDays],
  [/time|study-block/, Clock3], [/grade|gpa/, GraduationCap], [/lab|molarity|dilution/, FlaskConical],
  [/voltage|ohms|resistor/, Zap], [/reading|citation|markdown/, BookOpen], [/temperature|length|mass|energy|speed|size/, Ruler],
  [/percent|z-score|pearson/, Percent], [/regression|stats|quadratic|prime/, Sigma], [/vector|system/, Workflow],
  [/shuffle|sample|teams|random/, Shuffle], [/ignore|commit|shell|curl|env/, Terminal], [/inspect|validate/, ScanLine],
  [/encoding/, Binary], [/generate|builder/, WandSparkles],
];

export function ToolGlyph({ group, id, size = 18 }: { group: string; id?: string; size?: number }) {
  const Icon = (id && toolIcons.find(([pattern]) => pattern.test(id))?.[1]) || groups[group] || Layers3;
  return <span className={`tool-glyph tool-${group}`} aria-hidden="true"><Icon size={size} strokeWidth={1.8} /></span>;
}
