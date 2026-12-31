import * as THREE from "three";
import type { ThemeMode } from "../appTypes";
import type {
  MaterialSpec,
  ModelConfig,
  PrintDefinition,
  ScenePart,
  ThumbnailMaterial,
} from "../models/definition";
import { getDefaultParams } from "../models/shared";
import { createMaterial } from "../viewer/materials";
import { normalizeGeometry } from "../viewer/sourceGeometry";

const THUMBNAIL_MATERIALS: Record<ThumbnailMaterial, MaterialSpec> = {
  body: {
    color: { light: "#aeb8c7", dark: "#d7dde7" },
    metalness: 0.08,
    roughness: 0.64,
  },
  metal: {
    color: { light: "#4a5361", dark: "#343b47" },
    metalness: 0.72,
    roughness: 0.42,
  },
  workpiece: { color: "#c99a62", metalness: 0, roughness: 0.78, opacity: 0.7 },
  wood: { color: "#d2a66f", metalness: 0, roughness: 0.8 },
  brass: { color: "#b9892f", metalness: 0.72, roughness: 0.36 },
};

/** Thumbnails use fewer materials than the scene. Hardware shows as metal. */
function defaultMaterial(definition: PrintDefinition, material: ScenePart["material"]) {
  if (typeof material !== "string") return "metal";
  const name = definition.scene.partMaterials?.[material] ?? material;
  if (name === "accent") return "body";
  return name in THUMBNAIL_MATERIALS ? (name as ThumbnailMaterial) : "metal";
}

/** A model at its default settings, centered on the origin. */
export function createPreviewObject(
  definition: PrintDefinition,
  config: ModelConfig,
  sourceStl: THREE.BufferGeometry | undefined,
  theme: ThemeMode,
) {
  const params = getDefaultParams(config);
  const { scene, thumbnail } = definition;
  const materials = new Map<ThumbnailMaterial, THREE.Material>();
  const material = (name: ThumbnailMaterial) => {
    const existing = materials.get(name);
    if (existing) return existing;
    const created = createMaterial(
      {
        ...THUMBNAIL_MATERIALS[name],
        ...(name === "body" ? thumbnail?.body?.(config) : undefined),
      },
      theme,
    );
    materials.set(name, created);
    return created;
  };

  let body: THREE.BufferGeometry;
  if ("create" in scene.body) {
    body = scene.body.create(params, config);
  } else {
    if (!sourceStl) throw new Error("Missing preview STL");
    const source = normalizeGeometry(sourceStl, config.geometry.mainAxis);
    scene.body.morph(source.geometry, source.basePositions, params, config);
    body = source.geometry;
  }

  const group = new THREE.Group();
  group.add(new THREE.Mesh(body, material("body")));
  const parts =
    thumbnail?.parts === false
      ? []
      : thumbnail?.parts?.(params, config) ??
        scene.parts?.({
          config,
          params,
          body,
          assemblyMode: definition.initialAssemblyMode ?? "box",
          coreViewMode: "surface",
        }) ??
        [];
  for (const part of parts) {
    if (part.visible === false) {
      part.geometry.dispose();
      continue;
    }
    const custom =
      typeof part.material === "string" ? thumbnail?.partMaterial?.(part.material) : undefined;
    const mesh = new THREE.Mesh(
      part.geometry,
      material(custom ?? defaultMaterial(definition, part.material)),
    );
    if (part.position instanceof THREE.Vector3) mesh.position.copy(part.position);
    else if (part.position) mesh.position.set(...part.position);
    group.add(mesh);
  }

  group.updateMatrixWorld(true);
  const center = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
  group.position.sub(center);
  group.updateMatrixWorld(true);
  return group;
}
