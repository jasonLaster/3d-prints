import * as THREE from "three";
import { SegmentedControl } from "../../inspector/SegmentedControl";
import { definePrint, lengths, lengthsWith, type InspectorProps, type ParameterSpecs } from "../definition";
import {
  createSandpaperBoxFitTestGeometry,
  createSandpaperBoxGeometry,
  createSandpaperBoxLidTestGeometry,
  createSandpaperBoxPartGeometries,
  createSandpaperBoxPreviewParts,
  createSandpaperBoxPinGeometries,
  createSandpaperBoxQuickTestGeometries,
  DIVIDER_SLOT_KEYS,
  getSandpaperBoxAuditValue,
  getSandpaperBoxDimensions,
  getSandpaperBoxParameterLimits,
  getSandpaperBoxSpec,
  getSandpaperBoxStatusItems,
  resolveDividerSlots,
  updateSandpaperBoxGuide,
  type SandpaperBoxModelDefinition,
} from "../sandpaperBox";
import { getParam } from "../shared";
import type { ModelParams } from "../types";
import { compactNumber } from "./shared";

/** Two dividers never share a slot; the one that moved pushes the others. */
function settleDividers(params: ModelParams, movedKey?: string): ModelParams {
  const slots = resolveDividerSlots(params, Math.max(0, DIVIDER_SLOT_KEYS.indexOf(movedKey ?? "")));
  return { ...params, ...Object.fromEntries(slots.map((slot, i) => [DIVIDER_SLOT_KEYS[i], slot])) };
}

function LidPreview({ assemblyMode, onAssemblyModeChange }: InspectorProps<SandpaperBoxModelDefinition>) {
  return (
    <>
      <SegmentedControl
        className="assembly-preview-control"
        name="Box preview"
        onChange={onAssemblyModeChange}
        options={[
          { value: "box", label: "Empty" },
          { value: "assembled", label: "Filled" },
          { value: "lid-open", label: "Lid open" },
          { value: "lid", label: "Lid closed" },
        ]}
        value={assemblyMode}
      />
      <p className="parameter-derived-note">The lid and sandpaper are shown for reference. Exports contain the base and a divider.</p>
    </>
  );
}

export const sandpaperBox = definePrint<SandpaperBoxModelDefinition>({
  viewer: "sandpaper-box-v1",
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
    ...lengthsWith({ fine: true }, "dividerThickness", "slotClearance", "ribDepth", "wallThickness"),
    hingeMounts: { kind: "toggle", label: "Hinge knuckles for a future lid" },
  },
  limits: getSandpaperBoxParameterLimits,
  afterChange: (next, { key }) => settleDividers(next, key),
  afterLoad: (params) => settleDividers(params),
  dimensions: getSandpaperBoxDimensions,
  audit: getSandpaperBoxAuditValue,
  status: getSandpaperBoxStatusItems,
  scene: {
    body: { create: createSandpaperBoxGeometry },
    parts: ({ params, config, assemblyMode }) => createSandpaperBoxPreviewParts(params, config, assemblyMode),
    materials: { body: { color: "#5f7f9e" }, accent: { color: "#e8e4da" } },
    guide: updateSandpaperBoxGuide,
  },
  initialAssemblyMode: "assembled",
  camera: {
    target: (_params, _config, { height }) => new THREE.Vector3(0, 0, height * 0.8),
    fitWidth: true,
  },
  thumbnail: { body: () => ({ color: "#5f7f9e" }) },
  handles: [
    {
      parameter: "discDiameter",
      label: "Disc size",
      at: (params, config) => {
        const { minY, rim } = getSandpaperBoxSpec(params, config);
        return [0, minY, rim];
      },
    },
    {
      parameter: "length",
      label: "Length",
      at: (params, config) => [getParam(params, "length") / 2, 0, getSandpaperBoxSpec(params, config).rim / 2],
    },
    {
      parameter: "dividerRise",
      label: "Divider height",
      at: (params, config) => {
        const { dividerXs, dividerRise, rim } = getSandpaperBoxSpec(params, config);
        return [dividerXs[dividerXs.length - 1], 0, rim + dividerRise];
      },
    },
  ],
  export: {
    fileName: (params, config) => {
      const size = (key: string) => compactNumber(getParam(params, key));
      return `${config.export.filePrefix}-disc-${size("discDiameter")}-length-${size("length")}-pitch-${size("slotPitch")}.stl`;
    },
    parts: createSandpaperBoxPartGeometries,
    label: "Export base & divider STLs",
    extras: [
      {
        label: "Export quick rim & hinge test",
        files: ({ params, config, baseName }) =>
          createSandpaperBoxQuickTestGeometries(params, config).map(({ key, geometry }) => ({
            fileName: `${baseName}-${key}.stl`,
            meshes: [{ geometry }],
          })),
      },
      {
        label: "Export snap-in hinge pins",
        files: ({ config, baseName }) =>
          createSandpaperBoxPinGeometries(config).map(({ key, geometry }) => ({
            fileName: `${baseName}-${key}.stl`,
            meshes: [{ geometry }],
          })),
      },
      {
        label: "Export fit test & lid slice",
        files: ({ params, config, baseName }) => [
          { fileName: `${baseName}-fit-test.stl`, meshes: [{ geometry: createSandpaperBoxFitTestGeometry(params, config) }] },
          { fileName: `${baseName}-lid-test.stl`, meshes: [{ geometry: createSandpaperBoxLidTestGeometry(params, config) }] },
        ],
      },
    ],
  },
  inspector: {
    sections: [{ title: "Box preview", Content: LidPreview }],
    notes: {
      title: "Print set",
      items: [
        "Print 1 base, flat side down, no supports",
        "Print 1 divider STL for each divider you want, flat on the plate",
        "Print the fit test, its lid slice and one divider first. Notches mark its slots: 1 is 0.4 mm of clearance, 2 is 0.6 mm, 3 is 0.8 mm",
        "The lid is not printed yet. The base already has hinge knuckles for it, sized for 3 mm pins or M3 screws",
      ],
      paragraphs: [
        "Stand the discs on edge and drop a divider into whichever slot is next to the stack. Divider numbers below count slots from the left end. Moving a divider here only changes the preview, so you can plan a layout without reprinting.",
      ],
    },
  },
});
