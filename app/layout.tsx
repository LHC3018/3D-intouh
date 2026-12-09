import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Teardown Studio · 产品 3D 拆解可视化",
  description: "全代码生成的产品 3D 拆解交互可视化：点击部件拆解、发光高亮、参数标注与 Agent 图片识别。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
