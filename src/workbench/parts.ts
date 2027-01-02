/**
 * Turns the viewer's meshes into the parts a person would name: "Fence screws
 * ×4" rather than eight cylinders. Meshes are matched by the key the model
 * gives them, so this file needs no knowledge of how the geometry is built.
 */
import * as THREE from "three";
import type { ModelConfig, ModelParams } from "../models/types";

export type PartKind = "printed" | "wood" | "hardware" | "reference";
export type PartFinish = "plastic" | "wood" | "steel" | "brass" | "sand";

export type PartRule = {
  /** Matches mesh keys: the mesh name without the model id prefix. */
  match: RegExp;
  /** For a mesh that stands for different parts in different views. */
  when?: (params: ModelParams) => boolean;
  id: string;
  label: string;
  kind: PartKind;
  finish?: PartFinish;
  /** Exploded offset as a multiple of the model's size. */
  explode?: readonly [number, number, number];
};

export type Part = {
  id: string;
  label: string;
  kind: PartKind;
  finish: PartFinish;
  count: number;
  color: string;
  explode: THREE.Vector3;
  meshes: THREE.Mesh[];
};

export const PART_KIND_LABELS: Record<PartKind, string> = {
  printed: "Printed",
  wood: "Wood",
  hardware: "Hardware",
  reference: "For reference",
};

const KIND_ORDER: PartKind[] = ["printed", "wood", "hardware", "reference"];

const SANDPAPER_BOX_RULES: PartRule[] = [
  { match: /^adjustable-body$/, id: "base", label: "Base", kind: "printed" },
  { match: /^divider-/, id: "dividers", label: "Dividers", kind: "printed", explode: [0, 0, 0.45] },
  { match: /^discs-/, id: "discs", label: "Sandpaper", kind: "reference", finish: "sand", explode: [0, 0, 1.1] },
  { match: /^lid$/, id: "lid", label: "Lid", kind: "printed", explode: [0, 0, 1.7] },
  { match: /^hinge-pin-/, id: "hinge-pins", label: "Hinge pins", kind: "printed", explode: [0, 0.6, 0] },
  { match: /^magnet-/, id: "magnets", label: "Latch magnets", kind: "hardware", finish: "steel", explode: [0, -0.3, 0.3] },
];

const RULES: Partial<Record<ModelConfig["viewer"], PartRule[]>> = {
  "miter-sled-bracket-v1": [
    { match: /^adjustable-body$/, id: "bracket", label: "Bracket", kind: "printed" },
    { match: /^locating-rail$/, id: "rail", label: "Locating rail", kind: "printed", explode: [0, -0.28, 0] },
    { match: /^plywood-base$/, id: "plywood", label: "Plywood base", kind: "wood", explode: [0, 0, -0.35] },
    { match: /^wood-fence$/, id: "fence", label: "Wood fence", kind: "wood", explode: [0.35, 0.35, 0] },
    { match: /^fence-screw-/, id: "fence-screws", label: "Fence screws", kind: "hardware", finish: "steel", explode: [-0.22, -0.22, 0.35] },
    { match: /^base-washer-/, id: "base-washers", label: "Base washers", kind: "hardware", finish: "steel", explode: [0, 0, 0.45] },
    { match: /^base-screw-/, id: "base-screws", label: "Base screws", kind: "hardware", finish: "steel", explode: [0, 0, 0.7] },
    { match: /^retainer-nut-/, id: "retainer-nuts", label: "M3 nuts", kind: "hardware", finish: "steel", explode: [0, 0, 0.25] },
    { match: /^retainer-/, id: "retainer-screws", label: "M3 rail screws", kind: "hardware", finish: "steel", explode: [0, -0.55, 0] },
  ],
  "fence-miter-jig-v1": [
    { match: /^adjustable-body$/, id: "jig", label: "Jig", kind: "printed" },
    { match: /^wood-backer$/, id: "backer", label: "Wood backer", kind: "wood", explode: [0, 0.35, 0] },
    { match: /^workpiece$/, id: "workpiece", label: "Board being cut", kind: "wood", explode: [0, 0.8, 0] },
    { match: /^backer-screw-/, id: "screws", label: "Backer screws", kind: "hardware", finish: "steel", explode: [0, -0.35, 0] },
    { match: /^saw-blade$/, id: "blade", label: "Saw blade", kind: "reference", finish: "steel" },
    { match: /^rip-fence$/, id: "fence", label: "Rip fence", kind: "reference", finish: "steel", explode: [0, 0, -0.4] },
    { match: /^saw-table$/, id: "table", label: "Saw table", kind: "reference", finish: "steel", explode: [0, 0, -0.5] },
  ],
  "sconce-french-cleat-v1": [
    { match: /^adjustable-body$/, id: "wall-cleat", label: "Wall half", kind: "printed" },
    { match: /^light-cleat$/, id: "light-cleat", label: "Light half", kind: "printed", explode: [0, 0.12, 0.12] },
    { match: /^oak-top$/, id: "oak", label: "Top board (cut away)", kind: "wood", explode: [0, 0.12, 0.28] },
    { match: /^light-screw-/, id: "light-screws", label: "Light screws", kind: "hardware", finish: "brass", explode: [0, 0.02, 0.02] },
    { match: /^wall-screw/, id: "wall-screws", label: "Wall screws", kind: "hardware", finish: "steel", explode: [0, 0.1, 0] },
  ],
  "sconce-keyhole-rail-v1": [
    { match: /^adjustable-body$/, when: (params) => params.view >= 0.5, id: "spacer", label: "Spacer", kind: "printed", explode: [0, 0.18, 0] },
    { match: /^adjustable-body$/, id: "rail", label: "Rail with two brackets", kind: "printed", explode: [0, 0, 0.14] },
    { match: /^button-/, id: "buttons", label: "Wall buttons", kind: "printed" },
    { match: /^oak-top$/, id: "oak", label: "Top board (cut away)", kind: "wood", explode: [0, 0, 0.3] },
    { match: /^light-screw-/, id: "light-screws", label: "Light screws", kind: "hardware", finish: "brass", explode: [0, -0.05, 0.05] },
    { match: /^wall-screw-/, id: "wall-screws", label: "Wall screws", kind: "hardware", finish: "steel", explode: [0, 0.08, 0] },
  ],
  "sconce-bracket-v1": [
    { match: /^adjustable-body$/, id: "bracket", label: "Bracket", kind: "printed" },
    { match: /^oak-return$/, id: "oak", label: "Oak end return", kind: "wood", explode: [-0.5, 0, 0] },
    { match: /^oak-screw-/, id: "oak-screws", label: "Oak screws", kind: "hardware", finish: "brass", explode: [0.4, 0, 0] },
    { match: /^wall-screw/, id: "wall-screw", label: "Wall screw", kind: "hardware", finish: "steel", explode: [0, 0.4, 0] },
  ],
  "miter-box-v1": [
    { match: /^adjustable-body$/, id: "box", label: "Miter box", kind: "printed" },
    { match: /^workpiece$/, id: "work", label: "Workpiece", kind: "wood", explode: [0, 0, 0.4] },
    { match: /^saw-blade$/, id: "saw", label: "Saw blade", kind: "reference", finish: "steel", explode: [0, 0, 0.8] },
  ],
  "bandsaw-sled-v1": [
    { match: /^(adjustable-body|right-bracket)$/, id: "brackets", label: "Fence brackets", kind: "printed" },
    { match: /lock-knob$/, id: "lock-knobs", label: "Lock knobs", kind: "printed", explode: [0, 0, 0.32] },
    { match: /^wood-base$/, id: "base", label: "Base", kind: "wood", explode: [0, 0, -0.18] },
    { match: /^wood-fence$/, id: "fence", label: "Fence", kind: "wood", explode: [0, -0.3, 0] },
    { match: /^wood-runner$/, id: "runner", label: "Miter slot runner", kind: "wood", explode: [0, 0, -0.32] },
    { match: /^lock-bolt-/, id: "lock-bolts", label: "M6 lock bolts", kind: "hardware", finish: "steel", explode: [0, 0, 0.23] },
    { match: /^lock-washer-/, id: "lock-washers", label: "Lock washers", kind: "hardware", finish: "steel", explode: [0, 0, 0.14] },
    { match: /^wood-insert-/, id: "wood-inserts", label: "Wood inserts", kind: "hardware", finish: "brass", explode: [0, 0, -0.07] },
    { match: /^board-bolt-/, id: "board-bolts", label: "M5 fence bolts", kind: "hardware", finish: "steel", explode: [0, -0.52, 0] },
    { match: /^board-washer-/, id: "board-washers", label: "Fence washers", kind: "hardware", finish: "steel", explode: [0, -0.42, 0] },
    { match: /^heat-insert-/, id: "heat-inserts", label: "Heat-set inserts", kind: "hardware", finish: "brass", explode: [0, -0.12, 0] },
  ],
  "router-mortise-jig-v1": [
    { match: /^adjustable-body$/, when: (params) => params.assemblyView >= 1.5, id: "centering-base", label: "Centering base", kind: "printed" },
    { match: /deck-rail$|^adjustable-body$/, id: "deck-rails", label: "Deck rails", kind: "printed" },
    { match: /^(front|rear)-stop$/, id: "stops", label: "Adjustable stops", kind: "printed", explode: [0, 0, 0.1] },
    { match: /^positioning-bridge$/, id: "positioning-bridge", label: "Positioning bridge", kind: "printed", explode: [0, 0, 0.5] },
    { match: /^centering-left-fence$/, id: "centering-left-fence", label: "Left centering fence", kind: "printed", explode: [0, -0.2, 0.1] },
    { match: /^centering-right-fence$/, id: "centering-right-fence", label: "Right centering fence", kind: "printed", explode: [0, 0.2, 0.1] },
    { match: /^left-fence$/, id: "left-fence", label: "Left fence", kind: "printed", explode: [0, -0.3, -0.12] },
    { match: /^right-fence$/, id: "right-fence", label: "Right fence", kind: "printed", explode: [0, 0.3, -0.12] },
    { match: /^workpiece$/, id: "workpiece", label: "Workpiece", kind: "wood", explode: [0, 0, -0.45] },
    { match: /^vertical-workpiece$/, id: "workpiece", label: "Workpiece", kind: "wood", explode: [0, 0, 0.45] },
    { match: /^washer-/, id: "washers", label: "Washers", kind: "hardware", finish: "steel", explode: [0, 0, 0.18] },
    { match: /^knob-/, id: "knobs", label: "Clamping knobs", kind: "hardware", finish: "plastic", explode: [0, 0, 0.26] },
    { match: /^screw-/, id: "screws", label: "M5 screws", kind: "hardware", finish: "steel", explode: [0, 0, 0.36] },
    { match: /^clamp-left$/, id: "left-clamp", label: "Left clamp", kind: "reference", finish: "steel", explode: [0, -0.3, 0.1] },
    { match: /^clamp-right$/, id: "right-clamp", label: "Right clamp", kind: "reference", finish: "steel", explode: [0, 0.3, 0.1] },
    { match: /^clamp-pad$/, id: "clamp-pad", label: "Clamp pad", kind: "reference", finish: "steel", explode: [0, -0.4, 0.1] },
    { match: /^guide-bushing$/, id: "bushing", label: "Guide bushing", kind: "hardware", finish: "steel", explode: [0, 0, 0.2] },
    { match: /^router-bit$/, id: "bit", label: "Router bit", kind: "hardware", finish: "steel", explode: [0, 0, 0.36] },
    { match: /^router-/, id: "router", label: "Router", kind: "reference", explode: [0, 0, 0.6] },
  ],
  "router-tenon-jig-v1": [
    { match: /^adjustable-body$/, id: "base-bridge", label: "Base bridge", kind: "printed" },
    { match: /cheek-guide$/, id: "cheek-guides", label: "Cheek guides", kind: "printed", explode: [0, 0, 0.16] },
    { match: /edge-guide$/, id: "edge-guides", label: "Edge guides", kind: "printed", explode: [0, 0, 0.16] },
    { match: /^workpiece-stock$/, id: "stock", label: "Workpiece", kind: "wood", explode: [0, 0, -0.4] },
    { match: /^finished-tenon$/, id: "tenon", label: "Finished tenon", kind: "wood", explode: [0, 0, -0.4] },
    { match: /^m5-insert-/, id: "inserts", label: "M5 inserts", kind: "hardware", finish: "brass", explode: [0, 0, 0.08] },
    { match: /^active-washer-/, id: "washers", label: "Washers", kind: "hardware", finish: "steel", explode: [0, 0, 0.26] },
    { match: /^active-screw-/, id: "screws", label: "M5 screws", kind: "hardware", finish: "steel", explode: [0, 0, 0.34] },
    { match: /^guide-bearing$/, id: "bearing", label: "Guide bearing", kind: "hardware", finish: "steel", explode: [0, 0, 0.5] },
    { match: /^router-cutter$/, id: "cutter", label: "Router cutter", kind: "hardware", finish: "steel", explode: [0, 0, 0.5] },
    { match: /^(router-|depth-stop)/, id: "router", label: "Router", kind: "reference", explode: [0, 0, 0.7] },
  ],
  "pipe-clamp-bed-v1": [
    { match: /^pipe-preview$/, id: "pipe", label: "Pipe", kind: "reference", finish: "steel", explode: [0, 0, -0.35] },
  ],
  "keyhole-leveling-tabs-v1": [
    { match: /^sectioned-frame$/, id: "frame", label: "Frame, cut away", kind: "wood", explode: [0, 0, 0.6] },
    { match: /^screw-/, id: "screw", label: "Wall screw", kind: "hardware", finish: "steel", explode: [0, 0, 1.2] },
  ],
  "simple-box-v1": [
    { match: /^(adjustable-body|stacking-lip|divider-\d+)$/, id: "body", label: "Box", kind: "printed" },
    { match: /^(lid|upper)-/, id: "assembly", label: "Lid or stacked box", kind: "printed", explode: [0, 0, 0.35] },
  ],
  "sandpaper-box-v1": SANDPAPER_BOX_RULES,
  "sandpaper-box-mesh-v1": SANDPAPER_BOX_RULES,
  "sandpaper-box-upright-v1": [
    ...SANDPAPER_BOX_RULES,
    { match: /^end-plate$/, id: "end-plate", label: "End plate", kind: "printed", explode: [0.3, 0, 0] },
    { match: /-standing$/, id: "standing", label: "Halves on the bed", kind: "printed" },
    { match: /^bed$/, id: "bed", label: "Printer bed", kind: "reference" },
  ],
  "router-sled-riser-leg-v1": [
    { match: /^adjustable-body$/, id: "leg", label: "Leg", kind: "printed", explode: [0, 0, 0.45] },
    { match: /^shoe-/, id: "shoes", label: "Shoes", kind: "printed" },
    { match: /^spacer-1-(left|right)$/, id: "spacer-1", label: "1 in spacers", kind: "printed", explode: [0, 0, 0.08] },
    { match: /^spacer-3-4-/, id: "spacer-3-4", label: "3/4 in spacers", kind: "printed", explode: [0, 0, 0.16] },
    { match: /^spacer-1-2-/, id: "spacer-1-2", label: "1/2 in spacers", kind: "printed", explode: [0, 0, 0.24] },
    { match: /^spacer-1-4-/, id: "spacer-1-4", label: "1/4 in spacers", kind: "printed", explode: [0, 0, 0.32] },
    { match: /^bolt-/, id: "bolts", label: "M8 bolts", kind: "hardware", finish: "steel", explode: [0, 0, -0.35] },
    { match: /^washer-/, id: "washers", label: "Washers", kind: "hardware", finish: "steel", explode: [0, 0, 0.6] },
    { match: /^nut-/, id: "nuts", label: "M8 nuts", kind: "hardware", finish: "steel", explode: [0, 0, 0.7] },
    { match: /^rail-/, id: "rails", label: "SBR20 rails", kind: "reference", finish: "steel", explode: [0, 0.6, 0.45] },
    { match: /^board$/, id: "board", label: "Board", kind: "wood", explode: [0, 0.4, 0] },
  ],
  "sawstop-miter-runner-v1": [
    { match: /^adjustable-body$/, id: "runner", label: "Runner", kind: "printed" },
    { match: /^mount-/, id: "mounts", label: "Mounting screws", kind: "hardware", finish: "steel", explode: [0, 0, 0.2] },
    { match: /^adjuster-/, id: "adjusters", label: "Adjusting screws", kind: "hardware", finish: "steel", explode: [0, 0, 0.3] },
  ],
  "compact-wall-bracket-v1": [
    { match: /^(adjustable-body|right-bracket)$/, id: "brackets", label: "Brackets", kind: "printed" },
    { match: /^shelf$/, id: "shelf", label: "Shelf", kind: "wood", explode: [0, 0, 0.3] },
    { match: /^wall-screw-/, id: "wall-screws", label: "Wall screws", kind: "hardware", finish: "steel", explode: [0, -0.35, 0] },
    { match: /^shelf-screw-/, id: "shelf-screws", label: "Shelf screws", kind: "hardware", finish: "steel", explode: [0, 0, -0.25] },
    { match: /^wall$/, id: "wall", label: "Wall", kind: "reference", explode: [0, 0.3, 0] },
  ],
  "weighted-paper-towel-holder-v1": [
    { match: /^sand-fill-preview$/, id: "sand", label: "Sand fill", kind: "reference", finish: "sand", explode: [0.6, 0, 0] },
    { match: /./, id: "holder", label: "Holder", kind: "printed" },
  ],
};

const IGNORED = /(original-overlay|preview-stand-ins)$/;

/** Mesh key, or the key of its named group for unnamed members. */
function meshKey(mesh: THREE.Object3D, modelId: string): string | null {
  for (let node: THREE.Object3D | null = mesh; node && !(node instanceof THREE.Scene); node = node.parent) {
    if (node.userData.workbench) return null;
    if (node.name) {
      if (IGNORED.test(node.name)) return null;
      return node.name.startsWith(`${modelId}-`) ? node.name.slice(modelId.length + 1) : node.name;
    }
  }
  return null;
}

/** Meshes that represent real parts, leaving out guides, grids, and overlays. */
export function findPartMeshes(scene: THREE.Scene, modelId: string) {
  const found: Array<{ mesh: THREE.Mesh; key: string }> = [];
  scene.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const key = meshKey(object, modelId);
    if (key) found.push({ mesh: object, key });
  });
  return found;
}

export function buildParts(
  found: Array<{ mesh: THREE.Mesh; key: string }>,
  model: ModelConfig,
  params: ModelParams,
): Part[] {
  const rules = RULES[model.viewer] ?? [];
  const parts = new Map<string, Part>();
  // Each hand of the miter sled bracket is the mirror image of the other.
  const mirrored = model.viewer === "miter-sled-bracket-v1" && params.bladeSide < 0.5;
  const instances = new Map<string, Set<string>>();
  for (const { mesh, key } of found) {
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    const rule = rules.find((entry) => entry.match.test(key) && (entry.when?.(params) ?? true)) ?? fallbackRule(key, model, material);
    let part = parts.get(rule.id);
    if (!part) {
      const explode = new THREE.Vector3(...(rule.explode ?? [0, 0, 0]));
      if (mirrored) explode.x *= -1;
      part = {
        id: rule.id,
        label: rule.label,
        kind: rule.kind,
        finish: rule.finish ?? (rule.kind === "wood" ? "wood" : rule.kind === "hardware" ? "steel" : "plastic"),
        count: 0,
        color: `#${material.color?.getHexString() ?? "888888"}`,
        explode,
        meshes: [],
      };
      parts.set(rule.id, part);
      instances.set(rule.id, new Set());
    }
    part.meshes.push(mesh);
    // "fence-screw-2" and "fence-screw-head-2" are the same screw. Some models
    // number their hardware and others use its position: "washer--90-56.5".
    if (rule.kind === "hardware") {
      instances.get(rule.id)!.add(key.match(/-(-?[\d.]+(?:--?[\d.]+)*)$/)?.[1] ?? "1");
    } else if (/^(left|right|front|rear)-|adjustable-body/.test(key)) {
      instances.get(rule.id)!.add(key);
    }
  }
  for (const part of parts.values()) part.count = Math.max(1, instances.get(part.id)!.size);
  // The box body is one print however many shells the preview uses.
  return [...parts.values()].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

function fallbackRule(key: string, model: ModelConfig, material: THREE.MeshStandardMaterial): PartRule {
  if (key === "adjustable-body") return { match: /./, id: "body", label: model.name, kind: "printed" };
  const id = key.replace(/(-+[\d.]+)+$/, "");
  const label = id.replace(/-/g, " ").replace(/^./, (letter) => letter.toUpperCase());
  const metal = (material.metalness ?? 0) > 0.6;
  return { match: /./, id, label, kind: metal ? "hardware" : "printed" };
}
