import { area, fail, field, integer, number, numbers, pretty, rounded, single, textInput, utility } from "./model";

const input = textInput("2, 4, 4, 6, 8, 10", "Numbers (comma or space separated)");
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: number[]) => sum(values) / values.length;
const quantile = (values: number[], p: number) => {
  const index = (values.length - 1) * p;
  const lo = Math.floor(index), hi = Math.ceil(index);
  const fraction = index - lo;
  return values[lo] * (1 - fraction) + values[hi] * fraction;
};
const sorted = (s: string) => numbers(s).sort((a, b) => a - b);
function vectorNorm(values: number[]) {
  const scale = values.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  return scale ? scale * Math.sqrt(sum(values.map(value => (value / scale) ** 2))) : 0;
}
const checked = (obj: Record<string, number>) => pretty(Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, rounded(v)])));
function big(value: string) {
  if (!/^[+-]?\d{1,500}$/.test(value.trim())) fail("Enter a decimal integer of up to 500 digits.");
  return BigInt(value.trim());
}
function gcd(a: bigint, b: bigint) {
  while (b !== 0n) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}
function matrix(value: string): number[][] {
  const result: unknown = JSON.parse(value);
  if (!Array.isArray(result) || !result.length || result.length > 30 || !Array.isArray(result[0]) || !result[0].length || result[0].length > 30 ||
    result.some(row => !Array.isArray(row) || row.length !== result[0].length || row.some(x => typeof x !== "number" || !Number.isFinite(x)))) {
    fail("Enter a rectangular JSON array of finite numbers, up to 30 × 30.");
  }
  return result as number[][];
}
function eliminate(a: number[][], columns: number) {
  let determinant = 1;
  for (let c = 0; c < columns; c++) {
    let pivot = c;
    for (let row = c + 1; row < a.length; row++) if (Math.abs(a[row][c]) > Math.abs(a[pivot][c])) pivot = row;
    if (a[pivot][c] === 0) return null;
    if (pivot !== c) {
      [a[c], a[pivot]] = [a[pivot], a[c]];
      determinant *= -1;
    }
    const value = a[c][c];
    determinant *= value;
    a[c] = a[c].map(x => x / value);
    for (let row = 0; row < a.length; row++) {
      if (row === c) continue;
      const factor = a[row][c];
      a[row] = a[row].map((x, i) => x - factor * a[c][i]);
    }
  }
  return determinant;
}
const matrixInput = area("input", "Matrix (JSON)", "[[2, 1], [1, 3]]");
const digits = "0123456789abcdefghijklmnopqrstuvwxyz";

export const mathTools = [
  single("descriptive-stats", "Descriptive statistics", "Calculate mean, median, quartiles, spread, and sample deviation.", input, value => {
    const x = sorted(value), m = mean(x), variance = sum(x.map(v => (v - m) ** 2));
    return pretty({ count: x.length, sum: rounded(sum(x)), mean: rounded(m), median: rounded(quantile(x, .5)), min: x[0], max: x.at(-1),
      q1: rounded(quantile(x, .25)), q3: rounded(quantile(x, .75)), populationDeviation: rounded(Math.sqrt(variance / x.length)),
      sampleDeviation: x.length > 1 ? rounded(Math.sqrt(variance / (x.length - 1))) : null });
  }),
  utility("percentile", "Percentile calculator", "Find a percentile with linear interpolation between ranked values.", [input, field("percentile", "Percentile (0–100)", "90")], ({ input, percentile }) => {
    const p = number(percentile) / 100;
    if (p < 0 || p > 1) fail("Enter a percentile from 0 to 100.");
    return String(rounded(quantile(sorted(input), p)));
  }),
  utility("histogram", "Histogram builder", "Create equal-width bins with counts and a text chart.", [input, field("bins", "Number of bins", "5")], ({ input, bins }) => {
    const values = sorted(input), min = values[0], max = values.at(-1)!;
    const n = integer(bins, 1, 60);
    if (min === max) return `${min}: ${values.length}`;
    const bin = (max - min) / n;
    const counts = Array<number>(n).fill(0);
    for (const x of values) counts[Math.min(n - 1, Math.floor((x - min) / bin))]++;
    const largest = Math.max(...counts);
    return counts.map((count, i) => `[${rounded(min + i * bin)}, ${rounded(i === n - 1 ? max : min + (i + 1) * bin)}${i === n - 1 ? "]" : ")"}  ${"█".repeat(Math.round(32 * count / largest))} ${count}`).join("\n");
  }),
  utility("weighted-mean", "Weighted mean", "Average values using nonnegative weights, including percentages or point weights.", [input, field("weights", "Weights", "1, 1, 2, 2, 3, 4")], ({ input, weights }) => {
    const x = numbers(input), w = numbers(weights);
    if (x.length !== w.length || w.some(n => n < 0) || sum(w) === 0) fail("Provide one nonnegative weight per value and at least one positive weight.");
    return String(rounded(sum(x.map((v, i) => v * w[i])) / sum(w)));
  }),
  utility("pearson", "Pearson correlation", "Measure linear association between two paired data series.", [field("x", "X values", "1, 2, 3, 4"), field("y", "Y values", "3, 5, 8, 9")], ({ x, y }) => {
    const a = numbers(x), b = numbers(y);
    if (a.length < 2 || a.length !== b.length) fail("Enter equal-length series with at least two data points.");
    const m = mean(a), n = mean(b), dx = a.map(v => v - m), dy = b.map(v => v - n);
    const sx = vectorNorm(dx), sy = vectorNorm(dy);
    if (!sx || !sy) fail("Each series must vary.");
    const value = sum(dx.map((v, i) => (v / sx) * (dy[i] / sy)));
    return String(rounded(Math.max(-1, Math.min(1, value))));
  }),
  utility("linear-regression", "Linear regression", "Fit a least-squares line and calculate residuals and R².", [field("x", "X values", "1, 2, 3, 4"), field("y", "Y values", "3, 5, 8, 9")], ({ x, y }) => {
    const a = numbers(x), b = numbers(y), m = mean(a), n = mean(b);
    if (a.length < 2 || a.length !== b.length) fail("Enter equal-length series with at least two data points.");
    const dx = a.map(v => v - m), dy = b.map(v => v - n);
    const sx = vectorNorm(dx), sy = vectorNorm(dy);
    if (!sx) fail("X values must vary.");
    const slope = sum(dx.map((v, i) => (v / sx) * (dy[i] / sx)));
    const intercept = n - slope * m;
    const residuals = dy.map((v, i) => v - slope * dx[i]);
    const rSquared = sy ? rounded(Math.max(0, 1 - (vectorNorm(residuals) / sy) ** 2)) : null;
    return pretty({ slope: rounded(slope), intercept: rounded(intercept), rSquared, residuals: residuals.map(rounded) });
  }),
  utility("z-score", "Z-score calculator", "Measure how many standard deviations a value is from the mean.", [field("value", "Observed value", "85"), field("mean", "Mean", "70"), field("sd", "Standard deviation", "10")], ({ value, mean, sd }) => {
    const deviation = number(sd);
    if (deviation <= 0) fail("Standard deviation must be positive.");
    return String(rounded((number(value) - number(mean)) / deviation));
  }),
  utility("percentage-change", "Percentage change", "Calculate the signed change and percentage relative to the starting magnitude.", [field("old", "Starting value", "80"), field("next", "Ending value", "98")], ({ old, next }) => {
    const initial = number(old), change = number(next) - initial;
    if (!initial) fail("Percentage change from zero is undefined.");
    return checked({ change, percentChange: 100 * change / Math.abs(initial) });
  }),
  utility("quadratic", "Quadratic equation solver", "Find real or complex roots and the discriminant of ax² + bx + c = 0.", [field("a", "a", "1"), field("b", "b", "-5"), field("c", "c", "6")], values => {
    const a = number(values.a), b = number(values.b), c = number(values.c);
    if (a === 0) fail("a must be nonzero for a quadratic.");
    const d = b * b - 4 * a * c;
    if (d < 0) return checked({ discriminant: d, real: -b / (2 * a), imaginaryMagnitude: Math.sqrt(-d) / Math.abs(2 * a) });
    const q = -(b + (b < 0 ? -1 : 1) * Math.sqrt(d)) / 2;
    return checked({ discriminant: d, root1: q / a, root2: q === 0 ? 0 : c / q });
  }),
  utility("gcd-lcm", "GCD and LCM calculator", "Find the greatest common divisor and least common multiple with exact integers.", [field("a", "First integer", "84"), field("b", "Second integer", "126")], ({ a, b }) => {
    const x = big(a), y = big(b), d = gcd(x, y);
    const l = d === 0n ? 0n : (x / d) * y;
    return pretty({ gcd: String(d), lcm: String(l < 0n ? -l : l) });
  }),
  utility("fraction-reducer", "Fraction simplifier", "Reduce a fraction exactly and normalize the denominator sign.", [field("numerator", "Numerator", "84"), field("denominator", "Denominator", "126")], ({ numerator, denominator }) => {
    const n = big(numerator), d = big(denominator);
    if (!d) fail("Denominator must be nonzero.");
    const divisor = gcd(n, d) * (d < 0n ? -1n : 1n);
    return `${n / divisor}/${d / divisor}`;
  }),
  utility("base-converter", "Integer base converter", "Convert exact signed integers between bases 2 through 36.", [field("input", "Digits", "ff"), field("from", "Source base", "16"), field("to", "Target base", "2")], ({ input, from, to }) => {
    const src = integer(from, 2, 36), dst = integer(to, 2, 36);
    const clean = input.trim().toLowerCase();
    if (!/^[+-]?[\da-z]{1,1024}$/.test(clean)) fail("Enter up to 1,024 digits.");
    let value = 0n;
    for (const char of clean.replace(/^[+-]/, "")) {
      const digit = digits.indexOf(char);
      if (digit >= src) fail(`Digit "${char}" is invalid in base ${src}.`);
      value = value * BigInt(src) + BigInt(digit);
    }
    return (clean.startsWith("-") ? -value : value).toString(dst);
  }),
  utility("combinations", "Combinations and permutations", "Calculate exact n choose r and ordered arrangements without replacement.", [field("n", "Population (n)", "52"), field("r", "Selected (r)", "5")], values => {
    const n = integer(values.n, 0, 2000), r = integer(values.r, 0, n);
    let permutations = 1n, combinations = 1n;
    for (let i = 0; i < r; i++) {
      permutations *= BigInt(n - i);
      combinations = combinations * BigInt(n - i) / BigInt(i + 1);
    }
    return pretty({ combinations: String(combinations), permutations: String(permutations) });
  }),
  single("prime-factorization", "Prime factorization", "Factor an integer up to one trillion and identify primes.", field("input", "Integer", "1001"), value => {
    const original = integer(value, 2, 1e12), factors = new Map<number, number>();
    let n = original;
    for (let divisor = 2; divisor * divisor <= n; divisor += divisor === 2 ? 1 : 2) {
      while (n % divisor === 0) {
        factors.set(divisor, (factors.get(divisor) ?? 0) + 1);
        n /= divisor;
      }
    }
    if (n > 1) factors.set(n, (factors.get(n) ?? 0) + 1);
    return pretty({ prime: factors.get(original) === 1, factors: Object.fromEntries(factors) });
  }),
  single("matrix-transpose", "Matrix transpose", "Swap rows and columns in a rectangular numeric matrix.", matrixInput, value => {
    const a = matrix(value);
    return pretty(a[0].map((_, i) => a.map(row => row[i])));
  }),
  utility("matrix-multiply", "Matrix multiplication", "Multiply two compatible matrices using row-by-column dot products.", [area("a", "Matrix A (JSON)", "[[1, 2], [3, 4]]"), area("b", "Matrix B (JSON)", "[[2], [1]]")], ({ a, b }) => {
    const first = matrix(a), second = matrix(b);
    if (first[0].length !== second.length) fail("A columns must equal B rows.");
    return pretty(first.map(row => second[0].map((_, j) => rounded(sum(row.map((v, i) => v * second[i][j]))))));
  }),
  single("matrix-determinant", "Matrix determinant", "Compute a square matrix determinant using elimination with pivoting.", matrixInput, value => {
    const a = matrix(value);
    if (a.length !== a[0].length) fail("A determinant requires a square matrix.");
    return String(rounded(eliminate(a, a.length) ?? 0));
  }),
  utility("linear-system", "Linear system solver", "Solve a square system Ax = b with pivoted elimination.", [matrixInput, field("b", "Right-hand side", "5, 7")], ({ input, b }) => {
    const a = matrix(input), right = numbers(b);
    if (a.length !== a[0].length || a.length !== right.length) fail("Enter a square matrix and one right-hand value per row.");
    a.forEach((row, i) => row.push(right[i]));
    if (eliminate(a, a.length) === null) fail("This system has no unique solution at working precision.");
    return pretty(a.map(row => rounded(row.at(-1)!)));
  }),
  utility("vector-dot", "Vector dot product", "Calculate the dot product of two vectors of equal dimension.", [field("a", "Vector A", "1, 2, 3"), field("b", "Vector B", "4, 5, 6")], ({ a, b }) => {
    const x = numbers(a), y = numbers(b);
    if (x.length !== y.length) fail("Vectors must have the same dimension.");
    return String(rounded(sum(x.map((v, i) => v * y[i]))));
  }),
  utility("vector-cross", "3D vector cross product", "Compute a vector perpendicular to the input vectors using the right-hand rule.", [field("a", "Vector A", "1, 0, 0"), field("b", "Vector B", "0, 1, 0")], ({ a, b }) => {
    const x = numbers(a), y = numbers(b);
    if (x.length !== 3 || y.length !== 3) fail("Enter two three-dimensional vectors.");
    return pretty(x.map((_, i) => rounded(x[(i + 1) % 3] * y[(i + 2) % 3] - x[(i + 2) % 3] * y[(i + 1) % 3])));
  }),
];
