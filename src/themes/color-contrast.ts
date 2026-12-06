export function parseHexColor(color: string): readonly [number, number, number] {
  const match = /^#([\da-f]{6})$/i.exec(color);
  if (!match) throw new Error(`Expected an opaque six-digit hex color, received ${color}`);

  const value = match[1];
  if (!value) throw new Error(`Expected an opaque six-digit hex color, received ${color}`);
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

function linearize(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: string): number {
  const [red, green, blue] = parseHexColor(color);
  return 0.2126 * linearize(red) + 0.7152 * linearize(green) + 0.0722 * linearize(blue);
}

/** WCAG 2.x contrast ratio, with opaque sRGB colors. */
export function contrastRatio(foreground: string, background: string): number {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  return (
    (Math.max(foregroundLuminance, backgroundLuminance) + 0.05)
    / (Math.min(foregroundLuminance, backgroundLuminance) + 0.05)
  );
}

export function hexToRgbChannels(color: string): string {
  return parseHexColor(color).join(" ");
}
