import React, { type ReactNode } from "react";
import type { CommerceScreenName } from "@/themes/screen-contracts";
import { CheckoutTemplate } from "./checkout-template";
import { LegalTemplate } from "./legal-template";
import { StorefrontTemplate } from "./storefront-template";

export type CommerceScreenFallback = (routeContent: ReactNode) => ReactNode;

/** Every registered screen has a built-in surface when no pack override exists. */
export const DEFAULT_COMMERCE_SCREEN_SURFACES = {
  LandingScreen: (content) => <StorefrontTemplate>{content}</StorefrontTemplate>,
  CatalogScreen: (content) => <StorefrontTemplate>{content}</StorefrontTemplate>,
  ProductDetailScreen: (content) => <StorefrontTemplate>{content}</StorefrontTemplate>,
  CheckoutScreen: (content) => <CheckoutTemplate checkoutForm={content} />,
  OrderConfirmationScreen: (content) => <StorefrontTemplate>{content}</StorefrontTemplate>,
  AboutScreen: (content) => <StorefrontTemplate>{content}</StorefrontTemplate>,
  ContactScreen: (content) => <StorefrontTemplate>{content}</StorefrontTemplate>,
  FaqScreen: (content) => <StorefrontTemplate>{content}</StorefrontTemplate>,
  TermsScreen: (content) => <LegalTemplate>{content}</LegalTemplate>,
  PrivacyScreen: (content) => <LegalTemplate>{content}</LegalTemplate>,
} satisfies Record<CommerceScreenName, CommerceScreenFallback>;

export interface CommerceScreenDefaultProps {
  name: CommerceScreenName;
  children: ReactNode;
}

/**
 * Theme packs can replace a typed screen. When none is registered, the route's
 * existing content is composed inside its named surface without moving route
 * data, legal warnings, or commerce behavior into the component layer.
 */
export function CommerceScreenDefault({ name, children }: CommerceScreenDefaultProps) {
  return <>{DEFAULT_COMMERCE_SCREEN_SURFACES[name](children)}</>;
}
