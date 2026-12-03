"use client";

import { useEffect } from "react";
import { useCart } from "@/providers/cart-provider";

export default function ClearCartOnMount() {
  const { clearCart } = useCart();

  useEffect(() => {
    clearCart();
  }, [clearCart]);

  return null;
}
