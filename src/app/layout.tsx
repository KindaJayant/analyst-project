import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "ResearchAgent — Autonomous Market Intelligence",
  description:
    "Inspect a market quote and a generated six-section company brief.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`font-sans antialiased text-white bg-black`}>
        {children}
      </body>
    </html>
  );
}
