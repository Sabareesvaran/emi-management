import type { NextConfig } from "next";

/** GitHub Pages: the site is built as plain files (`out/`) and served under /<repository name>.
    Set by the GitHub workflow only (see .github/workflows/pages.yml); local `next dev` is unaffected. */
const pages = process.env.GITHUB_PAGES === "true";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  allowedDevOrigins: ["10.105.94.128", "10.194.185.128", "10.203.128.128"],
  ...(pages ? { output: "export" as const, basePath, images: { unoptimized: true } } : {}),
};

export default nextConfig;
