import "~/styles/globals.css";

import type { Metadata, Viewport } from "next";
import { Red_Hat_Mono, Schibsted_Grotesk } from "next/font/google";

import { SiteFooter } from "~/app/_components/ui";
import { TRPCReactProvider } from "~/trpc/react";

export const metadata: Metadata = {
  title: { default: "prxmpt", template: "%s · prxmpt" },
  description:
    "A year of your AI work running down one line: your prompts on the left, your agents' minutes on the right.",
  // Pages inherit og:title and og:description from their own metadata.
  openGraph: { siteName: "prxmpt" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

const schibsted = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--font-schibsted",
});
const redHatMono = Red_Hat_Mono({
  subsets: ["latin"],
  variable: "--font-red-hat-mono",
});

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${schibsted.variable} ${redHatMono.variable}`}>
      <body className="flex min-h-dvh flex-col antialiased">
        <a
          href="#main"
          className="sr-only bg-ink px-3 py-2 text-sm text-page focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
        >
          Skip to content
        </a>
        <TRPCReactProvider>
          <div className="flex-1">{children}</div>
          <SiteFooter />
        </TRPCReactProvider>
      </body>
    </html>
  );
}
