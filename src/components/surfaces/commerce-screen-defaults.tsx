import React, { type ReactNode } from "react";
import type { CommerceScreenName } from "@/themes/screen-contracts";
import { CheckoutTemplate } from "./checkout-template";
import { LegalTemplate } from "./legal-template";
import { StorefrontTemplate } from "./storefront-template";
import type { SurfaceStateProps } from "./surface-state";

export type CommerceScreenStateProps = Omit<SurfaceStateProps, "children">;
export type CommerceScreenFallback = (
  routeContent: ReactNode,
  stateProps: CommerceScreenStateProps,
) => ReactNode;

/** Every registered screen has a built-in surface when no pack override exists. */
export const DEFAULT_COMMERCE_SCREEN_SURFACES = {
  LandingScreen: (content, stateProps) => (
    <StorefrontTemplate {...stateProps}>{content}</StorefrontTemplate>
  ),
  CatalogScreen: (content, stateProps) => (
    <StorefrontTemplate {...stateProps}>{content}</StorefrontTemplate>
  ),
  ProductDetailScreen: (content, stateProps) => (
    <StorefrontTemplate {...stateProps}>{content}</StorefrontTemplate>
  ),
  CheckoutScreen: (content, stateProps) => (
    <CheckoutTemplate {...stateProps} checkoutForm={content} />
  ),
  OrderConfirmationScreen: (content, stateProps) => (
    <StorefrontTemplate {...stateProps}>{content}</StorefrontTemplate>
  ),
  AboutScreen: (content, stateProps) => (
    <StorefrontTemplate {...stateProps}>{content}</StorefrontTemplate>
  ),
  ContactScreen: (content, stateProps) => (
    <StorefrontTemplate {...stateProps}>{content}</StorefrontTemplate>
  ),
  FaqScreen: (content, stateProps) => (
    <StorefrontTemplate {...stateProps}>{content}</StorefrontTemplate>
  ),
  TermsScreen: (content, stateProps) => <LegalTemplate {...stateProps}>{content}</LegalTemplate>,
  PrivacyScreen: (content, stateProps) => <LegalTemplate {...stateProps}>{content}</LegalTemplate>,
} satisfies Record<CommerceScreenName, CommerceScreenFallback>;

export interface CommerceScreenDefaultProps extends CommerceScreenStateProps {
  name: CommerceScreenName;
  children: ReactNode;
}

/**
 * Theme packs can replace a typed screen. When none is registered, the route's
 * existing content is composed inside its named surface without moving route
 * data, legal warnings, or commerce behavior into the component layer.
 */
export function CommerceScreenDefault({
  name,
  children,
  state,
  stateContent,
  errorLabelledBy,
}: CommerceScreenDefaultProps) {
  return (
    <>
      {DEFAULT_COMMERCE_SCREEN_SURFACES[name](children, {
        state,
        stateContent,
        errorLabelledBy,
      })}
    </>
  );
}
