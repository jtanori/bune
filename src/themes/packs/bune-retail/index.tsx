import Image from "next/image";
import type { ThemePack } from "../../pack-loader";
import type { HeroSlotProps } from "../../slot-contracts";
import type { ThemeColorTokens, ThemeComponentGeometryTokens, ThemePreset } from "../../types";

/**
 * Bune retail theme pack.
 *
 * Evidence: docs/planning/BUNE-RETAIL-VISUAL-SPEC.md (approved 2026-12-10).
 * Source values come from the compiled reference stylesheet; dark values are
 * derived and validated against all 33 required contrast pairs in both modes.
 *
 * Color roles follow the observed usage, not the source variable names:
 * filled actions are ink (#0b1020), blue is a link/emphasis color, and amber is
 * reserved for ratings. The source link blue (#3b82f6, 3.68:1) and hairline
 * (#e2e8f0, 1.23:1) cannot satisfy the link (4.5:1) and boundary (3:1) rules,
 * so the link is darkened one step and hairlines use `borderSubtle`.
 */

const buneLight: ThemeColorTokens = {
  surfacePage: "#ffffff",
  surfaceCard: "#ffffff",
  surfaceElevated: "#ffffff",
  surfaceSunken: "#f8fafc",
  surfaceMuted: "#f1f5f9",
  surfaceInverse: "#0b1020",
  surfaceOverlay: "#ffffff",
  surfaceHover: "#f8fafc",
  surfaceSelected: "#eff6ff",
  surfaceDisabled: "#f1f5f9",
  surfaceNav: "#ffffff",
  fgDefault: "#0b1020",
  fgMuted: "#64748b",
  fgSubtle: "#94a3b8",
  fgInverse: "#ffffff",
  fgOnBrand: "#ffffff",
  fgOnStatus: "#ffffff",
  fgLink: "#2563eb",
  fgLinkHover: "#1d4ed8",
  fgDisabled: "#94a3b8",
  fgNav: "#0b1020",
  brandPrimary: "#0b1020",
  brandPrimaryHover: "#1f2937",
  brandPrimaryActive: "#000000",
  brandPrimaryFg: "#ffffff",
  brandAccent: "#f59e0b",
  brandAccentFg: "#0b1020",
  actionSecondary: "#f1f5f9",
  actionSecondaryFg: "#0b1020",
  actionGhostHover: "#f1f5f9",
  statusSuccess: "#007956",
  statusSuccessBg: "#ecfdf5",
  statusSuccessBorder: "#009767",
  statusSuccessFg: "#007956",
  statusWarning: "#b75000",
  statusWarningBg: "#fffbeb",
  statusWarningBorder: "#b75000",
  statusWarningFg: "#953d00",
  statusError: "#bf000f",
  statusErrorBg: "#fef2f2",
  statusErrorBorder: "#e40014",
  statusErrorFg: "#bf000f",
  statusInfo: "#1447e6",
  statusInfoBg: "#eff6ff",
  statusInfoBorder: "#155dfc",
  statusInfoFg: "#1447e6",
  selectionBg: "#2563eb",
  selectionFg: "#ffffff",
  borderSubtle: "#e2e8f0",
  borderDefault: "#737373",
  borderStrong: "#525252",
  borderInteractive: "#2563eb",
  borderDisabled: "#cbd5e1",
  borderInverse: "#94a3b8",
  focusRing: "#2563eb",
  focusRingOffset: "#ffffff",
  overlayBackdrop: "#0b1020",
  skeletonBase: "#f1f5f9",
  skeletonHighlight: "#f8fafc",
  chart1: "#2563eb",
  chart2: "#009767",
  chart3: "#f59e0b",
  chart4: "#e40014",
  chart5: "#8d54ff",
};

const buneDark: ThemeColorTokens = {
  surfacePage: "#0b1020",
  surfaceCard: "#131a2c",
  surfaceElevated: "#172038",
  surfaceSunken: "#080c17",
  surfaceMuted: "#1a2336",
  surfaceInverse: "#f8fafc",
  surfaceOverlay: "#131a2c",
  surfaceHover: "#172038",
  surfaceSelected: "#16233f",
  surfaceDisabled: "#1a2336",
  surfaceNav: "#0b1020",
  fgDefault: "#f8fafc",
  fgMuted: "#94a3b8",
  fgSubtle: "#64748b",
  fgInverse: "#0b1020",
  fgOnBrand: "#0b1020",
  fgOnStatus: "#0b1020",
  fgLink: "#60a5fa",
  fgLinkHover: "#93c5fd",
  fgDisabled: "#475569",
  fgNav: "#f8fafc",
  brandPrimary: "#f8fafc",
  brandPrimaryHover: "#ffffff",
  brandPrimaryActive: "#e2e8f0",
  brandPrimaryFg: "#0b1020",
  brandAccent: "#fbbf24",
  brandAccentFg: "#0b1020",
  actionSecondary: "#1a2336",
  actionSecondaryFg: "#f8fafc",
  actionGhostHover: "#1a2336",
  statusSuccess: "#00bb7f",
  statusSuccessBg: "#04261d",
  statusSuccessBorder: "#009767",
  statusSuccessFg: "#6ee7b7",
  statusWarning: "#f59e0b",
  statusWarningBg: "#2a1d05",
  statusWarningBorder: "#b75000",
  statusWarningFg: "#fcd34d",
  statusError: "#f87171",
  statusErrorBg: "#2b0b10",
  statusErrorBorder: "#f87171",
  statusErrorFg: "#fca5a5",
  statusInfo: "#60a5fa",
  statusInfoBg: "#0b1a33",
  statusInfoBorder: "#60a5fa",
  statusInfoFg: "#93c5fd",
  selectionBg: "#60a5fa",
  selectionFg: "#0b1020",
  borderSubtle: "#1f2937",
  borderDefault: "#737373",
  borderStrong: "#a3a3a3",
  borderInteractive: "#60a5fa",
  borderDisabled: "#334155",
  borderInverse: "#0b1020",
  focusRing: "#60a5fa",
  focusRingOffset: "#0b1020",
  overlayBackdrop: "#000000",
  skeletonBase: "#1a2336",
  skeletonHighlight: "#243049",
  chart1: "#60a5fa",
  chart2: "#34d399",
  chart3: "#fbbf24",
  chart4: "#f87171",
  chart5: "#a78bfa",
};

const comfortableGeometry: ThemeComponentGeometryTokens = {
  controlHeightSm: "32px",
  controlHeightMd: "40px",
  controlHeightLg: "44px",
  controlPaddingX: "16px",
  cardPadding: "16px",
  tableRowHeight: "48px",
  badgeHeight: "24px",
  dialogWidthSm: "400px",
  dialogWidthMd: "560px",
  dialogWidthLg: "720px",
  iconSm: "16px",
  iconMd: "20px",
  iconLg: "24px",
  avatarSm: "28px",
  avatarMd: "36px",
  avatarLg: "44px",
  skeletonRadius: "8px",
};

const compactGeometry: ThemeComponentGeometryTokens = {
  ...comfortableGeometry,
  controlHeightSm: "28px",
  controlHeightMd: "36px",
  controlHeightLg: "40px",
  controlPaddingX: "12px",
  cardPadding: "12px",
  tableRowHeight: "40px",
  badgeHeight: "20px",
};

const buneRetailPreset = {
  id: "bune-retail",
  name: "Bune Retail",
  description:
    "Ink-on-white electronics retail: Montserrat, dense utility type, hairline cards and pill accents.",
  tokens: {
    semantic: {
      colors: { light: buneLight, dark: buneDark },
    },
  },
  typography: {
    fontSans: 'Montserrat, "Montserrat Fallback", Arial, Helvetica, sans-serif',
    fontDisplay: 'Montserrat, "Montserrat Fallback", Arial, Helvetica, sans-serif',
    fontMono:
      'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
    headingTracking: "-0.02em",
    headingWeight: "700",
    fontSize: {
      "3xs": "11px",
      "2xs": "12px",
      xs: "13px",
      sm: "14px",
      base: "16px",
      lg: "18px",
      xl: "20px",
      "2xl": "24px",
      "3xl": "30px",
      "4xl": "36px",
      "5xl": "48px",
      "6xl": "56px",
    },
    lineHeight: {
      "3xs": "1.4",
      "2xs": "1.4",
      xs: "1.5",
      sm: "1.45",
      base: "1.5",
      lg: "1.55",
      xl: "1.4",
      "2xl": "1.35",
      "3xl": "1.25",
      "4xl": "1.2",
      "5xl": "1.1",
      "6xl": "1.06",
    },
    fontWeight: { regular: "400", medium: "500", semibold: "600", bold: "700" },
    tracking: { tight: "-0.02em", normal: "0em", wide: "0.025em", wider: "0.05em" },
    leading: { tight: "1.15", snug: "1.3", normal: "1.5", relaxed: "1.65" },
    proseMaxWidth: "68ch",
  },
  spacing: {
    primitive: {
      "0": "0px",
      "1": "4px",
      "2": "8px",
      "3": "12px",
      "4": "16px",
      "5": "20px",
      "6": "24px",
      "8": "32px",
      "10": "40px",
      "12": "48px",
      "16": "64px",
      "20": "80px",
      "24": "96px",
    },
    pageX: "40px",
    pageY: "0px",
    section: "64px",
    stack: "16px",
    inline: "8px",
    card: "16px",
    field: "8px",
    controlX: "14px",
    tableX: "16px",
    tableY: "12px",
  },
  shape: {
    radiusNone: "0px",
    radiusXs: "4px",
    radiusSm: "8px",
    radiusMd: "12px",
    radiusLg: "16px",
    radiusXl: "20px",
    radius2xl: "24px",
    radiusFull: "9999px",
    radiusControl: "12px",
    radiusCard: "12px",
    radiusOverlay: "16px",
    radiusPill: "9999px",
    borderWidth0: "0px",
    borderWidth1: "1px",
    borderWidth2: "2px",
    borderWidthControl: "1px",
    ringWidth: "2px",
    ringOffset: "2px",
  },
  elevation: {
    shadowXs: "0 1px 3px rgba(11, 16, 32, 0.06)",
    shadowSm: "0 4px 12px rgba(11, 16, 32, 0.08)",
    shadowMd: "0 12px 28px rgba(11, 16, 32, 0.12)",
    shadowLg: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
    shadowXl: "0 12px 28px rgba(11, 16, 32, 0.12)",
    shadowOverlay: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
  },
  motion: {
    durationInstant: "0ms",
    durationFast: "150ms",
    durationBase: "200ms",
    durationSlow: "300ms",
    easeStandard: "cubic-bezier(0.4, 0, 0.2, 1)",
    easeEmphasized: "cubic-bezier(0.2, 0, 0, 1)",
    easeExit: "cubic-bezier(0.4, 0, 1, 1)",
  },
  layoutTokens: {
    containerNarrow: "768px",
    containerDefault: "1216px",
    containerWide: "1440px",
    containerFull: "100%",
    gutterX: "40px",
    headerHeight: "72px",
    zSticky: 40,
    zOverlay: 50,
    zModal: 60,
    zToast: 70,
  },
  density: {
    comfortable: comfortableGeometry,
    compact: compactGeometry,
  },
} satisfies ThemePreset;

/**
 * Ink hero band from the approved home capture: copy column + 3:2 image,
 * pill badge, ink fill with white type. Copy arrives from the route's message
 * catalog through `HeroSlotProps`, so no string is hardcoded here.
 */
const BuneHero = (props: HeroSlotProps) => (
  <section
    className="relative overflow-hidden bg-brand-primary text-brand-primary-fg"
    data-slot="hero"
  >
    <div className="mx-auto grid w-full max-w-page grid-cols-1 items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:gap-12 lg:px-10 lg:py-20">
      <div>
        {props.badge && (
          <span className="inline-flex items-center rounded-pill border border-brand-primary-fg/20 bg-brand-primary-fg/10 px-3 py-1.5 text-2xs font-semibold uppercase tracking-wide">
            {props.badge}
          </span>
        )}
        {props.title && (
          <h1 className="mt-5 text-4xl font-bold tracking-heading sm:text-5xl lg:text-6xl">
            {props.title}
          </h1>
        )}
        {props.subtitle && (
          <p className="mt-4 max-w-xl text-base leading-relaxed text-brand-primary-fg/80">
            {props.subtitle}
          </p>
        )}
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {props.ctaHref && (
            <a
              href={props.ctaHref}
              className="inline-flex items-center justify-center rounded-md bg-surface-page px-5 py-3 text-sm font-semibold text-fg-default transition-colors hover:bg-surface-muted"
            >
              {props.ctaText}
            </a>
          )}
          {props.secondaryCtaHref && (
            <a
              href={props.secondaryCtaHref}
              className="inline-flex items-center justify-center rounded-md border border-brand-primary-fg/30 px-5 py-3 text-sm font-semibold text-brand-primary-fg transition-colors hover:bg-brand-primary-fg/10"
            >
              {props.secondaryCtaText}
            </a>
          )}
        </div>
      </div>
      <div className="relative aspect-[3/2] overflow-hidden rounded-xl border border-brand-primary-fg/15">
        <Image
          src="/images/theme/bune/hero-tv-cinematic.jpg"
          alt=""
          fill
          priority
          sizes="(min-width: 1024px) 50vw, 100vw"
          className="object-cover"
        />
      </div>
    </div>
  </section>
);

export const buneRetailThemePack: ThemePack = {
  name: "bune-retail",
  version: "1.0.0",
  description:
    "Bune.mx electronics retail theme: ink actions, Montserrat, dense type, hairline cards, pill accents.",
  author: "Bune.mx",
  preset: buneRetailPreset,
  slots: {
    HeroSection: BuneHero,
  },
};

export default buneRetailThemePack;
