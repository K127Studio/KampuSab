import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
