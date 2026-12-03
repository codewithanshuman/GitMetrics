import { compareSnapshots } from "../../tools/change-review/compare";
import type { Snapshot } from "../../tools/change-review/snapshot";

export interface ReviewJob {
  base: { files: string[]; sources: Map<string, string> };
  head: { files: string[]; sources: Map<string, string> };
  changes: string[];
  comparison: { base: string; head: string };
}

function snapshot(data: ReviewJob["base"]): Snapshot {
  return { files: new Set(data.files), read: file => data.sources.get(file) };
}

self.onmessage = ({ data }: MessageEvent<ReviewJob>) => {
  try {
    const report = compareSnapshots(snapshot(data.base), snapshot(data.head), data.changes, data.comparison);
    self.postMessage({ report });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
