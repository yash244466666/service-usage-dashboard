import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Don't generate an AGENTS.md file during dev/build.
  agentRules: false,
};

export default nextConfig;
