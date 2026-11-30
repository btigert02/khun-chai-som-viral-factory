import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ไม่ได้ติดตั้ง ESLint ในโปรเจกต์นี้ แต่ TypeScript ยังถูกตรวจเต็มรูปแบบตอน build
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
