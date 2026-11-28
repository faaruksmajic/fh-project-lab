import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import "./globals.css";


export const metadata: Metadata = {
  title: "FH Project Lab",
  description: "Fakture, ugovori, timesheet i evidencija za FH Project Lab",
  appleWebApp: { title: "FH Project Lab" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="bs">
      <head>
        {/* The latin cut covers most text; preloading it keeps the first paint in the right font. */}
        <link rel="preload" href="/fonts/plus-jakarta-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body className="min-h-screen font-sans">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
