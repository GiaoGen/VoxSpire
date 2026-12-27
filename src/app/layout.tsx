import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "言灵之树 VoxSpire",
  description: "开口即开火的语音驱动密林像素肉鸽游戏",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
