import { area, fail, field, integer, lines, number, numbers, pick, pretty, rounded, single, utility } from "./model";

const DAY = 86400000;
function date(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) fail("Use a calendar date in YYYY-MM-DD format.");
  const ms = Date.parse(value + "T00:00:00Z");
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) fail("That calendar date does not exist.");
  return ms;
}
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const total = (values: number[]) => values.reduce((a, b) => a + b, 0);
function percent(value: string) {
  const n = number(value);
  if (n < 0 || n > 100) fail("Enter a percentage between 0 and 100.");
  return n;
}
function positive(value: string, label: string) {
  const n = number(value);
  return n > 0 ? n : fail(label + " must be positive.");
}
function converter(id: string, title: string, description: string, units: Record<string, number>) {
  const names = Object.keys(units);
  return utility(id, title, description, [field("value", "Value", "12"), pick("from", "From", names), pick("to", "To", [...names.slice(1), names[0]])],
    ({ value, from, to }) => `${rounded(number(value) * units[from] / units[to])} ${to}`);
}

export const studyTools = [
  utility("gpa", "GPA calculator", "Calculate a credit-weighted GPA from course grade points on a configurable scale.", [area("courses", "Grade points, credits (one course per line)", "4.0, 3\n3.3, 4\n3.7, 3"), field("scale", "Maximum grade points", "4")], ({ courses, scale }) => {
    const max = positive(scale, "Scale");
    const records = lines(courses).filter(line => line.trim()).map(line => {
      const row = numbers(line);
      if (row.length !== 2 || row[0] < 0 || row[0] > max || row[1] <= 0) fail("Each row needs grade points on the selected scale and positive credits.");
      return row;
    });
    if (!records.length) fail("Enter at least one course.");
    const credits = total(records.map(row => row[1]));
    return pretty({ gpa: rounded(total(records.map(([grade, credit]) => grade * credit)) / credits), credits: rounded(credits), courses: records.length, scale: max });
  }),
  utility("final-grade", "Final exam grade planner", "Compute the exam score needed to reach a target course grade.", [field("current", "Current grade (%)", "87"), field("weight", "Final exam weight (%)", "30"), field("target", "Target overall grade (%)", "90")], ({ current, weight, target }) => {
    const w = percent(weight) / 100;
    if (!w) fail("Final exam weight must be greater than zero.");
    const score = (percent(target) - percent(current) * (1 - w)) / w;
    return pretty({ requiredExamPercent: rounded(Math.max(0, score)), attainableWithin100: score <= 100 });
  }),
  single("weighted-grade", "Assignment grade calculator", "Combine assignment percentages and weights, even before all grades are available.", area("input", "Score %, weight % (one per line)", "90, 25\n76, 15\n98, 10"), value => {
    const rows = lines(value).filter(line => line.trim()).map(line => {
      const parts = numbers(line);
      if (parts.length !== 2 || parts.some(v => v < 0 || v > 100)) fail("Enter a grade and weight from 0 to 100 on each line.");
      return parts;
    });
    const weights = total(rows.map(row => row[1]));
    if (weights <= 0 || weights > 100) fail("Total weight must be greater than 0 and at most 100.");
    const earned = total(rows.map(([score, weight]) => score * weight / 100));
    return pretty({ currentGradePercent: rounded(earned * 100 / weights), overallPointsEarned: rounded(earned), weightRemaining: rounded(100 - weights) });
  }),
  utility("study-schedule", "Spaced review schedule", "Turn custom day offsets into dated review sessions.", [field("start", "Start date (YYYY-MM-DD)", "2026-12-03"), field("offsets", "Day offsets (comma separated)", "0, 1, 3, 7, 14, 30")], ({ start, offsets }) => {
    const initial = date(start);
    const days = [...new Set(numbers(offsets))].sort((a, b) => a - b);
    if (days.length > 100 || days.some(n => !Number.isInteger(n) || n < 0 || n > 3650)) fail("Use up to 100 whole-day offsets from 0 to 3650.");
    return days.map((n, i) => `${iso(initial + n * DAY)}\tReview ${i + 1} (day ${n})`).join("\n");
  }),
  utility("study-blocks", "Study block planner", "Divide a session into focus blocks and short breaks.", [field("start", "Start time (HH:MM)", "18:30"), field("focus", "Focus minutes", "25"), field("pause", "Break minutes", "5"), field("blocks", "Focus blocks", "4")], ({ start, focus, pause, blocks }) => {
    const match = /^(\d{2}):(\d{2})$/.exec(start);
    if (!match) fail("Use 24-hour HH:MM format.");
    let time = integer(match[1], 0, 23) * 60 + integer(match[2], 0, 59);
    const n = integer(blocks, 1, 20), work = integer(focus, 1, 180), rest = integer(pause, 0, 60);
    const clock = (t: number) => `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}${t >= 1440 ? ` (+${Math.floor(t / 1440)}d)` : ""}`;
    const plan: string[] = [];
    function block(duration: number, label: string) {
      plan.push(`${clock(time)}–${clock(time + duration)}\t${label}`);
      time += duration;
    }
    for (let i = 1; i <= n; i++) {
      block(work, "Focus " + i);
      if (i < n && rest) block(rest, "Break");
    }
    return plan.join("\n");
  }),
  utility("reading-plan", "Reading plan calculator", "Distribute a page range across available days without gaps.", [field("first", "First page", "15"), field("last", "Last page", "53"), field("days", "Study days", "5")], ({ first, last, days }) => {
    const start = integer(first, 1, 1e6), end = integer(last, start, 1e6), count = integer(days, 1, 365), pages = end - start + 1;
    return Array.from({ length: count }, (_, i) => {
      const a = start + Math.ceil(i * pages / count), b = start + Math.ceil((i + 1) * pages / count) - 1;
      return `Day ${i + 1}: ${a > b ? "No new pages" : a === b ? "Page " + a : `Pages ${a}–${b}`}`;
    }).join("\n");
  }),
  utility("date-difference", "Calendar date difference", "Calculate the signed number of calendar days between two dates.", [field("start", "Start date (YYYY-MM-DD)", "2026-12-03"), field("end", "End date (YYYY-MM-DD)", "2027-01-16")], ({ start, end }) => {
    const days = (date(end) - date(start)) / DAY;
    return pretty({ days, wholeWeeks: Math.trunc(days / 7), remainingDays: days % 7 });
  }),
  utility("date-offset", "Date offset calculator", "Add or subtract days from a calendar date.", [field("start", "Date (YYYY-MM-DD)", "2026-12-03"), field("days", "Offset in days", "45")], ({ start, days }) => iso(date(start) + integer(days, -365000, 365000) * DAY)),
  utility("unix-time", "Unix timestamp converter", "Convert Unix seconds or milliseconds to ISO 8601 and UTC.", [field("value", "Timestamp", "1796256000"), pick("unit", "Unit", ["Seconds", "Milliseconds"])], ({ value, unit }) => {
    const time = new Date(number(value) * (unit === "Seconds" ? 1000 : 1));
    if (!Number.isFinite(time.getTime())) fail("Timestamp is out of range.");
    return pretty({ iso: time.toISOString(), utc: time.toUTCString(), milliseconds: time.getTime() });
  }),
  single("iso-to-unix", "ISO date-time to Unix", "Convert a timezone-qualified ISO timestamp to Unix seconds and milliseconds.", field("input", "ISO timestamp with offset", "2026-12-03T18:30:00+05:30"), value => {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) fail("Include an ISO date, time, and Z or numeric offset.");
    date(value.slice(0, 10));
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) fail("Invalid timestamp.");
    return pretty({ seconds: ms / 1000, milliseconds: ms });
  }),
  utility("timezone-converter", "Time zone converter", "Display a timestamp in an IANA time zone with its local offset.", [field("time", "ISO timestamp with offset", "2026-12-03T18:30:00+05:30"), field("zone", "IANA time zone", "America/New_York")], ({ time, zone }) => {
    if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(time) || !Number.isFinite(Date.parse(time))) fail("Provide a timestamp with an explicit UTC offset.");
    return new Intl.DateTimeFormat("en-CA", { dateStyle: "full", timeStyle: "long", timeZone: zone.trim() }).format(new Date(time));
  }),
  utility("ohms-law", "Ohm’s law calculator", "Solve for voltage, current, or resistance from the other two values.", [pick("solve", "Solve for", ["Voltage (V)", "Current (A)", "Resistance (Ω)"]), field("first", "First known value (V for current/resistance, A for voltage)", "2"), field("second", "Second known value (A for resistance, Ω otherwise)", "220")],
    ({ solve, first, second }) => {
      const a = number(first), b = positive(second, "Second value");
      return pretty({ quantity: solve, value: rounded(solve.startsWith("Voltage") ? a * b : a / b) });
    }),
  utility("resistor-network", "Equivalent resistance", "Compute equivalent resistance in a series or parallel network.", [field("values", "Resistances in ohms", "100, 220, 330"), pick("mode", "Topology", ["Series", "Parallel"])], ({ values, mode }) => {
    const resistors = numbers(values);
    if (resistors.some(v => v <= 0)) fail("All resistor values must be positive.");
    return `${rounded(mode === "Series" ? total(resistors) : 1 / total(resistors.map(v => 1 / v)))} Ω`;
  }),
  utility("voltage-divider", "Voltage divider calculator", "Calculate unloaded output voltage and divider current.", [field("voltage", "Input voltage (V)", "5"), field("r1", "Top resistor (Ω)", "1000"), field("r2", "Bottom resistor (Ω)", "2000")], ({ voltage, r1, r2 }) => {
    const v = number(voltage), a = positive(r1, "Top resistor"), b = positive(r2, "Bottom resistor");
    return pretty({ outputVolts: rounded(v * b / (a + b)), dividerCurrentAmps: rounded(v / (a + b)) });
  }),
  utility("dilution", "Solution dilution calculator", "Use C₁V₁ = C₂V₂ to calculate stock and diluent volumes.", [field("stock", "Stock concentration", "10"), field("target", "Target concentration (same units)", "2"), field("volume", "Final volume (mL)", "100")], ({ stock, target, volume }) => {
    const a = positive(stock, "Stock concentration"), b = positive(target, "Target concentration"), v = positive(volume, "Final volume");
    if (b > a) fail("Target concentration cannot exceed stock concentration by dilution.");
    return pretty({ stockMl: rounded(v * b / a), diluentMl: rounded(v - v * b / a) });
  }),
  utility("molarity", "Molarity calculator", "Calculate moles and concentration from a solute mass and solution volume.", [field("mass", "Solute mass (g)", "5.844"), field("molarMass", "Molar mass (g/mol)", "58.44"), field("volume", "Solution volume (L)", "0.5")], ({ mass, molarMass, volume }) => {
    const moles = positive(mass, "Mass") / positive(molarMass, "Molar mass");
    return pretty({ moles: rounded(moles), molarity: rounded(moles / positive(volume, "Volume")) });
  }),
  converter("length-converter", "Length converter", "Convert meters, metric subunits, inches, feet, yards, and miles.", { m: 1, cm: .01, mm: .001, km: 1000, in: .0254, ft: .3048, yd: .9144, mi: 1609.344 }),
  converter("mass-converter", "Mass converter", "Convert kilograms, grams, milligrams, ounces, pounds, and metric tons.", { kg: 1, g: .001, mg: 1e-6, oz: .028349523125, lb: .45359237, tonne: 1000 }),
  converter("data-size", "Data size converter", "Convert bits, bytes, decimal KB/MB/GB, and binary KiB/MiB/GiB.", { bytes: 1, bits: .125, kB: 1000, MB: 1e6, GB: 1e9, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3 }),
  converter("speed-converter", "Speed converter", "Convert meters per second, kilometers per hour, miles per hour, and knots.", { "m/s": 1, "km/h": 1 / 3.6, mph: .44704, knots: 1852 / 3600 }),
  converter("energy-converter", "Energy converter", "Convert joules, watt-hours, thermochemical calories, and electronvolts.", { J: 1, kJ: 1000, Wh: 3600, kWh: 3600000, kcal: 4184, eV: 1.602176634e-19 }),
  utility("temperature", "Temperature converter", "Convert Celsius, Fahrenheit, and Kelvin with absolute-zero validation.", [field("value", "Temperature", "22"), pick("from", "From", ["Celsius", "Fahrenheit", "Kelvin"]), pick("to", "To", ["Fahrenheit", "Celsius", "Kelvin"])], ({ value, from, to }) => {
    const n = number(value);
    const c = from === "Celsius" ? n : from === "Fahrenheit" ? (n - 32) * 5 / 9 : n - 273.15;
    if (c < -273.15 - 1e-10) fail("Temperature is below absolute zero.");
    const result = to === "Celsius" ? c : to === "Fahrenheit" ? c * 9 / 5 + 32 : c + 273.15;
    return `${rounded(result)} ${to}`;
  }),
  utility("citation-web", "APA web citation builder", "Build an APA-style reference from known webpage metadata.", [field("author", "Author or organization", "National Institute of Standards and Technology"), { ...field("date", "Date (YYYY-MM-DD, optional)", "2025-02-12"), optional: true }, field("title", "Page title", "Guide to the SI"), { ...field("site", "Site name (optional)", "NIST"), optional: true }, field("url", "Page URL", "https://www.nist.gov/pml/owm/metric-si")], values => {
    const d = values.date ? new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }).format(date(values.date)) : "n.d.";
    const url = new URL(values.url);
    if (!["http:", "https:"].includes(url.protocol)) fail("Use an HTTP or HTTPS URL.");
    const site = values.site && values.site.trim().toLowerCase() !== values.author.trim().toLowerCase() ? values.site.trim() + ". " : "";
    return `${values.author.trim()}. (${d}). *${values.title.trim()}*. ${site}${url.href}`;
  }),
];
