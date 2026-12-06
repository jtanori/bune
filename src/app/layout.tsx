import "./globals.css";
import "../themes/generated/themes.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Commerce Starter",
  description: "Production-ready single store modular monolith",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
