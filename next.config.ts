import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
    
  },
 
};

module.exports = {
  allowedDevOrigins: ['10.105.94.128', '10.194.185.128','10.203.128.128']
}

export default nextConfig;
