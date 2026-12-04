export interface Field {
  key: string;
  label: string;
  sample: string;
  kind: "text" | "area" | "select" | "file";
  choices?: string[];
  optional?: boolean;
}
export interface Utility {
  id: string;
  title: string;
  description: string;
  fields: Field[];
  execute: (values: Record<string, string>, files: Record<string, Blob>) => string | Promise<string>;
}

export const area = (key: string, label: string, sample: string): Field => ({ key, label, sample, kind: "area" });
export const field = (key: string, label: string, sample: string): Field => ({ key, label, sample, kind: "text" });
export const binaryFile = (key: string, label: string, sample: string): Field => ({ key, label, sample, kind: "file" });
export const pick = (key: string, label: string, choices: string[]): Field => ({ key, label, choices, sample: choices[0], kind: "select" });
export function utility(id: string, title: string, description: string, fields: Field[], execute: Utility["execute"]): Utility {
  return { id, title, description, fields, execute };
}
export function single(id: string, title: string, description: string, input: Field, run: (value: string) => string | Promise<string>) {
  return utility(id, title, description, [input], values => run(values[input.key]));
}
export const textInput = (sample: string, label = "Text") => area("input", label, sample);
export const pretty = (value: unknown) => JSON.stringify(value, null, 2);
export const lines = (text: string) => text.replace(/\r\n?/g, "\n").split("\n");
export function fail(message: string): never { throw new Error(message); }

export function number(input: string) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(input.trim()) || !Number.isFinite(Number(input))) fail("Enter a finite number.");
  return Number(input);
}
export function integer(input: string, min: number, max: number) {
  const value = number(input);
  if (!Number.isInteger(value) || value < min || value > max) fail(`Enter an integer from ${min} to ${max}.`);
  return value;
}
export function numbers(input: string) {
  const values = input.trim().split(/[\s,;]+/).filter(Boolean).map(number);
  if (!values.length) fail("Enter at least one number.");
  return values;
}
export const rounded = (n: number) => Number.isFinite(n) ? Number(n.toPrecision(12)) : fail("The result is outside the supported numeric range.");
