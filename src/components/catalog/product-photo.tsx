"use client";

import Image from "next/image";
import { useState } from "react";

interface ProductPhotoProps {
  src?: string | null;
  alt: string;
  sizes: string;
  preload?: boolean;
}

/** Fill a caller-sized, positioned frame. Never substitute another item's artwork. */
export function ProductPhoto({ src, alt, sizes, preload = false }: ProductPhotoProps) {
  const [failed, setFailed] = useState<string>();
  if (src && failed !== src) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        preload={preload}
        onError={() => setFailed(src)}
        className="object-contain"
      />
    );
  }
  return (
    <svg
      data-testid="product-photo-placeholder"
      aria-hidden="true"
      viewBox="0 0 180 148"
      fill="none"
      className="absolute inset-0 h-full w-full text-fg-link"
    >
      <ellipse cx="90" cy="130" rx="60" ry="7" fill="currentColor" opacity=".08" />
      <g stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round">
        <path d="m39 45 51-25 51 25-51 26z" fill="currentColor" fillOpacity=".06" />
        <path d="m39 45 51 26v57l-51-26z" fill="currentColor" fillOpacity=".12" />
        <path d="M141 45 90 71v57l51-26z" fill="currentColor" fillOpacity=".22" />
        <path d="m60 35 51 25v16l10-5V55L70 30z" fill="currentColor" fillOpacity=".45" />
        <path d="m50 89 15 8m-15-2 10 5" strokeLinecap="round" />
      </g>
    </svg>
  );
}
