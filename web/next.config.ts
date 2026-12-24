import type { NextConfig } from "next";

// A static export. Java serves these files from the same origin as /api/v1/customer, so the browser
// keeps the existing cookies, exact Origin check, CSRF proof and Content-Security-Policy unchanged.
// There is no Node server, proxy or server-side code at run time.
const config: NextConfig = {
  output: "export",
  basePath: "/preview",
  trailingSlash: false,
  reactStrictMode: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  images: { unoptimized: true },
  // Bundle these instead of linking them from node_modules during prerendering: exFAT drives (this
  // SSD) cannot hold the folder junctions Turbopack would otherwise create.
  transpilePackages: ["qrcode-generator", "jsqr"],
};
// Turbopack writes one small inline bootstrap script per page. scripts/externalize-inline.mjs moves
// it into a same-origin file after the build, so script-src 'self' needs no hash or 'unsafe-inline'.

export default config;
