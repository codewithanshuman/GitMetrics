export const toolCatalog = {
  repository: {
    title: "Repository analysis",
    description: "Explore code, architecture, activity, contributors, and dependency risk.",
    keywords: "metrics code health architecture security vulnerabilities",
  },
  compare: {
    title: "Repository comparison",
    description: "Compare up to four GitHub repositories side by side.",
    keywords: "versus compare repos",
  },
  pull: {
    title: "Pull request report",
    description: "See changed files, review activity, and risk indicators for a pull request.",
    keywords: "pull request pr review risk files",
  },
  review: {
    title: "Change review",
    description: "Review semantic changes, trace their impact, and see which tests to run.",
    keywords: "semantic diff tests regressions dependency impact",
  },
  profile: {
    title: "GitHub profile",
    description: "Explore a developer’s public repositories and activity.",
    keywords: "developer user contributor activity",
  },
  local: {
    title: "Local code analysis",
    description: "Analyze a ZIP file or folder on your device.",
    keywords: "local zip folder count lines",
  },
} as const;

export type ToolId = keyof typeof toolCatalog;

export function isToolId(value: string): value is ToolId {
  return Object.hasOwn(toolCatalog, value);
}
