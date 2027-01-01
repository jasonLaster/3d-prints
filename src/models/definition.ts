import type { ComponentType } from "react";
import type * as THREE from "three";
import type {
  AuditCheckDefinition,
  AuditItem,
  LengthUnit,
  ModelConfig,
  ModelDimensions,
  ModelParams,
  NumberLimits,
} from "./types";

// See docs/model-definitions.md. "Config" is a model.json file: labels, groups,
// defaults, limits and fixed geometry numbers. "Definition" is the code that
// knows how to use one, shared by every config with the same `viewer`.

export type { ModelConfig };

export type KernelName = "csg" | "solid-export";

// ---------------------------------------------------------------- Parameters

export type ChoiceOption = { value: number; label: string; caption?: string };

export type ParameterSpec = {
  /** Left out of the generated controls: fixed, or shown by a custom one. */
  hidden?: boolean | ((params: ModelParams) => boolean);
  /** Short help shown under the control. */
  hint?: string | ((params: ModelParams) => string);
  /**
   * This value has always been written to links as if it were a length, so 1 at
   * unit=in is stored as 0.0394. Keep it: changing it breaks saved links.
   */
  linkedAsLength?: true;
} & (
  | {
      kind: "length";
      /** Arrow keys take the parameter's own step instead of 1/16 in. */
      fine?: boolean;
      /** Show inches as decimals instead of fractions. */
      decimalInches?: boolean;
      /** Show millimeters with two decimals. */
      fineMetric?: boolean;
      /** mm decimals kept after an edit, when it differs from `precision`. */
      decimals?: number;
    }
  | { kind: "angle" }
  | { kind: "count" }
  | { kind: "scale" }
  | { kind: "curve" }
  | { kind: "toggle"; label?: string }
  | {
      kind: "choice";
      /** Accessible name of the button group. */
      name: string;
      /** Visible heading above the buttons. */
      title?: string;
      style?: "cards" | "segmented";
      options: ChoiceOption[];
    }
);

export type ParameterSpecs = Record<string, ParameterSpec>;

/** Declare several plain lengths at once. */
export function lengths(...keys: string[]): ParameterSpecs {
  return lengthsWith({}, ...keys);
}

export function lengthsWith(
  options: Omit<Extract<ParameterSpec, { kind: "length" }>, "kind">,
  ...keys: string[]
): ParameterSpecs {
  return Object.fromEntries(
    keys.map((key) => [key, { kind: "length" as const, ...options }]),
  );
}

export type Presets<C> = {
  title: string;
  name: string;
  hint: string;
  items: (config: C) => { label: string; caption: string; values: ModelParams }[];
};

// ------------------------------------------------------------------- 3D scene

/** Named looks shared by all models. A definition can override any of them. */
export type MaterialName =
  | "body"
  | "accent"
  | "metal"
  | "router"
  | "workpiece"
  | "wood"
  | "brass"
  | "bit"
  | "sand";

export type MaterialSpec = {
  color: string | { light: string; dark: string };
  roughness: number;
  metalness: number;
  opacity?: number;
  depthWrite?: boolean;
  /** Draw in front of a surface at the same depth. */
  raised?: boolean;
  texture?: "oak";
  /** Front faces only. Everything else is drawn double-sided. */
  singleSided?: boolean;
};

export type CoreViewMode = "surface" | "fill" | "section";
export type AssemblyMode =
  | "box"
  | "stacked"
  | "lid"
  | "lid-open"
  | "print-layout"
  | "assembled"
  | "exploded"
  | "cut-list"
  | "templates"
  | "brochure";

export type SceneContext<C> = {
  config: C;
  params: ModelParams;
  /** The current main printed geometry. Clone it before keeping it. */
  body: THREE.BufferGeometry;
  assemblyMode: AssemblyMode;
  coreViewMode: CoreViewMode;
};

export type ScenePart = {
  key: string;
  geometry: THREE.BufferGeometry;
  /** A name from `partMaterials`, a shared material name, or a one-off look. */
  material: string | MaterialSpec;
  position?: THREE.Vector3 | [number, number, number];
  visible?: boolean;
  userData?: Record<string, unknown>;
};

export type SceneDefinition<C> = {
  /**
   * The main printed solid. `create` builds it from the parameters. `morph`
   * moves the vertices of the source STL, starting from `basePositions`.
   */
  body:
    | { create: (params: ModelParams, config: C) => THREE.BufferGeometry }
    | {
        morph: (
          geometry: THREE.BufferGeometry,
          basePositions: Float32Array,
          params: ModelParams,
          config: C,
        ) => void;
      };
  placeBody?: (context: SceneContext<C>) => { z?: number; visible?: boolean };
  /** Everything else on screen, rebuilt after each change. */
  parts?: (context: SceneContext<C>) => ScenePart[];
  /** Maps the material names used by `parts` to shared material names. */
  partMaterials?: Record<string, MaterialName>;
  materials?: Partial<Record<MaterialName, Partial<MaterialSpec>>>;
  /** Materials that turn see-through in X-Ray and Wire. */
  seeThrough?: MaterialName[];
  /** Fits the blue bounding guide shown in X-Ray and Wire. */
  guide: (mesh: THREE.Mesh, params: ModelParams, config: C) => void;
  /** The gray overlay of the unmodified STL, and its menu toggle. */
  original?: { label?: string; toggle?: false; draw?: false };
};

export type CameraView = {
  /** Comfortable viewing distance for the model's size. */
  distance: number;
  dimensions: ModelDimensions;
  target: THREE.Vector3;
  params: ModelParams;
};

export type CameraDefinition<C> = {
  /** Closest zoom in mm. Defaults to 18. */
  minDistance?: number;
  /** Point to look at. Defaults to a quarter of the way up. */
  target?: (params: ModelParams, config: C, dimensions: ModelDimensions) => THREE.Vector3;
  /** Default view position, before the target's X and Y are added. */
  iso?: (view: CameraView) => [number, number, number];
  topDistance?: (view: CameraView) => number;
  bottomDistance?: (view: CameraView) => number;
  /** Move back in narrow viewers so the whole model fits. */
  fitWidth?: boolean;
  /** Return to the default view when one of these parameters changes. */
  resetOn?: string[];
};

/** The library card preview. */
export type ThumbnailDefinition<C> = {
  body?: (config: C) => Partial<MaterialSpec> | undefined;
  /** Material of each preview part, by the part's own material name. */
  partMaterial?: (material: string) => ThumbnailMaterial | undefined;
  /** Set to false to show the printed body alone. */
  parts?: false | ((params: ModelParams, config: C) => ScenePart[]);
};
export type ThumbnailMaterial = "body" | "metal" | "workpiece" | "wood" | "brass";

// --------------------------------------------------------------------- Export

export type ExportMesh = {
  geometry: THREE.BufferGeometry;
  /** Position or turn the part on the plate. */
  place?: (mesh: THREE.Object3D) => void;
};

export type ExportFile = {
  fileName: string;
  meshes: ExportMesh[];
  /** Fuse touching shells into one solid. Needs the "solid-export" kernel. */
  solid?: boolean;
};

export type ExportContext<C> = {
  config: C;
  params: ModelParams;
  body: THREE.BufferGeometry;
  /** `export.fileName` without its .stl ending. */
  baseName: string;
};

export type ExportDefinition<C> = {
  fileName: (params: ModelParams, config: C) => string;
  /**
   * Printed parts that download as separate files. Leave out for one-piece
   * models. File names are `<fileName>-<key>.stl`.
   */
  parts?: (
    params: ModelParams,
    config: C,
  ) => { key: string; geometry: THREE.BufferGeometry; solid?: boolean }[];
  /** The one-file STL that is saved with a version. Defaults to the body. */
  combined?: (context: ExportContext<C>) => ExportMesh[];
  /** Fuse the shells of the one-file STL. */
  solid?: boolean;
  /** What the main Export button downloads, if not the parts or combined STL. */
  primary?: (context: ExportContext<C>) => ExportFile[];
  label?: string | ((params: ModelParams, config: C) => string);
  /** More entries for the export menu. */
  extras?: { label: string; files: (context: ExportContext<C>) => ExportFile[] }[];
};

// ------------------------------------------------------------------ Inspector

export type InspectorProps<C = ModelConfig> = {
  config: C;
  params: ModelParams;
  unit: LengthUnit;
  assemblyMode: AssemblyMode;
  coreViewMode: CoreViewMode;
  onChange: (key: string, value: number) => void;
  /** Change several values in one undo step. */
  onUpdate: (update: (current: ModelParams) => ModelParams) => void;
  onUnitChange: (unit: LengthUnit) => void;
  onAssemblyModeChange: (mode: AssemblyMode) => void;
  onCoreViewModeChange: (mode: CoreViewMode) => void;
};

export type NoteSection<C> = {
  title: string;
  items: string[];
  steps?: string[];
  paragraphs: string[];
  link?: (config: C) => { label: string; url: string; fileName: string };
};

export type InspectorDefinition<C> = {
  /** Replaces the generated parameter controls. */
  Controls?: ComponentType<InspectorProps<C>>;
  /** Added below the parameter controls, in the same section. */
  AfterControls?: ComponentType<InspectorProps<C>>;
  /** Extra panels, above the print notes. */
  sections?: { title: string; Content: ComponentType<InspectorProps<C>> }[];
  notes?: NoteSection<C>;
};

/** A handle in the 3D view that changes one parameter when dragged. */
export type HandleDefinition<C> = {
  /** Key of a `length` parameter. */
  parameter: string;
  label: string;
  /**
   * A point on the surface that the parameter moves, in viewer mm. The drag
   * direction and speed follow from how this point moves with the parameter.
   */
  at: (params: ModelParams, config: C) => [number, number, number];
  /** Leave the handle out for some settings. */
  when?: (params: ModelParams) => boolean;
  /** Move in 0.1 mm or 1/64 in steps, for small parts. */
  fine?: true;
};

export type OverlayProps<C = ModelConfig> = {
  config: C;
  params: ModelParams;
  unit: LengthUnit;
  assemblyMode: AssemblyMode;
};

// ----------------------------------------------------------------- Definition

export type PrintDefinition<C extends ModelConfig = ModelConfig> = {
  /** Matches `viewer` in model.json. */
  viewer: C["viewer"];
  /** WebAssembly kernels to load before any of the functions below run. */
  kernels?: KernelName[];

  /** Every parameter key in the config, with its kind. */
  parameters: ParameterSpecs;
  presets?: Presets<C>;
  /** mm decimals kept after an edit. Defaults to 4. */
  precision?: number;

  limits: (config: C, params: ModelParams, key: string) => NumberLimits;
  /** Limits for the controls, when they are tighter than `limits`. */
  editLimits?: (config: C, params: ModelParams, key: string) => NumberLimits;
  /**
   * Limits often depend on other values, so all values are clamped again after
   * loading and after each change. Two passes unless set here.
   */
  settlePasses?: { load: number; change: number };
  /** Force a value while editing, such as snapping to a grid. */
  adjust?: (
    value: number,
    change: { key: string; limits: NumberLimits; current: ModelParams; config: C },
  ) => number;
  /** Fix up other values after one changed. */
  afterChange?: (
    next: ModelParams,
    change: { key: string; current: ModelParams; config: C },
  ) => ModelParams;
  beforeLoad?: (params: ModelParams, config: C) => ModelParams;
  afterLoad?: (params: ModelParams, config: C) => ModelParams;

  /** Only for models whose links differ from one `key=value` per parameter. */
  link?: {
    /** Old keys to read when the current key is missing, best first. */
    aliases?: Record<string, string[]>;
    /** Other keys this model reads or once used. Cleared from links. */
    extraKeys?: string[];
    read?: (
      params: ModelParams,
      search: URLSearchParams,
      unit: LengthUnit,
      config: C,
    ) => ModelParams;
    /** Extra entries to write. */
    write?: (params: ModelParams, unit: LengthUnit) => Record<string, string>;
    /** Keys left out because `write` covers them. */
    omit?: (key: string) => boolean;
    /** Restore values of a saved version that are not in the config. */
    readSaved?: (params: ModelParams, saved: ModelParams, config: C) => ModelParams;
  };

  dimensions: (params: ModelParams, config: C) => ModelDimensions;
  status: (params: ModelParams, unit: LengthUnit, config: C) => string[];
  /** Viewer-only status notes, around the render mode label. */
  viewerStatus?: (props: OverlayProps<C>) => { before?: string[]; after?: string[] };
  audit: (
    check: AuditCheckDefinition,
    params: ModelParams,
    unit: LengthUnit,
    config: C,
  ) => AuditItem;

  scene: SceneDefinition<C>;
  camera?: CameraDefinition<C>;
  thumbnail?: ThumbnailDefinition<C>;
  legend?: {
    name: string;
    className?: string;
    items: { swatch: string; label: string }[];
  };
  /** Drag handles of the workbench, on faces that the starting view shows. */
  handles?: HandleDefinition<C>[];
  /** Drawn over the 3D view. */
  Overlay?: ComponentType<OverlayProps<C>>;
  /** Extra buttons in the tool rail next to the 3D view. */
  ViewerTools?: ComponentType<
    OverlayProps<C> & { onChange: (key: string, value: number) => void }
  >;
  /** Assembly modes that cover the 3D view, where "Review STL" is hidden. */
  hideReviewIn?: AssemblyMode[];
  initialAssemblyMode?: AssemblyMode;

  export: ExportDefinition<C>;
  inspector?: InspectorDefinition<C>;

  /** Dining tables only: structure panel, brochure and mobile tabs. */
  furniture?: {
    Checks: ComponentType<{ config: C; params: ModelParams; unit: LengthUnit }>;
    /** Panel above the parameters. Also turns on the mobile section tabs. */
    Assembly?: ComponentType<InspectorProps<C>>;
  };
};

/**
 * Check a definition against its config type, then drop that type so that
 * definitions of different models fit in one registry.
 */
export function definePrint<C extends ModelConfig>(
  definition: PrintDefinition<C>,
): PrintDefinition {
  return definition as unknown as PrintDefinition;
}
