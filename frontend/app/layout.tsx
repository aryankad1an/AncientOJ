import type { Metadata } from "next";
import { Archivo, Playfair_Display, Space_Mono } from "next/font/google";
// before the site's own styles, so they can tune it
import "katex/dist/katex.min.css";
import "./globals.css";
import { Masthead } from "@/components/Masthead";
import { Footer } from "@/components/Footer";
import { WindowGuard } from "@/components/WindowGuard";
import { ThemeProvider, THEME_BOOT } from "@/components/ThemeProvider";
import { SiteTips } from "@/components/ui/SiteTips";
import { Tips } from "@/components/ui/Tip";
import { Toaster } from "@/components/ui/Toast";
import { QueryProvider } from "@/lib/query";
import { SITE } from "@/lib/content";

/** one variable file serves every weight the styles ask for, 600 included */
const sans = Archivo({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-sans",
  display: "swap",
});

/** one display serif, used by the wordmark and by entry titles */
const brand = Playfair_Display({
  subsets: ["latin"],
  // variable, not ["400", "500"]: Google serves those as /l/font?…&… URLs, which Turbopack cannot parse
  weight: "variable",
  variable: "--font-brand",
  display: "swap",
});

const mono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: SITE.name,
  description: SITE.description,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${brand.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        <ThemeProvider>
          <QueryProvider>
            <WindowGuard>
              <div className="wrap">
                <Masthead />
                {children}
                <Footer />
              </div>
              <Toaster />
              <Tips />
              <SiteTips />
            </WindowGuard>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
