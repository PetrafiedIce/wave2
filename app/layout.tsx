import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Wave Dash",
  description: "Endless Wave Mode",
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
