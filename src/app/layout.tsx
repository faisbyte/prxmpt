import "~/styles/globals.css";

import type { Metadata, Viewport } from "next";
import { Archivo, Geist_Mono } from "next/font/google";

import { SiteFooter } from "~/app/_components/ui";
import { TRPCReactProvider } from "~/trpc/react";

export const metadata: Metadata = {
  title: { default: "prxmpt", template: "%s · prxmpt" },
  description:
    "A year of your AI work as one picture: your prompts above the line, your agents below it.",
  // Pages inherit og:title and og:description from their own metadata.
  openGraph: { siteName: "prxmpt" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef0f3" },
    { media: "(prefers-color-scheme: dark)", color: "#101215" },
  ],
};

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
});
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${archivo.variable} ${geistMono.variable}`}>
      <body className="flex min-h-dvh flex-col antialiased">
        <a
          href="#main"
          className="sr-only rounded-md bg-ink px-3 py-2 text-sm text-card focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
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
