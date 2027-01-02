import * as THREE from "three";
import { formatLength } from "../../units";
import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createRouterMortiseJigDeckGeometry,
  createRouterMortiseJigPartGeometries,
  createRouterMortiseJigPreviewParts,
  getRouterMortiseJigAuditValue,
  getRouterMortiseJigDimensions,
  getRouterMortiseJigHandle,
  getRouterMortiseJigParameterLimits,
  getRouterMortiseJigSpec,
  updateRouterMortiseJigGuide,
} from "../routerMortiseJig";
import { getParam } from "../shared";
import type { RouterMortiseJigModelDefinition } from "../types";
import { compactNumber } from "./shared";

export const routerMortiseJig = definePrint<RouterMortiseJigModelDefinition>({
  viewer: "router-mortise-jig-v1",
  kernels: ["csg"],
  parameters: {
    assemblyView: {
      kind: "choice",
      style: "segmented",
      name: "Mortise jig view",
      options: [
        { value: 0, label: "With router" },
        { value: 1, label: "Jig only" },
      ],
      linkedAsLength: true,
    },
    ...lengths("mortiseWidth", "mortiseLength", "mortiseDepth"),
    ...lengthsWith({ fine: true, decimalInches: true, fineMetric: true }, "routerBitDiameter", "guideBushingDiameter"),
    templateWiggle: { kind: "length", fine: true, decimalInches: true, fineMetric: true, hint: "Lets the bushing slide. It also makes the mortise this much bigger." },
    routerBaseDiameter: { kind: "length", hint: "Preview only." },
    workpieceWidth: { kind: "length", hint: "Preview only. The jaws slide to fit." },
    stockThickness: { kind: "length", hint: "Preview only." },
    ...lengths("deckThickness", "jawDepth"),
    ...lengthsWith({ fine: true, decimalInches: true, fineMetric: true }, "templateClearance"),
  },
  presets: {
    title: "Common mortises",
    name: "Common mortise presets",
    hint: "Starting points. Check your own bit and bushing, and cut a test in scrap first.",
    items: ({ presets }) =>
      presets.map(({ label, mortiseWidth, mortiseLength, routerBitDiameter }) => ({
        label,
        caption: `${routerBitDiameter} mm bit`,
        values: { mortiseWidth, mortiseLength, routerBitDiameter },
      })),
  },
  limits: getRouterMortiseJigParameterLimits,
  dimensions: getRouterMortiseJigDimensions,
  audit: getRouterMortiseJigAuditValue,
  status: (params, unit, config) => {
    const spec = getRouterMortiseJigSpec(params, config);
    const f = (value: number) => formatLength(value, unit);
    return [
      `Mortise ${f(spec.width)} × ${f(spec.length)}`,
      `Opening ${f(spec.openingWidth)} × ${f(spec.openingLength)}`,
      `Stock ${f(spec.stock)}`,
      `Bit out ${f(spec.projection)}`,
    ];
  },
  scene: {
    body: { create: createRouterMortiseJigDeckGeometry },
    parts: ({ params, config }) => createRouterMortiseJigPreviewParts(params, config),
    materials: { body: { color: "#4a7fb8" } },
    guide: updateRouterMortiseJigGuide,
  },
  camera: {
    target: () => new THREE.Vector3(0, 0, 10),
    fitWidth: true,
    iso: ({ distance }) => [distance * 0.75, -distance * 0.95, distance * 0.85],
  },
  thumbnail: { body: () => ({ color: "#4a7fb8" }) },
  handles: [
    { parameter: "workpieceWidth", label: "Stock width", at: (params, config) => getRouterMortiseJigHandle("workpieceWidth", params, config) },
    { parameter: "deckThickness", label: "Deck thickness", at: (params, config) => getRouterMortiseJigHandle("deckThickness", params, config) },
    { parameter: "jawDepth", label: "Jaw depth", at: (params, config) => getRouterMortiseJigHandle("jawDepth", params, config) },
  ],
  export: {
    fileName: (params, config) => {
      const size = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${size("mortiseWidth")}x${size("mortiseLength")}-bit-${size("routerBitDiameter")}-bushing-${size("guideBushingDiameter")}.stl`;
    },
    parts: createRouterMortiseJigPartGeometries,
    label: "Export deck, template, jaw & gauge STLs",
  },
  inspector: {
    notes: {
      title: "Hardware & use",
      items: [
        "Print the jaw twice. For another mortise, print another template and depth gauge only",
        "Jaws: 4 M5 × 25 mm socket-head screws, 4 M5 nuts, 4 wide M5 washers (15 mm, DIN 9021)",
        "Template: 4 M4 × 12 mm flat-head screws, 4 M4 nuts",
        "You need a trim router with a guide bushing, and a bench vise or two clamps",
      ],
      steps: [
        "Press the M4 nuts into the underside of the deck and screw the template in. Slide an M5 nut into the side of each jaw hole.",
        "Hang both jaws under the deck and leave their screws loose. Set each jaw's inner face to the mark for your stock width, at both ends of the deck.",
        "Draw the middle of the mortise across the stock. Lay the jig on it and line the notches in the template up with your lines.",
        "Close the vise on the jaws, with the stock between them. Then tighten the four screws.",
        "Stand the depth gauge on the router's base and raise the bit to its top.",
        "Start the router with the bit clear of the wood. Cut 3 to 5 mm deeper on each round, keep the bushing against the template, and clear the chips.",
        "For a mortise that is exactly centered, turn the jig end for end and take a last light pass.",
      ],
      paragraphs: [
        "Each template fits one bushing and one bit, which are engraved on it. With another pair the mortise comes out a different size.",
        "The jig has not been test printed yet. Cut the first mortise in scrap and measure it.",
      ],
    },
  },
});
