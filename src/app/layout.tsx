import type { Metadata } from "next";
import "./globals.css";

const SITE_TITLE =
  "VoxSpire — Speak to Strike | Voice-Driven Pixel Roguelite";
const SITE_DESCRIPTION =
  "Talk fast, think sharp, and survive the forest horde. A voice-powered pixel roguelite with Hot Take Arena debates and ADHD Mind-Drift runs.";

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: "VoxSpire",
  keywords: [
    "VoxSpire",
    "voice-driven game",
    "pixel roguelite",
    "speech roguelite",
    "Hot Take Arena",
    "ADHD Mind-Drift",
    "voice combat",
  ],
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    siteName: "VoxSpire",
    type: "website",
    locale: "en_US",
    alternateLocale: ["zh_CN"],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
