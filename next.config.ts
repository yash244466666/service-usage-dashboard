import type { NextConfig } from "next";

const isGitHubPages = process.env.GITHUB_PAGES === "true";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Don't generate an AGENTS.md file during dev/build.
  agentRules: false,
  ...(isGitHubPages
    ? {
        output: "export" as const,
        basePath: "/service-usage-dashboard",
        trailingSlash: true,
        typescript: { tsconfigPath: "tsconfig.pages.json" },
      }
    : {}),
};

export default nextConfig;
