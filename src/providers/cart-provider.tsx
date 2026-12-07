"use client";

import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { addToCartAction, updateCartItemAction, removeCartItemAction } from "@/app/actions/commerce";
import { stableSelectionsKey } from "@/modules/catalog/customizations";
import type { SelectedOptionsInput } from "@/modules/catalog/types";

/** Cosmetic per-line customization summaries for the drawer (ISS-115). */
export interface CartItemOptionSummary {
  name: string;
  label: string;
  priceDeltaInCents: number;
}

export interface CartItem {
  id: string;
  variantId: string;
  title: string;
  variantName: string;
  sku: string;
  unitPriceInCents: number;
  quantity: number;
  /** Option-id -> reference selections sent to the server action (ISS-115). */
  selectedOptions?: SelectedOptionsInput;
  /** Display-only summaries resolved on the PDP from server definitions. */
  optionSummaries?: CartItemOptionSummary[];
  /** Sum of per-unit deltas behind optionSummaries (display-only). */
  optionsDeltaInCents?: number;
}

export interface AddCartItemInput {
  variantId: string;
  title: string;
  variantName: string;
  sku: string;
  unitPriceInCents: number;
  quantity: number;
  selectedOptions?: SelectedOptionsInput;
  optionSummaries?: CartItemOptionSummary[];
  optionsDeltaInCents?: number;
}

interface CartContextType {
  items: CartItem[];
  itemCount: number;
  subtotalInCents: number;
  isCartDrawerOpen: boolean;
  isUpdating: boolean;
  drawerReturnFocusRef: React.MutableRefObject<HTMLElement | null>;
  openCartDrawer: () => void;
  closeCartDrawer: () => void;
  addItem: (input: AddCartItemInput) => Promise<void>;
  updateItem: (cartItemId: string, quantity: number) => Promise<void>;
  removeItem: (cartItemId: string) => Promise<void>;
  clearCart: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);
const STORAGE_KEY = "commerce_drawer_cart_v1";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [items, setItems] = useState<CartItem[]>([]);
  const drawerReturnFocusRef = React.useRef<HTMLElement | null>(null);

  const captureDrawerReturnFocus = useCallback(() => {
    if (typeof document === "undefined") return;
    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement && activeElement !== document.body) {
      drawerReturnFocusRef.current = activeElement;
    }
  }, []);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        setItems(JSON.parse(saved));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const persistItems = (next: CartItem[]) => {
    setItems(next);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const openCartDrawer = useCallback(() => {
    captureDrawerReturnFocus();
    setIsCartDrawerOpen(true);
  }, [captureDrawerReturnFocus]);
  const closeCartDrawer = useCallback(() => setIsCartDrawerOpen(false), []);

  const addItem = async (input: AddCartItemInput) => {
    captureDrawerReturnFocus();
    setIsUpdating(true);
    try {
      const formData = new FormData();
      formData.append("variantId", input.variantId);
      formData.append("quantity", input.quantity.toString());
      formData.append(
        "selectedOptions",
        JSON.stringify(input.selectedOptions ?? {})
      );
      await addToCartAction(formData);

      // Drawer lines merge on variant + identical customization selections
      // (ISS-115), mirroring the server-side cart line rules.
      const inputKey = stableSelectionsKey(input.selectedOptions ?? {});
      const existingIndex = items.findIndex(
        (i) => i.variantId === input.variantId && stableSelectionsKey(i.selectedOptions ?? {}) === inputKey
      );
      if (existingIndex > -1) {
        const next = [...items];
        const current = next[existingIndex];
        if (current) {
          next[existingIndex] = { ...current, quantity: current.quantity + input.quantity };
          persistItems(next);
        }
      } else {
        persistItems([
          ...items,
          {
            // Composite id keeps drawer lines unique when the same variant
            // appears with different customization selections (ISS-115).
            id: `${input.variantId}::${inputKey}`,
            variantId: input.variantId,
            title: input.title,
            variantName: input.variantName,
            sku: input.sku,
            unitPriceInCents: input.unitPriceInCents,
            quantity: input.quantity,
            selectedOptions: input.selectedOptions ?? {},
            optionSummaries: input.optionSummaries ?? [],
            optionsDeltaInCents: input.optionsDeltaInCents ?? 0,
          },
        ]);
      }

      setIsCartDrawerOpen(true);
      router.refresh();
    } finally {
      setIsUpdating(false);
    }
  };

  const updateItem = async (cartItemId: string, quantity: number) => {
    if (quantity <= 0) {
      await removeItem(cartItemId);
      return;
    }
    setIsUpdating(true);
    try {
      const next = items.map((item) => (item.id === cartItemId ? { ...item, quantity } : item));
      persistItems(next);

      const formData = new FormData();
      formData.append("itemId", cartItemId);
      formData.append("cartItemId", cartItemId);
      formData.append("quantity", quantity.toString());
      await updateCartItemAction(formData).catch(() => {});
      router.refresh();
    } finally {
      setIsUpdating(false);
    }
  };

  const removeItem = async (cartItemId: string) => {
    setIsUpdating(true);
    try {
      const next = items.filter((item) => item.id !== cartItemId);
      persistItems(next);

      const formData = new FormData();
      formData.append("itemId", cartItemId);
      formData.append("cartItemId", cartItemId);
      await removeCartItemAction(formData).catch(() => {});
      router.refresh();
    } finally {
      setIsUpdating(false);
    }
  };

  const clearCart = useCallback(() => {
    setItems([]);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotalInCents = items.reduce(
    (sum, item) => sum + (item.unitPriceInCents + (item.optionsDeltaInCents ?? 0)) * item.quantity,
    0
  );

  return (
    <CartContext.Provider
      value={{
        items,
        itemCount,
        subtotalInCents,
        isCartDrawerOpen,
        isUpdating,
        drawerReturnFocusRef,
        openCartDrawer,
        closeCartDrawer,
        addItem,
        updateItem,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
