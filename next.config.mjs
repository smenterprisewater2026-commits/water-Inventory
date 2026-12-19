/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Keep dynamic routes fresh so client router cache never freezes on stale
    // Server Action/session state during mobile navigation.
    staleTimes: {
      dynamic: 0,
      static: 180,
    },
    optimizePackageImports: [
      "lucide-react",
      "recharts",
      "clsx",
      "tailwind-merge",
    ],
  },
  async rewrites() {
    return [
      {
        source: "/dashboard/:path+",
        destination: "/:path+",
      },
    ];
  },
};

export default nextConfig;
