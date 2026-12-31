import type { LengthUnit } from "./models/types";

export const UNIT_OPTIONS: Record<
  LengthUnit,
  {
    label: string;
    name: string;
    mmPerUnit: number;
    digits: number;
  }
> = {
  mm: { label: "mm", name: "millimeters", mmPerUnit: 1, digits: 1 },
  cm: { label: "cm", name: "centimeters", mmPerUnit: 10, digits: 2 },
  in: { label: "in", name: "inches", mmPerUnit: 25.4, digits: 2 },
};

export function isLengthUnit(value: string | null): value is LengthUnit {
  return value === "mm" || value === "cm" || value === "in";
}

export function toUnit(valueMm: number, unit: LengthUnit) {
  return valueMm / UNIT_OPTIONS[unit].mmPerUnit;
}

export function fromUnit(value: number, unit: LengthUnit) {
  return value * UNIT_OPTIONS[unit].mmPerUnit;
}

/** A plain number in the given unit, as links and file lists store it. */
export function formatLengthNumber(valueMm: number, unit: LengthUnit) {
  return Number(toUnit(valueMm, unit).toFixed(4)).toString();
}

const FRACTIONAL_INCH_DENOMINATORS = [1, 2, 4, 8, 16, 32, 64] as const;
const FRACTIONAL_INCH_EPSILON = 1e-6;

function getFractionalInchStepDenominator(valueIn: number) {
  const absoluteValue = Math.abs(valueIn);
  if (absoluteValue < 0.5) {
    return 32;
  }
  if (absoluteValue < 1) {
    return 16;
  }
  return 8;
}

function getFractionalInchFormatDenominator(valueIn: number) {
  const absoluteValue = Math.abs(valueIn);
  const fraction = absoluteValue - Math.floor(absoluteValue);

  for (const denominator of FRACTIONAL_INCH_DENOMINATORS) {
    const rounded = Math.round(fraction * denominator) / denominator;
    if (Math.abs(rounded - fraction) < FRACTIONAL_INCH_EPSILON) {
      return denominator;
    }
  }

  return getFractionalInchStepDenominator(valueIn);
}

/**
 * Fit clearances such as 0.15 mm need one more digit than ordinary lengths.
 * Only widen values that are exact at 0.01 mm so converted inches stay short.
 */
function getLengthDigits(valueMm: number, unit: LengthUnit) {
  const { digits } = UNIT_OPTIONS[unit];
  const hundredths = Math.abs(valueMm) * 100;
  const rounded = Math.round(hundredths);
  const needsExtraDigit =
    hundredths < 100 && Math.abs(hundredths - rounded) < 1e-6 && rounded % 10 !== 0;
  return needsExtraDigit ? digits + 1 : digits;
}

export function formatLength(valueMm: number, unit: LengthUnit, digits?: number) {
  const option = UNIT_OPTIONS[unit];
  if (unit === "in") {
    return `${formatFractionalInches(toUnit(valueMm, unit))} ${option.label}`;
  }
  return `${toUnit(valueMm, unit).toFixed(digits ?? getLengthDigits(valueMm, unit))} ${
    option.label
  }`;
}

export function formatSignedLength(valueMm: number, unit: LengthUnit) {
  const normalized = Math.abs(valueMm) < 0.05 ? 0 : valueMm;
  const sign = normalized > 0 ? "+" : "";
  return `${sign}${formatLength(normalized, unit)}`;
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

function formatFractionalInches(
  valueIn: number,
  denominator = getFractionalInchFormatDenominator(valueIn),
) {
  if (valueIn !== 0 && Math.abs(valueIn) < 1 / 32) {
    return Number(valueIn.toFixed(3)).toString();
  }
  const sign = valueIn < 0 ? "-" : "";
  const absoluteValue = Math.abs(valueIn);
  let whole = Math.floor(absoluteValue);
  let numerator = Math.round((absoluteValue - whole) * denominator);

  if (numerator === denominator) {
    whole += 1;
    numerator = 0;
  }

  if (numerator === 0) {
    return `${sign}${whole}`;
  }

  const divisor = greatestCommonDivisor(numerator, denominator);
  const fraction = `${numerator / divisor}/${denominator / divisor}`;
  return whole > 0 ? `${sign}${whole} ${fraction}` : `${sign}${fraction}`;
}

export function formatLengthInput(valueMm: number, unit: LengthUnit) {
  if (unit === "in") {
    return formatFractionalInches(toUnit(valueMm, unit));
  }

  return toUnit(valueMm, unit).toFixed(getLengthDigits(valueMm, unit));
}

const UNICODE_FRACTIONS: Record<string, string> = {
  "¼": " 1/4",
  "½": " 1/2",
  "¾": " 3/4",
  "⅐": " 1/7",
  "⅑": " 1/9",
  "⅒": " 1/10",
  "⅓": " 1/3",
  "⅔": " 2/3",
  "⅕": " 1/5",
  "⅖": " 2/5",
  "⅗": " 3/5",
  "⅘": " 4/5",
  "⅙": " 1/6",
  "⅚": " 5/6",
  "⅛": " 1/8",
  "⅜": " 3/8",
  "⅝": " 5/8",
  "⅞": " 7/8",
};

function normalizeFractionText(rawValue: string) {
  return rawValue
    .replace(/[¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, (match) => {
      return UNICODE_FRACTIONS[match] ?? match;
    })
    .replace(/\u2044/g, "/");
}

function parseFractionalNumber(rawValue: string) {
  const normalized = normalizeFractionText(rawValue)
    .toLowerCase()
    .replace(/inches|inch|in|cm|mm|["']/g, "")
    .replace(/(\d+)(st|nd|rd|th)\b/g, "$1")
    .replace(/\bths?\b/g, "")
    .trim();
  const sign = normalized.startsWith("-") ? -1 : 1;
  const cleaned = normalized
    .replace(/[+-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return null;
  }

  let total = 0;
  for (const part of cleaned.split(" ")) {
    if (!part) {
      continue;
    }
    if (part.includes("/")) {
      const [numerator, denominator] = part.split("/").map(Number);
      if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
        return null;
      }
      total += numerator / denominator;
    } else {
      const parsed = Number(part);
      if (!Number.isFinite(parsed)) {
        return null;
      }
      total += parsed;
    }
  }

  return total * sign;
}

export function stepLengthInput(
  valueMm: number,
  unit: LengthUnit,
  fallbackStepMm: number,
  direction: -1 | 1,
  preferFineStep = false,
) {
  const value = toUnit(valueMm, unit);
  const fallbackStep = toUnit(fallbackStepMm, unit);
  const step =
    unit === "in" && !preferFineStep
      ? 1 / getFractionalInchStepDenominator(value)
      : fallbackStep;

  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) {
    return valueMm;
  }

  const ratio = value / step;
  const index =
    direction > 0
      ? Math.floor(ratio + FRACTIONAL_INCH_EPSILON) + 1
      : Math.ceil(ratio - FRACTIONAL_INCH_EPSILON) - 1;

  return fromUnit(Number((index * step).toFixed(6)), unit);
}

export function parseLengthInput(rawValue: string, unit: LengthUnit) {
  const cleaned = rawValue
    .toLowerCase()
    .replace(/inches|inch|in|cm|mm|["']/g, "")
    .trim();
  const parsed = unit === "in" ? parseFractionalNumber(rawValue) : Number(cleaned);
  if (!cleaned) {
    return null;
  }
  if (parsed === null || !Number.isFinite(parsed)) {
    return null;
  }
  return fromUnit(parsed, unit);
}
