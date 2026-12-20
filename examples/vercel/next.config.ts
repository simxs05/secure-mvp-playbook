import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./lib/security-headers";

const config: NextConfig = {
  poweredByHeader: false, // don't announce the framework
  reactStrictMode: true,
  // Never ship with these turned on to "make the build pass":
  typescript: { ignoreBuildErrors: false },
  images: { remotePatterns: [{ protocol: "https", hostname: "cdn.example.com" }] }, // exact hosts only
  experimental: { serverActions: { allowedOrigins: ["app.example.com"] } },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default config;
