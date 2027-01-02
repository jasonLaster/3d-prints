import * as THREE from "three";
import { SegmentedControl } from "../../inspector/SegmentedControl";
import { definePrint, lengths, lengthsWith, type InspectorProps, type ParameterSpecs, type PrintDefinition } from "../definition";
import {
  createSandpaperBoxFitTestGeometry,
  createSandpaperBoxGeometry,
  createSandpaperBoxLatchTestGeometries,
  createSandpaperBoxLidPartGeometries,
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

const hasNoLatch = (params: ModelParams) => getParam(params, "hingeMounts") < 0.5 || getParam(params, "magnetLatch") < 0.5;

const LID_EXPORT = "Export lid & hinge pin";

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
      <p className="parameter-derived-note">The sandpaper is shown for reference. The lid and its hinge pins have their own export in the actions menu.</p>
    </>
  );
}

const solidBox: PrintDefinition<SandpaperBoxModelDefinition> = {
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
    dividerOpenings: { kind: "toggle", label: "Openings in the dividers" },
    ...lengthsWith({ fine: true }, "dividerThickness", "slotClearance", "ribDepth", "wallThickness"),
    hingeMounts: { kind: "toggle", label: "Hinge knuckles for the lid" },
    magnetLatch: { kind: "toggle", label: "Magnet lip to hold the lid shut", hidden: (params) => getParam(params, "hingeMounts") < 0.5 },
    magnetDiameter: { kind: "length", fine: true, hidden: hasNoLatch },
    magnetThickness: { kind: "length", fine: true, hidden: hasNoLatch },
    snapPinDiameter: { kind: "length", fine: true, hidden: (params) => getParam(params, "hingeMounts") < 0.5 },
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
        const { outerRadius, rim } = getSandpaperBoxSpec(params, config);
        return [0, -outerRadius, rim];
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
        const { dividerXs, dividerRise, dividerSink, rim } = getSandpaperBoxSpec(params, config);
        return [dividerXs[dividerXs.length - 1], 0, rim - dividerSink + dividerRise];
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
        label: LID_EXPORT,
        files: ({ params, config, baseName }) =>
          createSandpaperBoxLidPartGeometries(params, config).map(({ key, geometry }) => ({
            fileName: `${baseName}-${key}.stl`,
            meshes: [{ geometry }],
          })),
      },
      {
        label: "Export quick rim & hinge test",
        files: ({ params, config, baseName }) =>
          createSandpaperBoxQuickTestGeometries(params, config).map(({ key, geometry }) => ({
            fileName: `${baseName}-${key}.stl`,
            meshes: [{ geometry }],
          })),
      },
      {
        label: "Export hinge pin size test",
        files: ({ config, baseName }) =>
          createSandpaperBoxPinGeometries(config).map(({ key, geometry }) => ({
            fileName: `${baseName}-${key}.stl`,
            meshes: [{ geometry }],
          })),
      },
      {
        label: "Export magnet lip test",
        files: ({ params, config, baseName }) =>
          createSandpaperBoxLatchTestGeometries(params, config).map(({ key, geometry }) => ({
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
        "The lid is optional and can come later: 1 lid, flat side down, and 2 hinge pins, lying flat. A 3 mm rod or M3 × 40 screw also fits the hinge",
        "The latch needs 2 disc magnets, 8 × 3 mm unless you change the size. Glue one into the base lip. Let the other snap on to it, mark its outer face, and glue it into the lid lip marked face down in the pocket, so the two attract",
      ],
      paragraphs: [
        "Stand the discs on edge and drop a divider into whichever slot is next to the stack. Divider numbers below count slots from the left end. Moving a divider here only changes the preview, so you can plan a layout without reprinting.",
      ],
    },
  },
};

export const sandpaperBox = definePrint(solidBox);

/** The same box with hexagon windows. It shares everything but its mesh settings, test prints and notes. */
export const sandpaperBoxMesh = definePrint<SandpaperBoxModelDefinition>({
  ...solidBox,
  viewer: "sandpaper-box-mesh-v1",
  parameters: { ...solidBox.parameters, ...lengthsWith({ fine: true }, "meshCell", "meshWeb") },
  export: {
    ...solidBox.export,
    extras: solidBox.export.extras?.filter(({ label }) => label === LID_EXPORT),
  },
  inspector: {
    ...solidBox.inspector,
    notes: {
      title: "Print set",
      items: [
        "An open mesh does not keep dust out. For that, print the solid Sandpaper Disc Box",
        "Print 1 base and 1 lid, flat side down, no supports, and 2 hinge pins, lying flat. A 3 mm rod or M3 × 40 screw also fits the hinge",
        "Print 1 divider STL for each divider you want, flat on the plate",
        "At the default sizes the dividers, lid and pins also fit the solid box, and the solid box's fit test, pin test and magnet test apply here",
        "The latch needs 2 disc magnets, 8 × 3 mm unless you change the size. Glue one into the base lip. Let the other snap on to it, mark its outer face, and glue it into the lid lip marked face down in the pocket, so the two attract",
      ],
      paragraphs: [
        "Discs stand on a solid strip along the middle of the floor, so thin ones cannot fall through. Window size is a target: windows stretch a little to fill each wall evenly. Larger windows print faster, smaller ones look more like a mesh.",
      ],
    },
  },
});
