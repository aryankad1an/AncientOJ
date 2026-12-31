import type { NextConfig } from "next";
import { API_ORIGIN } from "./lib/origin";

const nextConfig: NextConfig = {
  agentRules: false,
  // the API answers at once, or once Labs has, which it gives 30 seconds
  experimental: { proxyTimeout: 60_000, proxyClientMaxBodySize: "12mb" },
  // no page uses the image resizer, which anybody could otherwise keep busy
  images: { unoptimized: true },
  poweredByHeader: false,
  // a server with only the files it needs, for the container (see Dockerfile)
  output: "standalone",
  // the browser only ever talks to this site, so the session cookie is first-party
  rewrites: async () => [{ source: "/api/:path*", destination: `${API_ORIGIN}/:path*` }],
};

export default nextConfig;
