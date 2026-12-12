import "./globals.css";
import "../themes/generated/themes.css";
import { brandConfig } from "@/config/brand";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: brandConfig.name,
  description: brandConfig.tagline,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
