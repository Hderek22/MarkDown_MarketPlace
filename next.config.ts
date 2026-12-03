import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hedera SDK uses Node-only features (gRPC); load it with plain Node require, not the bundler.
  serverExternalPackages: ["@hiero-ledger/sdk", "@hashgraph/hedera-agent-kit", "@hashgraph/hedera-agent-kit-ai-sdk"],
  cacheComponents: true,
  partialPrefetching: true,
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
