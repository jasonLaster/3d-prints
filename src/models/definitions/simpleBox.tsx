import type { Object3D } from "three";
import { DividerControls } from "../../inspector/DividerControls";
import { OriginalOverlayToggle } from "../../inspector/controls";
import { SegmentedControl } from "../../inspector/SegmentedControl";
import {
  definePrint,
  lengths,
  lengthsWith,
  type ExportContext,
  type HandleDefinition,
  type InspectorProps,
  type SceneContext,
  type ScenePart,
} from "../definition";
import {
  applyTrayMorph,
  createSimpleBoxLidGeometries,
  createSimpleBoxLidPrintGeometries,
  createTrayDividerGeometries,
  createTrayStackingLipGeometry,
  getGridfinityUnitCount,
  getSimpleBoxDividerTop,
  getTrayAuditValue,
  getTrayDimensions,
  getTrayParameterLimits,
  snapGridfinityDimension,
  updateTrayGuide,
} from "../japandiTray";
import { getParam } from "../shared";
import type { ModelParams, SimpleBoxModelDefinition } from "../types";
import { lengthStatus, listAllInFileName, trayHandles, turnWithTray } from "./shared";

type Box = SimpleBoxModelDefinition;

const isGridfinity = (params: ModelParams) => params.gridfinityCompatible >= 0.5;

function snapFootprint(params: ModelParams, config: Box) {
  const next = { ...params };
  for (const key of ["length", "width"]) {
    const { min, max } = getTrayParameterLimits(config, params, key);
    next[key] = snapGridfinityDimension(
      next[key],
      min,
      max,
      config.geometry.gridfinityGridSize,
    );
  }
  return next;
}

function GridfinityToggle({ config, onUpdate, params }: InspectorProps<Box>) {
  const checked = isGridfinity(params);
  const units = (key: string) => {
    const { min, max } = getTrayParameterLimits(config, params, key);
    return getGridfinityUnitCount(
      params[key],
      min,
      max,
      config.geometry.gridfinityGridSize,
    );
  };
  return (
    <div className="gridfinity-option">
      <OriginalOverlayToggle
        checked={checked}
        label="Gridfinity compatibility"
        onChange={(enabled) =>
          onUpdate((current) =>
            enabled
              ? { ...snapFootprint(current, config), gridfinityCompatible: 1 }
              : { ...current, gridfinityCompatible: 0 },
          )
        }
      />
      <small>
        {checked
          ? `${units("length")} × ${units("width")} units · 42 mm pitch · standard base + stacking rim`
          : "Snap the footprint to whole grid units and add standard mating feet and rim."}
      </small>
    </div>
  );
}

function AssemblyProof({ assemblyMode, onAssemblyModeChange }: InspectorProps<Box>) {
  return (
    <SegmentedControl
      className="assembly-preview-control"
      name="Assembly preview"
      onChange={onAssemblyModeChange}
      options={[
        { value: "box", label: "Box" },
        { value: "stacked", label: "Stacked pair" },
        { value: "lid", label: "Fitted lid" },
        { value: "print-layout", label: "Print layout" },
      ]}
      value={assemblyMode}
    />
  );
}

/** The stacking lip reaches below the floor, so a box alone on the bed is lifted. */
const printLift = ({ params, config }: { params: ModelParams; config: Box }) =>
  getParam(params, "lipHeight") - config.geometry.stackingLipFloorOverlap;

const lidOffsetY = (params: ModelParams) => -(getParam(params, "width") + 10);

function createScene(context: SceneContext<Box>): ScenePart[] {
  const { assemblyMode, body, config, params } = context;
  const lift = assemblyMode === "print-layout" ? printLift(context) : 0;
  const box: ScenePart[] = [
    {
      key: "stacking-lip",
      geometry: createTrayStackingLipGeometry(params, config),
      material: "body",
    },
    ...createTrayDividerGeometries(params, config).map((geometry, index) => ({
      key: `divider-${index + 1}`,
      geometry,
      material: "body",
    })),
  ];
  const placed = box.map((part): ScenePart => ({ ...part, position: [0, 0, lift] }));
  const lid = (geometry: ScenePart["geometry"], index: number, y: number, z: number) =>
    ({ key: `lid-${index}`, geometry, material: "body", position: [0, y, z] }) as ScenePart;

  if (assemblyMode === "stacked") {
    const { gridfinityBottomChamfer, gridfinityStraightHeight, gridfinityTopChamfer } =
      config.geometry;
    const z =
      getParam(params, "height") +
      (isGridfinity(params)
        ? gridfinityBottomChamfer + gridfinityStraightHeight + gridfinityTopChamfer
        : 0);
    const upper = [{ key: "body", geometry: body, material: "body" }, ...box];
    placed.push(
      ...upper.map(
        ({ key, geometry }): ScenePart => ({
          key: `upper-${key}`,
          geometry: geometry.clone(),
          material: "body",
          position: [0, 0, z],
        }),
      ),
    );
  } else if (assemblyMode === "lid") {
    placed.push(
      ...createSimpleBoxLidGeometries(params, config).map((geometry, index) =>
        lid(geometry, index, 0, getParam(params, "height")),
      ),
    );
  } else if (assemblyMode === "print-layout") {
    placed.push(
      ...createSimpleBoxLidPrintGeometries(params, config).map((geometry, index) =>
        lid(geometry, index, lidOffsetY(params), 0),
      ),
    );
  }
  return placed;
}

const boxGeometries = ({ body, params, config }: ExportContext<Box>) => [
  body,
  createTrayStackingLipGeometry(params, config),
  ...createTrayDividerGeometries(params, config),
];

const sizeSuffix = (params: ModelParams) =>
  `length-${getParam(params, "length").toFixed(1)}-width-${getParam(params, "width").toFixed(1)}.stl`;

export const simpleBox = definePrint<Box>({
  viewer: "simple-box-v1",
  kernels: ["solid-export"],
  parameters: {
    ...lengths(
      "length",
      "width",
      "height",
      "floorThickness",
      "lipHeight",
      "lidThickness",
      "lidSkirtHeight",
    ),
    // Named fits need more than one decimal.
    ...lengthsWith({ decimals: 3, fine: true }, "lipClearance", "lidClearance"),
    rotation: { kind: "angle", hidden: true },
    // These four have their own controls below the list.
    gridfinityCompatible: { kind: "toggle", hidden: true },
    dividerCount: { kind: "count", hidden: true },
    ...lengthsWith(
      { hidden: true },
      "dividerPosition1",
      "dividerPosition2",
      "dividerPosition3",
      "dividerPosition4",
    ),
  },
  precision: 1,
  settlePasses: { load: 0, change: 0 },
  limits: getTrayParameterLimits,
  adjust: (value, { key, limits, current, config }) =>
    isGridfinity(current) && (key === "length" || key === "width")
      ? snapGridfinityDimension(
          value,
          limits.min,
          limits.max,
          config.geometry.gridfinityGridSize,
        )
      : value,
  beforeLoad: (params, config) =>
    isGridfinity(params) ? snapFootprint(params, config) : params,
  dimensions: getTrayDimensions,
  audit: getTrayAuditValue,
  status: (params, unit, config) => lengthStatus(config, params, unit),
  scene: {
    body: { morph: applyTrayMorph },
    placeBody: (context) => ({
      z: context.assemblyMode === "print-layout" ? printLift(context) : 0,
    }),
    parts: createScene,
    guide: updateTrayGuide,
  },
  camera: { minDistance: 80 },
  handles: [
    ...trayHandles(),
    ...[1, 2, 3, 4].map((index): HandleDefinition<Box> => ({
      parameter: `dividerPosition${index}`,
      label: `Divider ${index}`,
      when: (params) => getParam(params, "dividerCount") >= index,
      at: (params, config) =>
        turnWithTray(params, [
          getParam(params, `dividerPosition${index}`) - getParam(params, "length") / 2,
          0,
          getSimpleBoxDividerTop(params, config),
        ]),
    })),
  ],
  export: {
    fileName: (params, config) =>
      listAllInFileName(config, params, (value) => value.toFixed(1)),
    combined: (context) => boxGeometries(context).map((geometry) => ({ geometry })),
    solid: true,
    extras: [
      {
        label: "Export lid",
        files: ({ params, config }) => [
          {
            fileName: `${config.id}-lid-${sizeSuffix(params)}`,
            meshes: createSimpleBoxLidPrintGeometries(params, config).map((geometry) => ({
              geometry,
            })),
            solid: true,
          },
        ],
      },
      {
        label: "Export box + lid",
        files: (context) => {
          const { params, config } = context;
          return [
            {
              fileName: `${config.id}-box-and-lid-${sizeSuffix(params)}`,
              meshes: [
                ...boxGeometries(context).map((geometry) => ({
                  geometry,
                  place: (mesh: Object3D) => mesh.position.setZ(printLift(context)),
                })),
                ...createSimpleBoxLidPrintGeometries(params, config).map((geometry) => ({
                  geometry,
                  place: (mesh: Object3D) => mesh.position.setY(lidOffsetY(params)),
                })),
              ],
              solid: true,
            },
          ];
        },
      },
    ],
  },
  inspector: {
    AfterControls: GridfinityToggle,
    sections: [
      { title: "Assembly proof", Content: AssemblyProof },
      { title: "Dividers", Content: DividerControls },
    ],
  },
});
