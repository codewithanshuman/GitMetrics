import { repository } from "./git";
import { compareSnapshots } from "./compare";

export interface ReviewOptions {
  cwd: string;
  base: string;
  head?: string;
}

export function reviewChanges({ cwd, base, head }: ReviewOptions) {
  const repo = repository(cwd);
  const baseCommit = repo.revision(base);
  const headCommit = head === undefined ? undefined : repo.revision(head);
  const changedFiles = repo.changed(baseCommit, headCommit);
  return compareSnapshots(repo.snapshot(baseCommit), repo.snapshot(headCommit), changedFiles, {
    base: baseCommit, head: headCommit ?? "working-tree",
  });
}
