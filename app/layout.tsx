import type { Metadata } from "next";
import { TooltipProvider } from "jaml-ui";
import "jaml-ui/styles.css";
import "./globals.css";
import { RegisterSW } from "./register-sw";

export const metadata: Metadata = {
  metadataBase: new URL("https://thelongblind.app"),
  title: "The Long Blind — Ante 1 Infinite Highway Balatro Seed & JAML Analyzer",
  description:
    "3D spatial Balatro Ante 1 Gold-Stake PRNG highway, JAML filter runner, and multiplayer desert sandbox.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/favicon.ico",
    apple: "/icons/icon-192.png",
  },
};

export default function RootLayout({
  children,
}: {
  readonly children: React.ReactNode;
}) {
  return (
    <html lang="en" className="j-app" data-theme="dark">
      <body>
        <TooltipProvider>
          {children}
          <RegisterSW />
        </TooltipProvider>
      </body>
    </html>
  );
}
