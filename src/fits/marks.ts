import type { JointType } from "./library";

// Permanent coupon marks. A mark is a joint letter plus the clearance in
// hundredths of a millimeter, so V20 is a dovetail with 0.20 mm per flank.
// Printed coupons outlive the code: never change what an existing letter means.

export type CouponJoint = Exclude<JointType, "runner-slot">;

export type CouponFamily = {
  letter: string;
  clearancesMm: number[];
  engagedLengthMm: number;
  fileName: string;
  howToTest: string;
};

export const COUPON_FAMILIES: Record<CouponJoint, CouponFamily> = {
  "sliding-dovetail": {
    letter: "V",
    clearancesMm: [0.2, 0.25, 0.3, 0.35, 0.4],
    engagedLengthMm: 25,
    fileName: "fit-coupon-dovetail.stl",
    howToTest: "Slide each marked key into the grooved block.",
  },
  "round-peg": {
    letter: "R",
    clearancesMm: [0.1, 0.2, 0.3, 0.4, 0.5],
    engagedLengthMm: 10,
    fileName: "fit-coupon-round-peg.stl",
    howToTest: "Push the 8 mm peg into each hole.",
  },
  "flat-tongue": {
    letter: "T",
    clearancesMm: [0.1, 0.2, 0.3, 0.4, 0.5],
    engagedLengthMm: 10,
    fileName: "fit-coupon-flat-tongue.stl",
    howToTest: "Push the 4 mm tongue into each slot.",
  },
  "shaft-hole": {
    letter: "B",
    clearancesMm: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6],
    engagedLengthMm: 10,
    fileName: "fit-coupon-bolt.stl",
    howToTest: "Push a real M5 bolt through each hole.",
  },
  "nut-pocket": {
    letter: "N",
    clearancesMm: [0.1, 0.2, 0.3, 0.4, 0.5],
    engagedLengthMm: 4.7,
    fileName: "fit-coupon-nut.stl",
    howToTest: "Press a real M5 nut (8 mm across flats) into each pocket.",
  },
};

export const COUPON_JOINTS = Object.keys(COUPON_FAMILIES) as CouponJoint[];
export const COUPON_SET_FILE_NAME = "fit-coupon-set.stl";
export const COUPON_BASE_URL = "/fit-coupons/";

export function getCouponMark(joint: CouponJoint, clearanceMm: number) {
  const hundredths = Math.round(clearanceMm * 100);
  if (Math.abs(hundredths - clearanceMm * 100) > 1e-6 || hundredths < 0 || hundredths > 99) {
    throw new Error(`No two-digit mark for ${clearanceMm} mm`);
  }
  return `${COUPON_FAMILIES[joint].letter}${String(hundredths).padStart(2, "0")}`;
}

export type MarkOption = { mark: string; clearanceMm: number; engagedLengthMm: number };

/** Older miter sled coupons: n notches mean (n + 1) × 0.05 mm per flank. */
export function getSledNotchClearance(notches: number) {
  return Number(((notches + 1) * 0.05).toFixed(2));
}

export function getMarkOptions(joint: JointType): MarkOption[] {
  if (joint === "runner-slot") return [];
  const family = COUPON_FAMILIES[joint];
  const options = family.clearancesMm.map((clearanceMm) => ({
    mark: getCouponMark(joint, clearanceMm),
    clearanceMm,
    engagedLengthMm: family.engagedLengthMm,
  }));
  if (joint === "sliding-dovetail") {
    for (let notches = 1; notches <= 7; notches += 1) {
      options.push({
        mark: `Miter sled coupon, ${notches} ${notches === 1 ? "notch" : "notches"}`,
        clearanceMm: getSledNotchClearance(notches),
        engagedLengthMm: 25,
      });
    }
  }
  return options;
}
