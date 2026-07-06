import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fully client-side app → static export (deploy as static site on Vercel).
  // `next dev` ignores this; it only shapes `next build` output (out/).
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
