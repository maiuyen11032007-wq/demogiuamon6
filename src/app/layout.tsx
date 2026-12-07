import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DA301 Đề 01 — Chẩn đoán Biên lợi nhuận Bán lẻ Công nghệ",
  description: "AI Data Engineering & Margin Diagnostic Agent (Minh Quang Tech Retail)",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
