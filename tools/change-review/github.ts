import { API, RateLimitError, client } from "../../src/core/github";
import type { ReviewJob } from "../../src/worker/review.worker";
import { sourceFile } from "./snapshot";

export type ReviewInput =
  | { kind: "refs"; repo: string; base: string; head: string }
  | { kind: "pull"; repo: string; number: string };

const repoName = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/;
const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export function parseReviewInput(repository: string, base: string, head: string): ReviewInput {
  const input = repository.trim().replace(/^https?:\/\/(?:www\.)?github\.com\//i, "").replace(/\/$/, "");
  const pull = /^([^/]+\/[^/]+)\/pull\/([1-9]\d*)(?:[/?#].*)?$/.exec(input);
  if (pull && repoName.test(pull[1])) return { kind: "pull", repo: pull[1], number: pull[2] };
  const repo = input.replace(/\.git$/, "");
  if (!repoName.test(repo) || repo.split("/").some(part => part === "." || part === "..")) {
    throw new Error("Enter a GitHub repository as owner/repo or paste a GitHub pull request URL.");
  }
  if (!base.trim() || !head.trim()) throw new Error("Enter a base and head branch, tag, or commit.");
  return { kind: "refs", repo, base: base.trim(), head: head.trim() };
}

interface Commit { sha: string; commit: { tree: { sha: string } } }
interface TreeEntry { path: string; mode: string; type: string; sha: string; size?: number }
interface Version { commit: Commit; repository: string; private: boolean }

export async function loadReviewJob(
  input: ReviewInput, token: string, signal: AbortSignal, progress: (message: string) => void,
): Promise<ReviewJob> {
  const gh = client(token, signal);
  const repo = "/repos/" + encodePath(input.repo);
  async function get<T>(path: string, description: string): Promise<T> {
    const response = await gh.api(path);
    if (gh.limited(response)) throw new RateLimitError(Number(response.headers.get("x-ratelimit-reset")));
    if (!response.ok) throw new Error(`${description} couldn’t be read from GitHub (HTTP ${response.status}).`);
    return response.json() as Promise<T>;
  }

  progress("Resolving Git commits…");
  const metadata = await get<{ private: boolean }>(repo, "Repository");
  let base: Version;
  let head: Version;
  if (input.kind === "pull") {
    const pr = await get<{
      base: { sha: string };
      head: { sha: string; repo: null | { full_name: string; private: boolean } };
    }>(`${repo}/pulls/${input.number}`, "Pull request");
    const headRepo = pr.head.repo?.full_name ?? input.repo;
    const [range, tip] = await Promise.all([
      get<{ merge_base_commit: Commit }>(`${repo}/compare/${encodeURIComponent(pr.base.sha)}...${encodeURIComponent(pr.head.sha)}?per_page=1`, "Pull request merge base"),
      get<Commit>(`/repos/${encodePath(headRepo)}/commits/${encodeURIComponent(pr.head.sha)}`, "Pull request head"),
    ]);
    base = { commit: range.merge_base_commit, repository: input.repo, private: metadata.private };
    head = { commit: tip, repository: headRepo, private: pr.head.repo?.private ?? metadata.private };
  } else {
    const commits = await Promise.all([input.base, input.head].map(ref =>
      get<Commit>(`${repo}/commits/${encodeURIComponent(ref)}`, `Commit for ${ref}`)));
    [base, head] = commits.map(commit => ({ commit, repository: input.repo, private: metadata.private }));
  }

  async function tree(version: Version) {
    const result = await get<{ truncated: boolean; tree: TreeEntry[] }>(
      `/repos/${encodePath(version.repository)}/git/trees/${version.commit.commit.tree.sha}?recursive=1`, "Git tree",
    );
    if (result.truncated) throw new Error("GitHub returned an incomplete file tree. Use the CLI in a local checkout for this repository.");
    return new Map(result.tree.filter(file => file.type !== "tree").map(file => [file.path, file]));
  }

  progress("Comparing file trees…");
  const [oldTree, newTree] = await Promise.all([tree(base), tree(head)]);
  const changes = [...new Set([...oldTree.keys(), ...newTree.keys()])].filter(path => {
    const a = oldTree.get(path);
    const b = newTree.get(path);
    return a?.sha !== b?.sha || a?.mode !== b?.mode;
  }).sort();
  const baseSources = new Map<string, string>();
  const headSources = new Map<string, string>();
  const blobs = new Map<string, { file: TreeEntry; version: Version; outputs: Map<string, string>[] }>();
  if (changes.length) {
    for (const [entries, version, output] of [[oldTree, base, baseSources], [newTree, head, headSources]] as const) {
      for (const file of entries.values()) {
        if (!sourceFile.test(file.path) || !/^100(?:644|755)$/.test(file.mode)) continue;
        const key = file.sha + ":" + file.path;
        const existing = blobs.get(key);
        if (existing) existing.outputs.push(output);
        else blobs.set(key, { file, version, outputs: [output] });
      }
    }
  }
  const downloads = [...blobs.values()];
  if (downloads.length > 2000 || downloads.some(({ file }) => (file.size ?? Infinity) > 1024 * 1024) ||
    downloads.reduce((bytes, { file }) => bytes + (file.size ?? Infinity), 0) > 24 * 1024 * 1024) {
    throw new Error("This comparison exceeds the browser’s source limits (2,000 files, 24 MiB total, 1 MiB per file). Use the CLI in a local checkout.");
  }

  let cursor = 0;
  let complete = 0;
  const downloadsSignal = new AbortController();
  const readSignal = AbortSignal.any([signal, downloadsSignal.signal]);
  const blobClient = client(token, readSignal);
  async function download() {
    while (cursor < downloads.length) {
      readSignal.throwIfAborted();
      const { file, version, outputs } = downloads[cursor++];
      const response = version.private
        ? await blobClient.api(`/repos/${encodePath(version.repository)}/git/blobs/${file.sha}`, "application/vnd.github.raw+json")
        : await fetch(`${API.raw}/${encodePath(version.repository)}/${version.commit.sha}/${encodePath(file.path)}`, { signal: readSignal });
      if (blobClient.limited(response)) throw new RateLimitError(Number(response.headers.get("x-ratelimit-reset")));
      if (!response.ok) throw new Error(`Couldn’t read ${file.path} from GitHub (HTTP ${response.status}).`);
      const text = await response.text();
      for (const output of outputs) output.set(file.path, text);
      complete++;
      progress(`Reading source files · ${complete} / ${downloads.length}`);
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(8, downloads.length) }, download));
  } finally {
    downloadsSignal.abort();
  }
  return {
    base: { files: [...oldTree.keys()], sources: baseSources },
    head: { files: [...newTree.keys()], sources: headSources },
    changes, comparison: { base: base.commit.sha, head: head.commit.sha },
  };
}
