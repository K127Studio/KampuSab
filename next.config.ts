import type { NextConfig } from "next";
import { BASE_PATH } from "./src/lib/site";

const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  // Temporary, because the root of the domain will have a site of its own.
  redirects: async () => [{ source: "/", destination: BASE_PATH, basePath: false, permanent: false }],
  // The pictures are small WebP files already.
  images: { unoptimized: true },
  // The text of a subtitle track can be a few megabytes. The video is never sent.
  experimental: { serverActions: { bodySizeLimit: "9mb" } },
  // In development Next.js prints what is sent to server actions, and that includes Gemini keys.
  logging: { serverFunctions: false },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
