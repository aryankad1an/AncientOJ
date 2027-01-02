import type { Metadata } from "next";
import { Archivo, Playfair_Display, Space_Mono } from "next/font/google";
import localFont from "next/font/local";
// before the site's own styles, so they can tune it
import "katex/dist/katex.min.css";
import "./globals.css";
import { Masthead } from "@/components/Masthead";
import { Footer } from "@/components/Footer";
import { KeptPlace } from "@/components/KeptPlace";
import { WindowGuard } from "@/components/WindowGuard";
import { Offline } from "@/components/ui/Offline";
import { SiteTips } from "@/components/ui/SiteTips";
import { Tips } from "@/components/ui/Tip";
import { Toaster } from "@/components/ui/Toast";
import { QueryProvider } from "@/lib/query";
import { SITE } from "@/lib/content";
import { THEME_BOOT } from "@/lib/theme";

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

/** comments in code; fetched only by a page that shows one */
const monoItalic = Space_Mono({
  subsets: ["latin"],
  weight: "400",
  style: "italic",
  variable: "--font-mono-italic",
  display: "swap",
  preload: false,
  // the upright mono stands in until it is here, not a font of another width
  adjustFontFallback: false,
});

/** The & in code: Space Mono draws it like an 8. KaTeX's typewriter face has a plain one, brought to the same width. */
const amp = localFont({
  src: "../node_modules/katex/dist/fonts/KaTeX_Typewriter-Regular.woff2",
  variable: "--font-amp",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "unicode-range", value: "U+26" },
    { prop: "size-adjust", value: "116.57%" },
  ],
});

export const metadata: Metadata = {
  title: SITE.name,
  description: SITE.description,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${brand.variable} ${mono.variable} ${monoItalic.variable} ${amp.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        <QueryProvider>
          <WindowGuard>
            <div className="wrap">
              <Masthead />
              {children}
              <Footer />
            </div>
            <KeptPlace />
            <Offline />
            <Toaster />
            <Tips />
            <SiteTips />
          </WindowGuard>
        </QueryProvider>
      </body>
    </html>
  );
}
