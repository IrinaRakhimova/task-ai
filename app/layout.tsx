import type { ReactNode } from "react";

export const metadata = {
  title: "TaskPlanner",
  description: "Turn school project briefs into team plans.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
