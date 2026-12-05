import type { WrapWindow } from "./summary";
import { projectUrl } from "./projects";

export interface PullEvidence {
  title: string;
  url: string;
  createdAt: string;
  mergedAt?: string | null;
  comments?: number | null;
}

export interface WrapPull {
  title: string;
  url: string;
  repository: string;
  number: string;
  opened: string;
  mergeMs: number | null;
  comments: number | null;
}

export interface ShippingHighlights {
  sampled: number;
  capped: boolean;
  merged: number;
  medianMergeMs: number | null;
  latest: WrapPull | null;
  fastest: WrapPull | null;
  discussed: WrapPull | null;
}

export function summarizeShipping(evidence: PullEvidence[], capped: boolean, window: WrapWindow): ShippingHighlights {
  const start = Date.parse(window.start), end = Date.parse(window.end);
  const byUrl = new Map<string, WrapPull>();
  for (const item of evidence) {
    const match = /^https:\/\/github\.com\/([a-z\d-]+\/[a-z\d_.-]+)\/pull\/([1-9]\d*)$/i.exec(item.url);
    const opened = Date.parse(item.createdAt);
    if (!match || !projectUrl(match[1]) || !item.title?.trim() || !Number.isFinite(opened) || opened < start || opened > end) continue;
    const merge = item.mergedAt ? Date.parse(item.mergedAt) : NaN;
    byUrl.set(item.url.toLowerCase(), {
      title: item.title.trim(), url: item.url, repository: match[1], number: match[2],
      opened: new Date(opened).toISOString(),
      mergeMs: merge >= opened && merge <= end ? merge - opened : null,
      comments: typeof item.comments === "number" && Number.isInteger(item.comments) && item.comments >= 0 ? item.comments : null,
    });
  }
  const latestFirst = [...byUrl.values()].sort((a, b) => b.opened.localeCompare(a.opened) || a.url.localeCompare(b.url));
  const merges = latestFirst.filter((item): item is WrapPull & { mergeMs: number } => item.mergeMs !== null)
    .sort((a, b) => a.mergeMs - b.mergeMs);
  const middle = Math.floor(merges.length / 2);
  const medianMergeMs = merges.length ? (merges[middle].mergeMs + merges[Math.floor((merges.length - 1) / 2)].mergeMs) / 2 : null;
  const discussed = latestFirst.reduce<WrapPull | null>((best, item) =>
    (item.comments ?? 0) > (best?.comments ?? 0) ? item : best, null);
  return {
    sampled: latestFirst.length, capped, merged: merges.length, medianMergeMs,
    latest: latestFirst[0] ?? null, fastest: merges[0] ?? null, discussed,
  };
}

export const publicPullQuery = (login: string, window: WrapWindow) =>
  `author:${login} is:pr is:public created:${window.firstDay}..${window.lastDay} sort:created-desc`;
