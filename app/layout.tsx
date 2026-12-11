import type { Metadata } from "next";
import { Noto_Sans_Thai } from "next/font/google";
import { MobileHeader, Sidebar } from "@/components/app-nav";
import { AppTour } from "@/components/onboarding/app-tour";
import { Providers } from "@/components/providers";
import "./globals.css";

const thai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  variable: "--font-thai",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Khun Chai Som Viral Factory | โรงงานผลิตคลิปไวรัลคุณชายส้ม",
  description: "กวาดคลิปไวรัล IG → แปลงบทเป็นคุณชายส้มด้วย Gemini → เจนใน Google Flow → ตั้งเวลาโพสต์ Facebook Reels อัตโนมัติ",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <body className={`${thai.variable} font-sans`}>
        <Providers>
          <div className="flex min-h-dvh">
            <Sidebar />
            <div className="flex min-w-0 flex-1 flex-col">
              <MobileHeader />
              <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-8 md:py-8">
                <AppTour />
                {children}
              </main>
            </div>
          </div>
        </Providers>
      </body>
    </html>
  );
}
