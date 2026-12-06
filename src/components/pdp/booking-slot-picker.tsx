"use client";

import React, { useState, useEffect } from "react";
import { getAvailableBookingSlotsAction, reserveBookingSlotAction } from "@/app/actions/booking";
import { useCart } from "@/providers/cart-provider";

interface BookingSlotPickerProps {
  variantId: string;
  variantName: string;
  productTitle: string;
  priceInCents: number;
  sku?: string;
}

export function BookingSlotPicker({ variantId, variantName, productTitle, priceInCents, sku }: BookingSlotPickerProps) {
  const [slots, setSlots] = useState<Array<{ start: string; end: string }>>([]);
  const [selectedSlot, setSelectedSlot] = useState<{ start: string; end: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [reserving, setReserving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { addItem, openCartDrawer } = useCart();

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      setError(null);
      const now = new Date();
      const end = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
      const res = await getAvailableBookingSlotsAction(variantId, now.toISOString(), end.toISOString());
      if (mounted) {
        if (res.success) {
          setSlots(res.slots);
        } else {
          setError(res.error || "Failed to load slots");
        }
        setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [variantId]);

  const handleSelectSlot = (slot: { start: string; end: string }) => {
    setSelectedSlot(slot);
    setError(null);
  };

  const handleBookNow = async () => {
    if (!selectedSlot) return;
    setReserving(true);
    setError(null);

    const fd = new FormData();
    fd.append("variantId", variantId);
    fd.append("start", selectedSlot.start);
    fd.append("end", selectedSlot.end);

    const res = await reserveBookingSlotAction(fd);
    if (!res.success) {
      setError(res.error || "Could not reserve slot.");
      setReserving(false);
      return;
    }

    // Add item to cart with booking session reference
    await addItem({
      variantId,
      title: productTitle,
      variantName,
      sku: sku ?? variantId,
      unitPriceInCents: priceInCents,
      quantity: 1,
    });

    setReserving(false);
    openCartDrawer();
  };

  return (
    <div className="rounded-card border border-border-default/60 bg-surface-card p-5 mt-6">
      <h3 className="text-base font-semibold text-fg-default">Select Session Time</h3>
      <p className="text-xs text-fg-muted mt-1">Times displayed in UTC</p>

      {loading && <p className="text-sm text-fg-muted py-6">Loading available slots...</p>}
      {error && <p className="text-sm text-status-error py-2">{error}</p>}

      {!loading && slots.length === 0 && (
        <p className="text-sm text-fg-muted py-4">No available sessions in the next 14 days.</p>
      )}

      {!loading && slots.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-4 max-h-56 overflow-y-auto p-1">
          {slots.map((s) => {
            const date = new Date(s.start);
            const timeStr = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
            const dateStr = date.toLocaleDateString([], { month: "short", day: "numeric", timeZone: "UTC" });
            const isSelected = selectedSlot?.start === s.start;

            return (
              <button
                key={s.start}
                type="button"
                onClick={() => handleSelectSlot(s)}
                className={`flex flex-col items-center justify-center p-2.5 rounded-control border text-xs transition-colors ${
                  isSelected
                    ? "border-brand-primary bg-brand-primary/10 text-brand-primary font-medium"
                    : "border-border-default hover:bg-surface-muted/30 text-fg-default"
                }`}
              >
                <span>{dateStr}</span>
                <span className="font-semibold text-sm">{timeStr}</span>
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        disabled={!selectedSlot || reserving}
        onClick={handleBookNow}
        className="mt-5 w-full rounded-pill bg-brand-primary text-fg-on-brand py-3 text-sm font-medium hover:bg-brand-primary-hover disabled:opacity-50 transition-colors"
      >
        {reserving ? "Holding Slot..." : "Reserve & Add to Cart"}
      </button>
    </div>
  );
}
