import { runUtility } from "../../tools/utilities";

self.onmessage = async ({ data }: MessageEvent<{ id: string; values: Record<string, string> }>) => {
  try {
    self.postMessage({ output: await runUtility(data.id, data.values) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
