export type ThemeId = string & {};
export type ThemeMode = "light" | "dark" | "system";
export type ThemeDensity = "comfortable" | "compact";

export const THEME_MODES = ["light", "dark", "system"] as const satisfies readonly ThemeMode[];
export const THEME_DENSITIES = ["comfortable", "compact"] as const satisfies readonly ThemeDensity[];

export interface ThemeOption {
  id: ThemeId;
  name: string;
}

/**
 * IDs in this list have CSS emitted by the checked-in theme generator.
 * A pack is not selectable until it is included in this closed build-time allowlist.
 */
export const BUNDLED_THEME_OPTIONS = [
  { id: "minimal-mono", name: "Minimal Monochrome" },
  { id: "warm-editorial", name: "Warm Editorial Atelier" },
  { id: "cyber-modern", name: "Cyber Technical" },
  { id: "bune-retail", name: "Bune Retail" },
  { id: "atelier-sample", name: "Atelier Sample Preset" },
] as const satisfies readonly ThemeOption[];

export type BundledThemeId = (typeof BUNDLED_THEME_OPTIONS)[number]["id"];
export const BUNDLED_THEME_IDS = BUNDLED_THEME_OPTIONS.map(({ id }) => id) as readonly BundledThemeId[];
export const DEFAULT_THEME_ID: BundledThemeId = "minimal-mono";

export type ThemeHexColor = `#${string}`;

/** Semantic color tokens are the only color vocabulary consumed by components. */
export interface ThemeColorTokens {
  // Surface
  surfacePage: ThemeHexColor;
  surfaceCard: ThemeHexColor;
  surfaceElevated: ThemeHexColor;
  surfaceSunken: ThemeHexColor;
  surfaceMuted: ThemeHexColor;
  surfaceInverse: ThemeHexColor;
  surfaceOverlay: ThemeHexColor;
  surfaceHover: ThemeHexColor;
  surfaceSelected: ThemeHexColor;
  surfaceDisabled: ThemeHexColor;
  surfaceNav: ThemeHexColor;

  // Foreground
  fgDefault: ThemeHexColor;
  fgMuted: ThemeHexColor;
  fgSubtle: ThemeHexColor;
  fgInverse: ThemeHexColor;
  fgOnBrand: ThemeHexColor;
  fgOnStatus: ThemeHexColor;
  fgLink: ThemeHexColor;
  fgLinkHover: ThemeHexColor;
  fgDisabled: ThemeHexColor;
  fgNav: ThemeHexColor;

  // Brand and actions
  brandPrimary: ThemeHexColor;
  brandPrimaryHover: ThemeHexColor;
  brandPrimaryActive: ThemeHexColor;
  brandPrimaryFg: ThemeHexColor;
  brandAccent: ThemeHexColor;
  brandAccentFg: ThemeHexColor;
  actionSecondary: ThemeHexColor;
  actionSecondaryFg: ThemeHexColor;
  actionGhostHover: ThemeHexColor;

  // Status feedback
  statusSuccess: ThemeHexColor;
  statusSuccessBg: ThemeHexColor;
  statusSuccessBorder: ThemeHexColor;
  statusSuccessFg: ThemeHexColor;
  statusWarning: ThemeHexColor;
  statusWarningBg: ThemeHexColor;
  statusWarningBorder: ThemeHexColor;
  statusWarningFg: ThemeHexColor;
  statusError: ThemeHexColor;
  statusErrorBg: ThemeHexColor;
  statusErrorBorder: ThemeHexColor;
  statusErrorFg: ThemeHexColor;
  statusInfo: ThemeHexColor;
  statusInfoBg: ThemeHexColor;
  statusInfoBorder: ThemeHexColor;
  statusInfoFg: ThemeHexColor;
  selectionBg: ThemeHexColor;
  selectionFg: ThemeHexColor;

  // Border, focus, and overlay
  borderSubtle: ThemeHexColor;
  borderDefault: ThemeHexColor;
  borderStrong: ThemeHexColor;
  borderInteractive: ThemeHexColor;
  borderDisabled: ThemeHexColor;
  borderInverse: ThemeHexColor;
  focusRing: ThemeHexColor;
  focusRingOffset: ThemeHexColor;
  overlayBackdrop: ThemeHexColor;

  // Data, skeleton, and chart
  skeletonBase: ThemeHexColor;
  skeletonHighlight: ThemeHexColor;
  chart1: ThemeHexColor;
  chart2: ThemeHexColor;
  chart3: ThemeHexColor;
  chart4: ThemeHexColor;
  chart5: ThemeHexColor;
}

/**
 * Required v1 semantic color inventory from DESIGN-SYSTEM_SPEC.md §3.3.
 * Tests assert this list remains exhaustive as the interface evolves.
 */
export const REQUIRED_THEME_COLOR_TOKENS = [
  "surfacePage",
  "surfaceCard",
  "surfaceElevated",
  "surfaceSunken",
  "surfaceMuted",
  "surfaceInverse",
  "surfaceOverlay",
  "surfaceHover",
  "surfaceSelected",
  "surfaceDisabled",
  "surfaceNav",
  "fgDefault",
  "fgMuted",
  "fgSubtle",
  "fgInverse",
  "fgOnBrand",
  "fgOnStatus",
  "fgLink",
  "fgLinkHover",
  "fgDisabled",
  "fgNav",
  "brandPrimary",
  "brandPrimaryHover",
  "brandPrimaryActive",
  "brandPrimaryFg",
  "brandAccent",
  "brandAccentFg",
  "actionSecondary",
  "actionSecondaryFg",
  "actionGhostHover",
  "statusSuccess",
  "statusSuccessBg",
  "statusSuccessBorder",
  "statusSuccessFg",
  "statusWarning",
  "statusWarningBg",
  "statusWarningBorder",
  "statusWarningFg",
  "statusError",
  "statusErrorBg",
  "statusErrorBorder",
  "statusErrorFg",
  "statusInfo",
  "statusInfoBg",
  "statusInfoBorder",
  "statusInfoFg",
  "selectionBg",
  "selectionFg",
  "borderSubtle",
  "borderDefault",
  "borderStrong",
  "borderInteractive",
  "borderDisabled",
  "borderInverse",
  "focusRing",
  "focusRingOffset",
  "overlayBackdrop",
  "skeletonBase",
  "skeletonHighlight",
  "chart1",
  "chart2",
  "chart3",
  "chart4",
  "chart5",
] as const satisfies readonly (keyof ThemeColorTokens)[];

export type RequiredThemeColorToken = (typeof REQUIRED_THEME_COLOR_TOKENS)[number];

export interface ThemeSemanticTokens {
  colors: {
    light: ThemeColorTokens;
    dark: ThemeColorTokens;
  };
}

export type ThemePrimitiveTokenName = `ref-${string}`;
export type ThemePrimitiveTokens = Readonly<Partial<Record<ThemePrimitiveTokenName, ThemeHexColor>>>;

type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";
type KebabCase<S extends string> = S extends `${infer Head}${infer Tail}`
  ? Head extends Digit
    ? `-${Head}${KebabCase<Tail>}`
    : Head extends Lowercase<Head>
      ? `${Head}${KebabCase<Tail>}`
      : `-${Lowercase<Head>}${KebabCase<Tail>}`
  : S;

export type SemanticThemeColorName = KebabCase<RequiredThemeColorToken>;
export type SemanticThemeColorReference = `var(--${SemanticThemeColorName})`;
export type ThemeComponentTokenName = `${string}-${string}`;
export type ThemeComponentTokens = Readonly<
  Partial<Record<ThemeComponentTokenName, SemanticThemeColorReference>>
>;

/**
 * The three token tiers have deliberately different types: primitives are raw
 * preset-only colors, semantic tokens are the required role vocabulary, and
 * component tokens may alias semantic tokens but may not introduce literals.
 */
export interface ThemeTokenTiers {
  primitive?: ThemePrimitiveTokens;
  semantic: ThemeSemanticTokens;
  component?: ThemeComponentTokens;
}

export const THEME_FONT_SIZE_STEPS = [
  "3xs", "2xs", "xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl",
] as const;
export type ThemeFontSizeStep = (typeof THEME_FONT_SIZE_STEPS)[number];
export type ThemeFontScale = Readonly<Record<ThemeFontSizeStep, string>>;

export const THEME_FONT_WEIGHT_NAMES = ["regular", "medium", "semibold", "bold"] as const;
export const THEME_TRACKING_NAMES = ["tight", "normal", "wide", "wider"] as const;
export const THEME_LEADING_NAMES = ["tight", "snug", "normal", "relaxed"] as const;

export interface ThemeTypographyTokens {
  fontSans: string;
  fontDisplay: string;
  fontMono: string;
  headingTracking: string;
  headingWeight: string;
  fontSize: ThemeFontScale;
  lineHeight: ThemeFontScale;
  fontWeight: Readonly<Record<(typeof THEME_FONT_WEIGHT_NAMES)[number], string>>;
  tracking: Readonly<Record<(typeof THEME_TRACKING_NAMES)[number], string>>;
  leading: Readonly<Record<(typeof THEME_LEADING_NAMES)[number], string>>;
  proseMaxWidth: string;
}

export const THEME_SPACE_STEPS = ["0", "1", "2", "3", "4", "5", "6", "8", "10", "12", "16", "20", "24"] as const;
export type ThemeSpaceStep = (typeof THEME_SPACE_STEPS)[number];

export interface ThemeSpacingTokens {
  primitive: Readonly<Record<ThemeSpaceStep, string>>;
  pageX: string;
  pageY: string;
  section: string;
  stack: string;
  inline: string;
  card: string;
  field: string;
  controlX: string;
  tableX: string;
  tableY: string;
}

export const REQUIRED_THEME_SPACING_TOKENS = [
  "pageX", "pageY", "section", "stack", "inline", "card", "field", "controlX", "tableX", "tableY",
] as const satisfies readonly (keyof Omit<ThemeSpacingTokens, "primitive">)[];

export interface ThemeShapeTokens {
  radiusNone: string;
  radiusXs: string;
  radiusSm: string;
  radiusMd: string;
  radiusLg: string;
  radiusXl: string;
  radius2xl: string;
  radiusFull: string;
  radiusControl: string;
  radiusCard: string;
  radiusOverlay: string;
  radiusPill: string;
  borderWidth0: string;
  borderWidth1: string;
  borderWidth2: string;
  borderWidthControl: string;
  ringWidth: string;
  ringOffset: string;
}

export const REQUIRED_THEME_SHAPE_TOKENS = [
  "radiusNone", "radiusXs", "radiusSm", "radiusMd", "radiusLg", "radiusXl", "radius2xl", "radiusFull",
  "radiusControl", "radiusCard", "radiusOverlay", "radiusPill", "borderWidth0", "borderWidth1",
  "borderWidth2", "borderWidthControl", "ringWidth", "ringOffset",
] as const satisfies readonly (keyof ThemeShapeTokens)[];

export interface ThemeElevationTokens {
  shadowXs: string;
  shadowSm: string;
  shadowMd: string;
  shadowLg: string;
  shadowXl: string;
  shadowOverlay: string;
}

export const REQUIRED_THEME_ELEVATION_TOKENS = [
  "shadowXs", "shadowSm", "shadowMd", "shadowLg", "shadowXl", "shadowOverlay",
] as const satisfies readonly (keyof ThemeElevationTokens)[];

export interface ThemeMotionTokens {
  durationInstant: string;
  durationFast: string;
  durationBase: string;
  durationSlow: string;
  easeStandard: string;
  easeEmphasized: string;
  easeExit: string;
}

export const REQUIRED_THEME_MOTION_TOKENS = [
  "durationInstant", "durationFast", "durationBase", "durationSlow",
  "easeStandard", "easeEmphasized", "easeExit",
] as const satisfies readonly (keyof ThemeMotionTokens)[];

export interface ThemeLayoutTokens {
  containerNarrow: string;
  containerDefault: string;
  containerWide: string;
  containerFull: string;
  gutterX: string;
  headerHeight: string;
  zSticky: number;
  zOverlay: number;
  zModal: number;
  zToast: number;
}

export const REQUIRED_THEME_LAYOUT_LENGTH_TOKENS = [
  "containerNarrow", "containerDefault", "containerWide", "containerFull", "gutterX", "headerHeight",
] as const satisfies readonly (keyof ThemeLayoutTokens)[];
export const REQUIRED_THEME_Z_INDEX_TOKENS = ["zSticky", "zOverlay", "zModal", "zToast"] as const satisfies readonly (keyof ThemeLayoutTokens)[];

export interface ThemeComponentGeometryTokens {
  controlHeightSm: string;
  controlHeightMd: string;
  controlHeightLg: string;
  controlPaddingX: string;
  cardPadding: string;
  tableRowHeight: string;
  badgeHeight: string;
  dialogWidthSm: string;
  dialogWidthMd: string;
  dialogWidthLg: string;
  iconSm: string;
  iconMd: string;
  iconLg: string;
  avatarSm: string;
  avatarMd: string;
  avatarLg: string;
  skeletonRadius: string;
}

export const REQUIRED_THEME_GEOMETRY_TOKENS = [
  "controlHeightSm", "controlHeightMd", "controlHeightLg", "controlPaddingX", "cardPadding",
  "tableRowHeight", "badgeHeight", "dialogWidthSm", "dialogWidthMd", "dialogWidthLg", "iconSm",
  "iconMd", "iconLg", "avatarSm", "avatarMd", "avatarLg", "skeletonRadius",
] as const satisfies readonly (keyof ThemeComponentGeometryTokens)[];

export interface ThemeDensityTokens {
  comfortable: ThemeComponentGeometryTokens;
  compact: ThemeComponentGeometryTokens;
}

export interface ThemePreset {
  id: ThemeId;
  name: string;
  description: string;
  tokens: ThemeTokenTiers;
  typography: ThemeTypographyTokens;
  spacing: ThemeSpacingTokens;
  shape: ThemeShapeTokens;
  elevation: ThemeElevationTokens;
  motion: ThemeMotionTokens;
  layoutTokens: ThemeLayoutTokens;
  density: ThemeDensityTokens;
}

export type StorefrontSlotName =
  | "PromoBar"
  | "Header"
  | "Footer"
  | "HeroSection"
  | "FeaturedGrid"
  | "FeaturedCategories"
  | "TrustStrip"
  | "BrandStory"
  | "FaqPreview"
  | "NewsletterSection"
  | "ProductCard"
  | "PdpMediaGallery"
  | "BookingSlotPicker"
  | "CartDrawer";

export const STOREFRONT_SLOT_NAMES = [
  "PromoBar", "Header", "Footer", "HeroSection", "FeaturedGrid", "FeaturedCategories",
  "TrustStrip", "BrandStory", "FaqPreview", "NewsletterSection", "ProductCard",
  "PdpMediaGallery", "BookingSlotPicker", "CartDrawer",
] as const satisfies readonly StorefrontSlotName[];
