import * as THREE from "three";
import { formatLength } from "../../units";
import { definePrint, lengths, lengthsWith } from "../definition";
import {
  createRouterTenonJigDeckGeometry,
  createRouterTenonJigPartGeometries,
  createRouterTenonJigPreviewParts,
  getRouterTenonJigAuditValue,
  getRouterTenonJigDimensions,
  getRouterTenonJigHandle,
  getRouterTenonJigParameterLimits,
  getRouterTenonJigSpec,
  updateRouterTenonJigGuide,
} from "../routerTenonJig";
import { getParam } from "../shared";
import type { RouterTenonJigModelDefinition } from "../types";
import { compactNumber } from "./shared";

export const routerTenonJig = definePrint<RouterTenonJigModelDefinition>({
  viewer: "router-tenon-jig-v1",
  kernels: ["csg"],
  parameters: {
    assemblyView: {
      kind: "choice",
      style: "segmented",
      name: "Tenon jig view",
      options: [
        { value: 0, label: "Routing" },
        { value: 1, label: "Setting the length" },
      ],
      linkedAsLength: true,
    },
    activeGuidePair: {
      kind: "choice",
      title: "Pass",
      name: "Tenon pass",
      options: [
        { value: 0, label: "Faces", caption: "Stock flat" },
        { value: 1, label: "Edges", caption: "Stock on edge" },
      ],
      hint: "Cut both faces first, then turn the stock on edge for the short shoulders.",
      linkedAsLength: true,
    },
    ...lengths("tenonThickness", "tenonWidth", "tenonLength"),
    tenonAllowance: { kind: "length", fine: true, decimalInches: true, fineMetric: true, hint: "Left on the tenon, so you can plane it to fit its mortise." },
    ...lengthsWith({ fine: true, decimalInches: true, fineMetric: true }, "routerCutterDiameter", "guideBushingDiameter"),
    routerBaseDiameter: { kind: "length", hint: "Preview only." },
    workpieceWidth: { kind: "length", hint: "Measure it. The depth gauge depends on it." },
    workpieceThickness: { kind: "length", fine: true, decimalInches: true, hint: "Measure it. The depth gauge depends on it." },
    ...lengths("deckThickness", "jawDepth"),
  },
  presets: {
    title: "Common tenons · T × W × L",
    name: "Common tenon presets",
    hint: "Starting points. Check your own bit and bushing, and cut a test in scrap first.",
    items: ({ presets }) =>
      presets.map(({ label, tenonThickness, tenonWidth, tenonLength }) => ({
        label,
        caption: "T × W × L",
        values: { tenonThickness, tenonWidth, tenonLength },
      })),
  },
  limits: getRouterTenonJigParameterLimits,
  dimensions: getRouterTenonJigDimensions,
  audit: getRouterTenonJigAuditValue,
  status: (params, unit, config) => {
    const spec = getRouterTenonJigSpec(params, config);
    const f = (value: number) => formatLength(value, unit);
    return [
      `Tenon ${f(spec.tenonThickness)} T × ${f(spec.tenonWidth)} W × ${f(spec.tenonLength)} L`,
      `Stock ${f(spec.stockWidth)} × ${f(spec.stockThickness)}`,
      `Bit out ${f(spec.thickness + spec.depth)} for the ${spec.edgePass ? "edges" : "faces"}`,
    ];
  },
  scene: {
    body: { create: createRouterTenonJigDeckGeometry },
    parts: ({ params, config }) => createRouterTenonJigPreviewParts(params, config),
    materials: { body: { color: "#4a7fb8" } },
    guide: updateRouterTenonJigGuide,
  },
  camera: {
    target: () => new THREE.Vector3(-20, 0, 5),
    fitWidth: true,
    iso: ({ distance }) => [distance * 0.85, -distance * 0.9, distance * 0.85],
  },
  thumbnail: { body: () => ({ color: "#4a7fb8" }) },
  handles: (["tenonLength", "workpieceWidth", "workpieceThickness", "deckThickness", "jawDepth"] as const).map((parameter) => ({
    parameter,
    label: { tenonLength: "Tenon length", workpieceWidth: "Stock width", workpieceThickness: "Stock thickness", deckThickness: "Deck thickness", jawDepth: "Jaw depth" }[parameter],
    at: (params, config) => getRouterTenonJigHandle(parameter, params, config),
  })),
  export: {
    fileName: (params, config) => {
      const size = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-${size("tenonThickness")}x${size("tenonWidth")}x${size("tenonLength")}-stock-${size("workpieceWidth")}x${size("workpieceThickness")}-bit-${size("routerCutterDiameter")}-bushing-${size("guideBushingDiameter")}.stl`;
    },
    parts: createRouterTenonJigPartGeometries,
    label: "Export deck, jaw, stop & gauge STLs",
  },
  inspector: {
    notes: {
      title: "Hardware & use",
      items: [
        "Print the jaw twice. For another tenon or stock size, print another length stop and depth gauge only",
        "Jaws: 4 M5 × 25 mm socket-head screws, 4 M5 nuts, 4 wide M5 washers (15 mm, DIN 9021)",
        "You need a trim router with a guide bushing, a flat-bottomed bit, and a bench vise",
      ],
      steps: [
        "Slide an M5 nut into the side of each jaw hole. Hang both jaws under the deck and leave their screws loose.",
        "Lay the stock flat under the deck. Set each jaw to the mark for the stock's width, at the back of the deck.",
        "Put the length stop in the window, against the far side. Push the end of the stock up to it.",
        "Close the vise on the lower part of the jaws, behind the window, and tighten the four screws. Keep the vise and the bench top lower than the bit will reach. Lift the length stop out.",
        "Stand the depth gauge on the router's base and raise the bit to the step marked T.",
        "Start at the end of the stock and work back in light passes, until the bushing runs along the near edge of the window. That edge is the shoulder.",
        "Turn the stock over, set the length again, and cut the other face. The tenon is now centered.",
        "Stand the stock on edge, set the jaws to its thickness, and cut both edges with the bit at the step marked W.",
      ],
      paragraphs: [
        "The tenon's thickness is the stock's thickness minus two equal cuts. Measure the stock, and mill all the pieces of a batch to the same size.",
        "Keep the router's weight over the stock. The far side of the window only keeps it from tipping.",
        "The jig has not been test printed yet. Cut the first tenon in scrap and measure it.",
      ],
    },
  },
});
