import type { ReactNode } from "react";
import { Fraunces, Inter } from "next/font/google";
import "./styles/globals.css";

// Two families only: a serif for headings and numbers, a sans for everything else.
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata = {
  title: "TaskPlanner",
  description: "Turn school project briefs into team plans.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`}>
      <body>{children}</body>
    </html>
  );
}
