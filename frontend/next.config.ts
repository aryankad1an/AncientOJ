import type { NextConfig } from "next";
import { API_ORIGIN } from "./lib/origin";

const nextConfig: NextConfig = {
  agentRules: false,
  // a server with only the files it needs, for the container (see Dockerfile)
  output: "standalone",
  // the browser only ever talks to this site, so the session cookie is first-party
  rewrites: async () => [{ source: "/api/:path*", destination: `${API_ORIGIN}/:path*` }],
};

export default nextConfig;
