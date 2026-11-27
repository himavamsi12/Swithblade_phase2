/*
 * Size chart and "find my size" logic for the size guide.
 *
 * Sizes and mannequins follow the client's "Size & Mannequin display
 * criteria": the chest measurement picks the size, the height picks the
 * mannequin. Waist, hip and length are still placeholders until real
 * per-product measurements come from the CMS.
 */

export type SizeRow = {
  size: "S" | "M" | "L" | "XL";
  /** Chest measurement the size is for, in inches (the client's table). */
  chestIn: [number, number];
  /** Placeholder body measurements (cm). */
  waist: [number, number];
  hip: [number, number];
  /** Placeholder garment length, back of neck to hem (cm). */
  length: number;
};

export const sizeChart: SizeRow[] = [
  { size: "S", chestIn: [37, 39], waist: [70, 74], hip: [88, 92], length: 68 },
  { size: "M", chestIn: [39, 41], waist: [74, 80], hip: [92, 98], length: 70 },
  { size: "L", chestIn: [41, 43], waist: [80, 86], hip: [98, 104], length: 72 },
  {
    size: "XL",
    chestIn: [43, 46],
    waist: [86, 92],
    hip: [104, 110],
    length: 74,
  },
];

/** The model in the product photos. */
export const modelMeasurements = {
  size: "M",
  height: 175,
  chest: 91,
  waist: 71,
  hip: 96,
};

/** The fit renders' mannequins, and the shopper heights (inches) each shows. */
export const MANNEQUINS = [
  { key: "5-8", label: "5′8″", heightIn: [65, 69] },
  { key: "5-10", label: "5′10″", heightIn: [69, 71] },
  { key: "6-0", label: "6′0″", heightIn: [71, 73] },
  { key: "6-2", label: "6′2″", heightIn: [73, 76] },
] as const;

export type Mannequin = (typeof MANNEQUINS)[number];

/** What the finder accepts, in inches. */
export const HEIGHT_RANGE_IN = { min: 48, max: 90 } as const;
export const CHEST_RANGE_IN = { min: 24, max: 70 } as const;

/** Where a value falls against a table: inside it, or off either end. */
export type Fit = "below" | "within" | "above";

/**
 * The row whose range holds `value`. The client's ranges share their ends
 * (S 37–39″, M 39–41″), so a shared end goes to the larger row: a 39″ chest
 * is an M, 5′9″ gets the 5′10″ mannequin. The last row includes its top.
 * Values off the table get the nearest end row.
 */
function bandOf<T>(
  rows: readonly T[],
  range: (row: T) => readonly [number, number],
  value: number,
): { row: T; fit: Fit } {
  const first = rows[0]!;
  const last = rows[rows.length - 1]!;
  if (value < range(first)[0]) return { row: first, fit: "below" };
  if (value > range(last)[1]) return { row: last, fit: "above" };
  const row =
    rows.find((r) => value >= range(r)[0] && value < range(r)[1]) ?? last;
  return { row, fit: "within" };
}

/** The size for a chest measurement in inches. */
export const sizeForChest = (chestIn: number) =>
  bandOf(sizeChart, (r) => r.chestIn, chestIn);

/** The mannequin for a height in inches. */
export const mannequinForHeight = (heightIn: number) =>
  bandOf(MANNEQUINS, (m) => m.heightIn, heightIn).row;

export const cmToIn = (cm: number) => Math.round((cm / 2.54) * 10) / 10;
export const inToCm = (inches: number) => Math.round(inches * 2.54);

/** "5′9″" from 69 inches. */
export const feetAndInches = (inches: number) => {
  const total = Math.round(inches);
  return `${Math.floor(total / 12)}′${total % 12}″`;
};

/** Spelled-out size names, mapped to the chart's short labels. */
const sizeAliases: Record<string, string> = {
  EXTRASMALL: "XS",
  SMALL: "S",
  MEDIUM: "M",
  LARGE: "L",
  EXTRALARGE: "XL",
  XXL: "2XL",
  XXXL: "3XL",
};

const sizeKey = (label: string) => {
  const key = label.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return sizeAliases[key] ?? key;
};

/**
 * The product's own size matching a chart size, so "Shop S" selects the
 * product's "S" even when the product spells it "Small" or "s". Null if the
 * product doesn't come in that size.
 */
export function matchSize<T extends { label: string }>(
  sizes: T[],
  chartSize: string,
): T | null {
  const key = sizeKey(chartSize);
  return sizes.find((s) => sizeKey(s.label) === key) ?? null;
}

/** Sizes the fit preview renders exist for: every size in the chart. */
export const PREVIEW_SIZES = ["S", "M", "L", "XL"] as const;
export type PreviewSize = (typeof PREVIEW_SIZES)[number];
