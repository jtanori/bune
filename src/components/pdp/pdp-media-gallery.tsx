import type { PdpSlotProps } from "@/themes/slot-contracts";

/**
 * Default PDP media gallery. Keeps the current single-letter placeholder; the
 * slot leaves room for image galleries without changing today's output.
 */
export function PdpMediaGalleryFallback({ product }: PdpSlotProps) {
  return <>{product.title.charAt(0)}</>;
}
