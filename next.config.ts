import type { NextConfig } from "next";

// Browser security headers on every page and API answer.
// - Only belmazad.com's own pages may show this site in a frame (stops "clickjacking" by other sites).
// - Browsers must not guess file types, send full addresses to other sites, or offer camera / mic / location.
// - HTTPS only for a year (HSTS). No includeSubDomains: other belmazad.com subdomains are not ours to decide.
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self' https://belmazad.com https://*.belmazad.com" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  // Self-contained server in .next/standalone (only the files it needs) for the Docker image on Azure Container
  // Apps. Only the Dockerfile turns it on (NEXT_OUTPUT=standalone): on Windows it needs symlink rights most PCs
  // don't have, and Vercel doesn't need it.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
