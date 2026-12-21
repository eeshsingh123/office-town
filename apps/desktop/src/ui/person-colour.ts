// How a stored person or team colour is shown. Records keep the eight stored values; the screen
// paints them as eight hues spread around the wheel at one lightness, with no orange, yellow or
// brown, which turn muddy on dark surfaces (D-168). Amber stays for what needs the user.
const SHOWN: Record<string, { hue: number; name: string }> = {
  "#B5602B": { hue: 25, name: "Coral" },
  "#A2456E": { hue: 350, name: "Pink" },
  "#6553AE": { hue: 305, name: "Purple" },
  "#8A5A2B": { hue: 278, name: "Indigo" },
  "#3A6EA5": { hue: 250, name: "Blue" },
  "#4F5D75": { hue: 220, name: "Sky" },
  "#2F7565": { hue: 188, name: "Teal" },
  "#5E7A2F": { hue: 148, name: "Green" },
};

const hueOf = (stored: string) => SHOWN[stored.toUpperCase()]?.hue;

// The colour itself, for a swatch, a bar or a dot. Anything else (a grey fallback) shows as given.
export function personColour(stored: string): string {
  const hue = hueOf(stored);
  return hue === undefined ? stored : `oklch(0.64 0.11 ${hue})`;
}

// The colour as text on the page, readable in both themes (about 5:1 or more).
export function personText(stored: string): string {
  const hue = hueOf(stored);
  return hue === undefined
    ? "var(--text-2)"
    : `light-dark(oklch(0.5 0.11 ${hue}), oklch(0.8 0.09 ${hue}))`;
}

// The name a picker shows for a stored colour.
export function personColourName(stored: string, fallback: string): string {
  return SHOWN[stored.toUpperCase()]?.name ?? fallback;
}

// A quiet grey for someone with no colour of their own.
export const NO_COLOUR = "oklch(0.6 0.012 255)";
