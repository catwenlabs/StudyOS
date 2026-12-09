import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@studyos/protocol"],
  async rewrites() {
    const base = (
      process.env.API_PROXY_TARGET || "http://127.0.0.1:4000"
    ).replace(/\/+$/, "");
    return [
      {
        source: "/api/v1/:path*",
        destination: `${base}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
