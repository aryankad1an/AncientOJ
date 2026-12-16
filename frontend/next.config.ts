import type { NextConfig } from "next";
import { API_ORIGIN } from "./lib/origin";

const nextConfig: NextConfig = {
  agentRules: false,
  // The API may wait ten minutes for a queued submission. Keep the proxy
  // connected through the verdict and the final database write.
  experimental: { proxyTimeout: 630_000, proxyClientMaxBodySize: "12mb" },
  // a server with only the files it needs, for the container (see Dockerfile)
  output: "standalone",
  // the browser only ever talks to this site, so the session cookie is first-party
  rewrites: async () => [{ source: "/api/:path*", destination: `${API_ORIGIN}/:path*` }],
};

export default nextConfig;
