import React from "react";
import Link from "next/link";
import { storeConfig } from "@/config/store.config";

interface BrandLogoProps {
  locale: string;
  className?: string;
}

/**
 * Extensible Brand Logo component.
 * Replace the SVG/badge below with your custom logo image or SVG mark.
 */
export function BrandLogo({ locale, className = "" }: BrandLogoProps) {
  return (
    <Link href={`/${locale}`} className={`inline-flex items-center gap-2.5 group ${className}`}>
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-sm font-bold text-white shadow-sm transition-transform group-hover:scale-105">
        {storeConfig.brand.name.charAt(0)}
      </span>
      <div className="flex flex-col">
        <span className="text-base font-bold leading-none tracking-tight text-zinc-900">
          {storeConfig.brand.name}
        </span>
        <span className="mt-0.5 hidden text-[10px] font-medium text-zinc-500 sm:inline">
          EST. 2025
        </span>
      </div>
    </Link>
  );
}
