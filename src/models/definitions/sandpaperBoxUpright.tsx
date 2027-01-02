import * as THREE from "three";
import { SegmentedControl } from "../../inspector/SegmentedControl";
import { definePrint, lengths, lengthsWith, type InspectorProps, type ParameterSpecs } from "../definition";
import { DIVIDER_SLOT_KEYS } from "../sandpaperBox";
import {
  createSandpaperBoxUprightGeometry,
  createSandpaperBoxUprightMagnetTestGeometries,
  createSandpaperBoxUprightPartGeometries,
  createSandpaperBoxUprightPreviewParts,
  createSandpaperBoxUprightTestGeometries,
  getSandpaperBoxUprightAuditValue,
  getSandpaperBoxUprightDimensions,
  getSandpaperBoxUprightParameterLimits,
  getSandpaperBoxUprightSpec,
  getSandpaperBoxUprightStatusItems,
  settleUprightDividers,
  updateSandpaperBoxUprightGuide,
  type SandpaperBoxUprightModelDefinition,
} from "../sandpaperBoxUpright";
import { getParam } from "../shared";
import type { ModelParams } from "../types";
import { compactNumber } from "./shared";

const isOff = (key: string) => (params: ModelParams) => getParam(params, key) < 0.5;
const hasNoLatch = (params: ModelParams) => isOff("hingeMounts")(params) || isOff("magnetLatch")(params);

function BoxPreview({ assemblyMode, onAssemblyModeChange }: InspectorProps<SandpaperBoxUprightModelDefinition>) {
  return (
    <>
      <SegmentedControl
        className="assembly-preview-control"
        name="Box preview"
        onChange={onAssemblyModeChange}
        options={[
          { value: "box", label: "Empty" },
          { value: "lid-open", label: "Lid open" },
          { value: "lid", label: "Lid closed" },
          { value: "print-layout", label: "On the bed" },
        ]}
        value={assemblyMode}
      />
      <p className="parameter-derived-note">
        The box is used lying down, as shown first. "On the bed" shows how the base and lid stand to print. The STL
        files are already turned that way.
      </p>
    </>
  );
}

export const sandpaperBoxUpright = definePrint<SandpaperBoxUprightModelDefinition>({
  viewer: "sandpaper-box-upright-v1",
  kernels: ["csg"],
  parameters: {
    ...lengths("discDiameter", "discGap", "length"),
    dividerCount: { kind: "count" },
    ...Object.fromEntries(
      DIVIDER_SLOT_KEYS.map((key, index): [string, ParameterSpecs[string]] => [
        key,
        { kind: "count", hidden: (params) => getParam(params, "dividerCount") < index + 1 },
      ]),
    ),
    ...lengths("dividerRise", "slotPitch"),
    dividerOpenings: { kind: "toggle", label: "Openings in the dividers" },
    ...lengthsWith({ fine: true }, "dividerThickness", "slotClearance", "ribDepth", "wallThickness"),
    mesh: { kind: "toggle", label: "Hexagon windows in the floor and lid" },
    meshCell: { kind: "length", hidden: isOff("mesh") },
    meshWeb: { kind: "length", fine: true, hidden: isOff("mesh") },
    hingeMounts: { kind: "toggle", label: "Hinge knuckles for the lid" },
    magnetLatch: { kind: "toggle", label: "Magnet lip to hold the lid shut", hidden: isOff("hingeMounts") },
    magnetDiameter: { kind: "length", fine: true, hidden: hasNoLatch },
    magnetThickness: { kind: "length", fine: true, hidden: hasNoLatch },
    snapPinDiameter: { kind: "length", fine: true, hidden: isOff("hingeMounts") },
  },
  limits: getSandpaperBoxUprightParameterLimits,
  afterChange: (next, { key, config }) => settleUprightDividers(next, config, key),
  afterLoad: (params, config) => settleUprightDividers(params, config),
  dimensions: getSandpaperBoxUprightDimensions,
  audit: getSandpaperBoxUprightAuditValue,
  status: getSandpaperBoxUprightStatusItems,
  scene: {
    body: { create: createSandpaperBoxUprightGeometry },
    placeBody: ({ assemblyMode }) => ({ visible: assemblyMode !== "print-layout" }),
    parts: ({ params, config, assemblyMode }) => createSandpaperBoxUprightPreviewParts(params, config, assemblyMode),
    materials: { body: { color: "#5f7f9e" }, accent: { color: "#e8e4da" } },
    guide: updateSandpaperBoxUprightGuide,
    // The saved STL stands on its end, so it cannot be laid over the box.
    original: { toggle: false, draw: false },
  },
  initialAssemblyMode: "lid-open",
  camera: {
    // Leaves room above the box for the open lid.
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height * 1.6),
    iso: ({ distance }) => [distance * 0.62, -distance * 1.0, distance * 0.95],
    fitWidth: true,
  },
  thumbnail: { body: () => ({ color: "#5f7f9e" }) },
  handles: [
    {
      parameter: "discDiameter",
      label: "Disc size",
      at: (params, config) => {
        const { outerRadius, rim } = getSandpaperBoxUprightSpec(params, config);
        return [0, -outerRadius, rim];
      },
    },
    {
      parameter: "dividerRise",
      label: "Divider height",
      at: (params, config) => {
        const { dividerXs, dividerRise, rim } = getSandpaperBoxUprightSpec(params, config);
        return [dividerXs[dividerXs.length - 1], 0, rim + dividerRise];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const size = (key: string) => compactNumber(getParam(params, key));
      const mesh = isOff("mesh")(params) ? "" : `-mesh-${size("meshCell")}`;
      return `${config.export.filePrefix}-disc-${size("discDiameter")}-length-${size("length")}-pitch-${size("slotPitch")}${mesh}.stl`;
    },
    parts: createSandpaperBoxUprightPartGeometries,
    combined: ({ params, config }) => [{ geometry: createSandpaperBoxUprightPartGeometries(params, config)[0].geometry }],
    label: "Export all part STLs",
    extras: [
      {
        label: "Export quick slot & hinge test",
        files: ({ params, config, baseName }) =>
          createSandpaperBoxUprightTestGeometries(params, config).map(({ key, geometry }) => ({
            fileName: `${baseName}-${key}.stl`,
            meshes: [{ geometry }],
          })),
      },
      {
        label: "Export magnet lip test",
        files: ({ params, config, baseName }) =>
          createSandpaperBoxUprightMagnetTestGeometries(params, config).map(({ key, geometry }) => ({
            fileName: `${baseName}-${key}.stl`,
            meshes: [{ geometry }],
          })),
      },
    ],
  },
  inspector: {
    sections: [{ title: "Box preview", Content: BoxPreview }],
    notes: {
      title: "Print set",
      items: [
        "Print 1 base and 1 lid together on one plate, each standing on its closed end, no supports",
        "Print 1 end plate, 2 hinge pins and a divider for each section you want to split, all lying flat",
        "Print the quick test first. Notches in its free edge mark the slots: 1 is 0.4 mm of clearance, 2 is 0.6 mm, 3 is 0.8 mm. It also has a slot for the end plate and a real hinge",
        "Drop the end plate into the last slot, at the open end. No glue: the slot holds it and the closed lid keeps it in",
        "Push both hinge pins in from the open end. A 3 mm rod or M3 × 40 screw also fits",
        "The latch needs 2 disc magnets, 8 × 3 mm unless you change the size. Glue one into the base lip. Let the other snap on to it, mark its outer face, and glue it into the lid lip marked face down in the pocket, so the two attract",
      ],
      paragraphs: [
        "Hinge pins swap with the lying-down Sandpaper Disc Box's. Dividers do not: its slots are 0.3 mm deeper.",
        "Layers run across the box, so a hard knock on a thin wall can split it along a layer. The hexagon windows save filament but not time, and they let dust in.",
      ],
    },
  },
});
