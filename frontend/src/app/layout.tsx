import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Web Archaeologist — Website Structure Explorer",
  description:
    "Excavate, visualize, and analyze website link topology, headings, and structural anomalies as an interactive network graph.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="dark">
      <body className="bg-[#0B0F19] text-slate-100 antialiased selection:bg-amber-500/30 selection:text-amber-200 overflow-hidden">
        {children}
      </body>
    </html>
  );
}
