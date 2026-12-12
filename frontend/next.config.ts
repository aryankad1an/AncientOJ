import type { NextConfig } from "next";
import { API_ORIGIN } from "./lib/origin";

const nextConfig: NextConfig = {
  // the browser only ever talks to this site, so the session cookie is first-party
  rewrites: async () => [{ source: "/api/:path*", destination: `${API_ORIGIN}/:path*` }],
};

export default nextConfig;
