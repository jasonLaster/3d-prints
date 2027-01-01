// Sizes of bought parts that prints are often designed around. All in mm.
// Sources and how each number is used: docs/parts-kit.md.

const INCH = 25.4;

export type HardwareKind = "magnet" | "insert" | "nut" | "bolt-head" | "socket-screw" | "flat-screw" | "bearing";

type Base = {
  /** Written to links and saved versions. Never reuse or change one. */
  id: number;
  label: string;
};
export type Hardware = Base &
  (
    | { kind: "magnet"; diameter: number; height: number }
    /** `hole` is the supplier's recommended hole for melting the insert in. */
    | { kind: "insert"; hole: number; outer: number; length: number; minimumWall: number }
    /** `shaft` is the normal-fit clearance hole for the bolt. */
    | { kind: "nut" | "bolt-head"; acrossFlats: number; height: number; shaft: number }
    | { kind: "socket-screw" | "flat-screw"; head: number; height: number; shaft: number }
    | { kind: "bearing"; bore: number; outer: number; width: number }
  );

/** Normal-fit holes: ISO 273 medium, and ASME B18.2.8 for inch sizes. */
const SHAFT = { M3: 3.4, M4: 4.5, M5: 5.5, M6: 6.6, M8: 9, quarter: (9 / 32) * INCH, fiveSixteenths: (11 / 32) * INCH };

export const HARDWARE: Hardware[] = [
  { id: 1, kind: "magnet", label: "3 × 1 mm magnet", diameter: 3, height: 1 },
  { id: 2, kind: "magnet", label: "6 × 2 mm magnet", diameter: 6, height: 2 },
  { id: 3, kind: "magnet", label: "6 × 3 mm magnet", diameter: 6, height: 3 },
  { id: 4, kind: "magnet", label: "8 × 3 mm magnet", diameter: 8, height: 3 },
  { id: 5, kind: "magnet", label: "10 × 3 mm magnet", diameter: 10, height: 3 },

  { id: 10, kind: "insert", label: "M3 heat-set insert", hole: 4, outer: 4.6, length: 5.8, minimumWall: 1.6 },
  { id: 11, kind: "insert", label: "M4 heat-set insert", hole: 5.6, outer: 6.3, length: 8.2, minimumWall: 1.6 },
  { id: 12, kind: "insert", label: "M5 heat-set insert", hole: 6.4, outer: 7.1, length: 5.8, minimumWall: 1.6 },
  { id: 13, kind: "insert", label: "M6 heat-set insert", hole: 7.6, outer: 8.4, length: 12, minimumWall: 1.6 },
  { id: 14, kind: "insert", label: "1/4-20 heat-set insert", hole: 0.323 * INCH, outer: 0.375 * INCH, length: 0.5 * INCH, minimumWall: 1.6 },

  { id: 20, kind: "nut", label: "M3 hex nut", acrossFlats: 5.5, height: 2.4, shaft: SHAFT.M3 },
  { id: 21, kind: "nut", label: "M4 hex nut", acrossFlats: 7, height: 3.2, shaft: SHAFT.M4 },
  { id: 22, kind: "nut", label: "M5 hex nut", acrossFlats: 8, height: 4.7, shaft: SHAFT.M5 },
  { id: 23, kind: "nut", label: "M6 hex nut", acrossFlats: 10, height: 5.2, shaft: SHAFT.M6 },
  { id: 24, kind: "nut", label: "M8 hex nut", acrossFlats: 13, height: 6.8, shaft: SHAFT.M8 },
  { id: 25, kind: "nut", label: "1/4-20 hex nut", acrossFlats: (7 / 16) * INCH, height: (7 / 32) * INCH, shaft: SHAFT.quarter },
  { id: 26, kind: "nut", label: "5/16-18 hex nut", acrossFlats: (1 / 2) * INCH, height: (17 / 64) * INCH, shaft: SHAFT.fiveSixteenths },

  { id: 30, kind: "bolt-head", label: "M6 hex bolt head", acrossFlats: 10, height: 4, shaft: SHAFT.M6 },
  { id: 31, kind: "bolt-head", label: "M8 hex bolt head", acrossFlats: 13, height: 5.3, shaft: SHAFT.M8 },
  { id: 32, kind: "bolt-head", label: "1/4-20 hex bolt head", acrossFlats: (7 / 16) * INCH, height: (5 / 32) * INCH, shaft: SHAFT.quarter },
  { id: 33, kind: "bolt-head", label: "5/16-18 hex bolt head", acrossFlats: (1 / 2) * INCH, height: (13 / 64) * INCH, shaft: SHAFT.fiveSixteenths },

  { id: 40, kind: "socket-screw", label: "M3 socket-head screw", head: 5.5, height: 3, shaft: SHAFT.M3 },
  { id: 41, kind: "socket-screw", label: "M4 socket-head screw", head: 7, height: 4, shaft: SHAFT.M4 },
  { id: 42, kind: "socket-screw", label: "M5 socket-head screw", head: 8.5, height: 5, shaft: SHAFT.M5 },
  { id: 43, kind: "socket-screw", label: "M6 socket-head screw", head: 10, height: 6, shaft: SHAFT.M6 },

  { id: 50, kind: "flat-screw", label: "M3 flat-head screw", head: 6, height: 1.7, shaft: SHAFT.M3 },
  { id: 51, kind: "flat-screw", label: "M4 flat-head screw", head: 8, height: 2.3, shaft: SHAFT.M4 },
  { id: 52, kind: "flat-screw", label: "M5 flat-head screw", head: 10, height: 2.8, shaft: SHAFT.M5 },

  { id: 60, kind: "bearing", label: "623 bearing (3 × 10 × 4)", bore: 3, outer: 10, width: 4 },
  { id: 61, kind: "bearing", label: "625 bearing (5 × 16 × 5)", bore: 5, outer: 16, width: 5 },
  { id: 62, kind: "bearing", label: "608 bearing (8 × 22 × 7)", bore: 8, outer: 22, width: 7 },
  { id: 63, kind: "bearing", label: "688 bearing (8 × 16 × 5)", bore: 8, outer: 16, width: 5 },
];

export const HARDWARE_GROUPS: { title: string; kinds: HardwareKind[] }[] = [
  { title: "Magnets", kinds: ["magnet"] },
  { title: "Heat-set inserts", kinds: ["insert"] },
  { title: "Nuts", kinds: ["nut"] },
  { title: "Hex bolt heads", kinds: ["bolt-head"] },
  { title: "Screws", kinds: ["socket-screw", "flat-screw"] },
  { title: "Bearings", kinds: ["bearing"] },
];

export function getHardware(id: number): Hardware {
  const item = HARDWARE.find((entry) => entry.id === Math.round(id));
  if (!item) throw new Error(`Unknown hardware id ${id}`);
  return item;
}

/**
 * Starting gap in mm, added to the pocket's diameter or width across flats.
 * Guesses until a print says otherwise: use the gauge, then pass your own.
 */
export const STARTING_GAP: Record<HardwareKind, number> = {
  magnet: 0.2,
  insert: 0,
  nut: 0.2,
  "bolt-head": 0.3,
  "socket-screw": 0,
  "flat-screw": 0,
  bearing: 0.1,
};
