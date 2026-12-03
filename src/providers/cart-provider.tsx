"use client";

import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { addToCartAction, updateCartItemAction, removeCartItemAction } from "@/app/actions/commerce";

export interface CartItem {
  id: string;
  variantId: string;
  title: string;
  variantName: string;
  sku: string;
  unitPriceInCents: number;
  quantity: number;
}

export interface AddCartItemInput {
  variantId: string;
  title: string;
  variantName: string;
  sku: string;
  unitPriceInCents: number;
  quantity: number;
}

interface CartContextType {
  items: CartItem[];
  itemCount: number;
  subtotalInCents: number;
  isCartDrawerOpen: boolean;
  isUpdating: boolean;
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

  const openCartDrawer = useCallback(() => setIsCartDrawerOpen(true), []);
  const closeCartDrawer = useCallback(() => setIsCartDrawerOpen(false), []);

  const addItem = async (input: AddCartItemInput) => {
    setIsUpdating(true);
    try {
      const formData = new FormData();
      formData.append("variantId", input.variantId);
      formData.append("quantity", input.quantity.toString());
      await addToCartAction(formData);

      const existingIndex = items.findIndex((i) => i.variantId === input.variantId);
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
            id: input.variantId,
            variantId: input.variantId,
            title: input.title,
            variantName: input.variantName,
            sku: input.sku,
            unitPriceInCents: input.unitPriceInCents,
            quantity: input.quantity,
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
  const subtotalInCents = items.reduce((sum, item) => sum + item.unitPriceInCents * item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        itemCount,
        subtotalInCents,
        isCartDrawerOpen,
        isUpdating,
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
