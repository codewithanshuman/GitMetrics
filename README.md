# GitMetrics

Repository intelligence that runs in your browser. Give it a GitHub repo, a pull request, a user, or a local folder, and it reports what's inside and how healthy it is. Analysis needs no server and no sign-in. An optional global leaderboard lets developers sign in with GitHub and compete.

Built with React, TypeScript and Vite. Counting runs in a Web Worker, so large repositories don't freeze the page.

## What it does

- **The brief:** a plain-English summary of the repository, with a projection for the next quarter.
- **Line counts:** code, comments and blanks across 50+ languages, read from the source.
- **Health score:** an A–F grade from six dimensions. Dimensions without data drop out instead of scoring zero, and every input is shown.
- **Architecture map:** an interactive graph of internal imports, with circular dependencies, hub files and top external modules.
- **Source scan:** finds likely secrets, risky calls and TODO debt. Secret values are masked everywhere in the app.
- **Vulnerability scan:** checks dependency versions against [OSV.dev](https://osv.dev), preferring exact versions from lock files.
- **Dependency freshness:** compares manifests with the npm and PyPI registries.
- **Deep scan:** churn hotspots, change coupling and folder ownership from recent commits.
- **File inspector:** select any file to see its source, imports and importers.
- **File queries:** filter with `lang:python lines:>200 test:false src/`. Fields are `lang`, `path`, `lines`, `code`, `branches`, `todo`, `imports` and `test`.
- **Pull request review:** paste a PR link for a risk score and review notes.
- **Flow and people:** merge and close times, backlog age, bus factor and per-author history.
- **Compare and profiles:** put up to four repos side by side, or view a whole user or organization.
- **Repository leaderboard:** every report ranks its authors by XP, lines written, commits, recent activity and net lines, with a podium, levels and badges.
- **Global leaderboard:** sign in with GitHub to get a level, XP and 13 badges from a year of real activity, and rank against everyone by XP, lines written, commits, this week, streak or stars. Scores are computed on a server, so they can't be faked. See [LEADERBOARD.md](LEADERBOARD.md) to set it up.
- **Player cards:** each player has a page with badges, head-to-head comparison and a shareable SVG card.
- **Watchlist:** follow repositories and see their health over time. This stays in your browser.
- **Exports:** PDF, share image, README card, Markdown, JSON, CSV, cloc-style CSV and SVG badges.

Press `Ctrl K` for the command palette, `/` to search and the number keys to switch sections. Reports have shareable URLs, such as `#pallets/flask~risk`.

## Run it

Needs Node 20 or later.

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:4173. To publish, turn on GitHub Pages with **GitHub Actions** as the source, and every push to `main` deploys through [.github/workflows/pages.yml](.github/workflows/pages.yml).

### API limits

Without a token, GitHub allows 60 API requests an hour, and one report uses about 20. Reading files from public repos doesn't count against that limit. Add a token in Settings for 5,000 requests an hour and for private repositories. The token goes only to GitHub, and stays in your browser only if you tick the box.

## Command line

```bash
npm run cli -- . --markdown
```

```bash
npm run cli -- pallets/flask --json
```

Options: `--json`, `--markdown`, `--csv`, `--diff <folder>` and `--all`.

## Pull request comments

Copy [github-action/tally-pr.yml](github-action/tally-pr.yml) to `.github/workflows/` to post the line-count change on every pull request.

## How accuracy works

- Counting is line-based and follows each language's comment syntax. It doesn't fully parse code.
- The architecture map reads import statements. It can't see imports built at runtime, or path aliases such as `@/components`.
- The source scan uses patterns, so it can miss things and can flag false positives.
- The health score, risk scores, forecast and COCOMO cost are heuristics for guiding a review, not verdicts.
- Flow figures use GitHub's 100 most recently updated items, so they're a sample of recent work.
- Scanning a version taken from a range such as `^1.2.3` uses the lowest allowed version. Commit a lock file for exact results.

## Development

```bash
npm test
```

```bash
npm run build
```

| Path | Purpose |
|---|---|
| `src/core/` | Framework-free logic: counting, scanning, graph, metrics and API access |
| `src/worker/` | Background counting |
| `src/app/` | App shell, routing and report loading |
| `src/pages/` | Screens and report sections |
| `src/ui/` | Charts and shared components |
| `cli/` | Command line tool, which shares `src/core` |
| `supabase/` | Leaderboard database schema, scoring function and shared scoring rules |
| `tests/` | Vitest suite |

## Developer tools

Open **Tools** in the app or visit `/#tools` to find repository analysis,
repository comparison, pull request reports, change review, GitHub profiles,
and local code analysis. The hub also contains 134 browser utilities for
data formats, writing, encoding, networking, math, and coursework. Search or
filter by category and save frequently used tools. Each utility has a runnable
example and copy or download controls. Structured JSON results support an
expandable tree view. Compare JSON documents to create a JSON Patch, or
verify checksums on local files up to 32 MiB. Utility inputs run locally in a worker
and are cleared when you leave the tool. GitMetrics analysis tools still use
GitHub for remote repositories.
Run `npm run tools -- --help` for command-line change review or
`npm run cli -- --help` for code counting.

### Change review

Open **Tools** in the web app or visit `/#tools/review`. Paste a GitHub pull
request URL to review its merge base against its head, or enter a repository
and two branches, tags, or commit SHAs. The report can be downloaded as JSON.
GitHub source is analyzed in the browser. For a private repository, use a
GitHub token with read access in Settings. For comparisons exceeding the
browser’s source limits, use the CLI on a local checkout.

Review staged, unstaged, and new non-ignored files against `HEAD`, or supply two
Git refs to review a committed change. For a pull request, use the merge base as
`--base` if you want to exclude changes made independently on the target branch.

```bash
npm run tools -- review
npm run --silent tools -- review --base "$(git merge-base origin/main HEAD)" --head HEAD --json
```

Pass `--cwd <path>` to review another local checkout. The report groups
TypeScript and JavaScript edits by declaration, shows the changed code, and
flags likely compatibility regressions such as a removed export or an added
required parameter. It traces dependent modules through relative imports,
re-exports, and literal `require()` and `import()` calls in both snapshots.
It also lists declarations that reference imported names where those names can
be traced syntactically.

The test recommendation uses traced dependencies and conventional test paths.
It recommends the full suite for unsupported file changes, removed tests, or
source changes with no traced tests. The tool reports tests without executing
them. Its static analysis can miss behavior changes, path aliases, computed
imports, and runtime dependencies. Treat the report as review evidence and use
the repository's type checker and test runner for verification.

## GitHub Wrap

Open **Wrap** or visit `/#wrap` for a year-end recap. The current year's Wrap
opens December 1 UTC and updates through December 31. Past years remain
available. Enter a GitHub username or use the Wrap link on a profile.

In **Momentum**, select a quarter or month to find your busiest seven days and
longest streak. **Collaboration** links to the public pull requests behind
your highlights and shows median time to merge for the displayed sample.
**Projects** ranks the repositories where you were active. **Year over year**
compares monthly contributions and active days through the same calendar date.

Public mode starts with indexed commits, pull requests and issues. For busy
accounts with incomplete event dates, rhythm and momentum use the GitHub
public profile calendar when available. This calendar can include anonymous
private contribution counts shared by its owner. The public calendar endpoint
runs on Vercel and in local Vite dev and preview servers. Static-only hosting
can still use public search and connected calendars.

Select **Contribution calendar** to use the GitHub token from Settings for
calendar totals, reviews, and last year's comparison. Private repository names
are excluded from project and pull request highlights. The share chapter
exports a square or story-size PNG from the displayed data. Shared links
always open the public recap for the selected username and year.
