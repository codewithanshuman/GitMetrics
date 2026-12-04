import { dataTools } from "./data";
import { developerTools } from "./developer";
import { encodingTools } from "./encoding";
import { mathTools } from "./math";
import { studyTools } from "./study";
import { textTools } from "./text";
import { webTools } from "./web";
import { fail } from "./model";

export const utilityGroups = [
  { id: "data", title: "Data & formats", tools: dataTools },
  { id: "text", title: "Text & writing", tools: textTools },
  { id: "encoding", title: "Encoding & crypto", tools: encodingTools },
  { id: "web", title: "Web, networks & design", tools: webTools },
  { id: "math", title: "Math & statistics", tools: mathTools },
  { id: "study", title: "Study, units & labs", tools: studyTools },
  { id: "developer", title: "Code & generators", tools: developerTools },
] as const;

export const utilities = utilityGroups.flatMap(group => group.tools.map(tool => ({ ...tool, group: group.id })));
export const utilityById = new Map(utilities.map(tool => [tool.id, tool]));
export const inputLimit = 256 * 1024;
export const binaryLimit = 32 * 1024 * 1024;
export const outputLimit = 1024 * 1024;

export async function runUtility(id: string, values: Record<string, string>, files: Record<string, Blob> = {}) {
  const tool = utilityById.get(id);
  if (!tool) fail("Unknown utility.");
  let size = 0;
  const encoder = new TextEncoder();
  const inputs: Record<string, string> = {};
  const attachments: Record<string, Blob> = {};
  for (const field of tool.fields) {
    const value = values[field.key] ?? "";
    if (typeof value !== "string") fail("Inputs must be text.");
    if (field.kind === "file") {
      const file = files[field.key] ?? (value ? new Blob([value]) : undefined);
      if (!(file instanceof Blob)) fail("Choose " + field.label.toLowerCase() + ".");
      if (file.size > binaryLimit) fail("Files must be 32 MiB or smaller.");
      attachments[field.key] = file;
      continue;
    }
    if (!value.length && !field.optional) fail(field.label + " is required.");
    if (field.choices && !field.choices.includes(value)) fail("Choose a valid value for " + field.label + ".");
    size += encoder.encode(value).byteLength;
    if (size > inputLimit) fail("The combined input is too large. Use up to 256 KiB of text.");
    inputs[field.key] = value;
  }
  const result = await tool.execute(inputs, attachments);
  if (typeof result !== "string") fail("The tool produced no text output.");
  if (encoder.encode(result).byteLength > outputLimit) fail("The result exceeds 1 MiB. Try a smaller input.");
  return result;
}
