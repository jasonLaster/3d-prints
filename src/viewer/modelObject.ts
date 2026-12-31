import * as THREE from "three";
import type { RenderMode, ThemeMode } from "../appTypes";
import type {
  AssemblyMode,
  CoreViewMode,
  MaterialName,
  MaterialSpec,
  ModelConfig,
  PrintDefinition,
  ScenePart,
} from "../models/definition";
import type { ModelParams } from "../models/types";
import { createMaterial, materialColor, SCENE_MATERIALS } from "./materials";
import { normalizeGeometry } from "./sourceGeometry";

export type ModelObjectState = {
  params: ModelParams;
  assemblyMode: AssemblyMode;
  coreViewMode: CoreViewMode;
  renderMode: RenderMode;
  showOriginal: boolean;
  theme: ThemeMode;
};

function bodyOpacity(renderMode: RenderMode, core: CoreViewMode) {
  if (renderMode === "wire" || core === "section") return 0.32;
  if (renderMode === "xray") return core === "fill" ? 0.42 : 0.55;
  return core === "fill" ? 0.62 : 1;
}

/** One model in a 3D scene: its printed body, other parts and overlays. */
export class ModelObject {
  readonly group = new THREE.Group();
  readonly body: THREE.Mesh;
  private readonly parts = new THREE.Group();
  private readonly guide: THREE.Mesh;
  private readonly original: THREE.Mesh;
  private readonly basePositions: Float32Array;
  private readonly materials = new Map<MaterialName, THREE.MeshStandardMaterial>();
  private built: ModelObjectState | null = null;

  constructor(
    private readonly definition: PrintDefinition,
    private readonly config: ModelConfig,
    sourceStl: THREE.BufferGeometry,
    private readonly createTexture: (name: "oak") => THREE.Texture | null,
  ) {
    const source = normalizeGeometry(sourceStl, config.geometry.mainAxis);
    this.basePositions = source.basePositions;
    this.guide = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        color: "#2563eb",
        transparent: true,
        opacity: 0.2,
        wireframe: true,
      }),
    );
    this.body = new THREE.Mesh(
      "morph" in definition.scene.body ? source.geometry : new THREE.BufferGeometry(),
    );
    this.body.name = `${config.id}-adjustable-body`;
    this.original = new THREE.Mesh(
      "morph" in definition.scene.body ? source.geometry.clone() : source.geometry,
      new THREE.MeshBasicMaterial({
        color: "#7f8794",
        transparent: true,
        opacity: 0.22,
        wireframe: true,
      }),
    );
    this.original.name = `${config.id}-original-overlay`;
    this.parts.name = `${config.id}-parts`;
    this.group.add(this.guide, this.body, this.parts, this.original);
  }

  private materialSpec(name: MaterialName): MaterialSpec {
    return { ...SCENE_MATERIALS[name], ...this.definition.scene.materials?.[name] };
  }

  private material(name: MaterialName, theme: ThemeMode) {
    let material = this.materials.get(name);
    if (!material) {
      const spec = this.materialSpec(name);
      material = createMaterial(
        spec,
        theme,
        spec.texture ? this.createTexture(spec.texture) : null,
      );
      this.materials.set(name, material);
    }
    return material;
  }

  private partMaterial(part: ScenePart, theme: ThemeMode) {
    if (typeof part.material !== "string") return createMaterial(part.material, theme);
    const name = this.definition.scene.partMaterials?.[part.material] ?? part.material;
    if (!(name in SCENE_MATERIALS)) {
      throw new Error(`${this.config.id} part "${part.key}" has no material "${name}"`);
    }
    return this.material(name as MaterialName, theme);
  }

  private clearParts() {
    const shared = new Set<THREE.Material>(this.materials.values());
    for (const mesh of this.parts.children as THREE.Mesh[]) {
      mesh.geometry.dispose();
      const material = mesh.material as THREE.Material;
      if (!shared.has(material)) material.dispose();
    }
    this.parts.clear();
  }

  private rebuild({ params, assemblyMode, coreViewMode, theme }: ModelObjectState) {
    const { config, definition } = this;
    const { body, placeBody, parts, guide } = definition.scene;
    if ("create" in body) {
      const geometry = body.create(params, config);
      this.body.geometry.dispose();
      this.body.geometry = geometry;
    } else {
      body.morph(this.body.geometry, this.basePositions, params, config);
    }
    const context = {
      config,
      params,
      body: this.body.geometry,
      assemblyMode,
      coreViewMode,
    };
    const placement = placeBody?.(context);
    this.body.position.z = placement?.z ?? 0;
    this.body.visible = placement?.visible ?? true;

    this.clearParts();
    for (const part of parts?.(context) ?? []) {
      const mesh = new THREE.Mesh(part.geometry, this.partMaterial(part, theme));
      mesh.name = `${config.id}-${part.key}`;
      mesh.visible = part.visible ?? true;
      if (part.position instanceof THREE.Vector3) mesh.position.copy(part.position);
      else if (part.position) mesh.position.set(...part.position);
      if (part.userData) mesh.userData = part.userData;
      this.parts.add(mesh);
    }
    guide(this.guide, params, config);
  }

  update(state: ModelObjectState) {
    const { definition, built } = this;
    const { renderMode, coreViewMode, theme } = state;
    this.body.material = this.material("body", theme);
    if (
      built?.params !== state.params ||
      built.assemblyMode !== state.assemblyMode ||
      built.coreViewMode !== coreViewMode
    ) {
      this.rebuild(state);
    }
    this.built = state;

    for (const [name, material] of this.materials) {
      material.color.set(materialColor(this.materialSpec(name).color, theme));
    }
    const opacity = bodyOpacity(renderMode, coreViewMode);
    for (const name of definition.scene.seeThrough ?? ["body", "accent"]) {
      const material = this.material(name as MaterialName, theme);
      material.transparent = opacity < 1;
      material.opacity = opacity;
      material.wireframe = renderMode === "wire" || coreViewMode === "section";
      material.depthWrite = opacity === 1;
      material.needsUpdate = true;
    }
    this.guide.visible = renderMode !== "solid" || coreViewMode === "section";
    this.original.visible =
      state.showOriginal && definition.scene.original?.draw !== false;
  }

  dispose() {
    this.clearParts();
    for (const mesh of [this.body, this.guide, this.original]) mesh.geometry.dispose();
    (this.guide.material as THREE.Material).dispose();
    (this.original.material as THREE.Material).dispose();
    for (const material of this.materials.values()) {
      material.map?.dispose();
      material.dispose();
    }
  }
}
