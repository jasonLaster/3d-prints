/**
 * Everything the workbench does to the 3D view. It takes a stage (scene,
 * camera, renderer), watches the viewer's meshes each frame, and never edits
 * them: hiding uses render layers and exploding uses the matrix, so the
 * viewer's own state, STL exports, and print review are unaffected.
 */
import * as THREE from "three";
import type { ModelConfig, ModelParams } from "../models/types";
import { getModelDimensions } from "../models";
import { closestOnAxis } from "./handles";
import type { MeasureTarget, Measurement, SnapMode } from "./measure";
import { MeshFeatures, type EdgeGraph } from "./meshFeatures";
import { buildParts, findPartMeshes, type Part, type PartFinish } from "./parts";
import {
  AXIS_VECTORS,
  insideSlice,
  SectionCaps,
  sectionPlane,
  sliceEdges,
  sliceGeometry,
  type SectionState,
} from "./section";

export type Stage = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
};

export type EngineOptions = {
  params: ModelParams;
  hidden: ReadonlySet<string>;
  selected: string | null;
  explode: number;
  section: SectionState | null;
  measuring: boolean;
  snap: SnapMode;
  picks: MeasureTarget[];
  measurement: Measurement | null;
};

export type EngineEvents = {
  onParts: (parts: Part[]) => void;
  onSelect: (id: string | null) => void;
  onPick: (target: MeasureTarget) => void;
  onHover: (target: MeasureTarget | null) => void;
  /** Geometry was rebuilt, so measured features may no longer exist. */
  onGeometryChange: () => void;
};

export type PhotoPart = {
  geometry: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
  color: string;
  finish: PartFinish;
};

const HIDDEN_LAYER = 31;
const ACCENT = "#e58a2c";
/** Drawing order of cut faces where parts overlap: metal over plastic over wood. */
const CAP_LAYER = { wood: 0, reference: 1, printed: 2, hardware: 3 } as const;

type Hit = {
  point: THREE.Vector3;
  part: Part;
  /** Null when the ray lands on a cut face. */
  surface: { mesh: THREE.Mesh; triangle: number } | null;
};

export class WorkbenchEngine {
  parts: Part[] = [];
  /** Bounds of the visible parts, as displayed. */
  readonly bounds = new THREE.Box3();
  /** The same for printed parts only, which are what a cut is usually about. */
  readonly printedBounds = new THREE.Box3();

  private options: EngineOptions;
  private signature = "";
  private stale = true;
  private readonly overlay = new THREE.Group();
  private readonly raycaster = new THREE.Raycaster();
  private readonly features = new WeakMap<THREE.BufferGeometry, { version: number; features: MeshFeatures }>();
  private readonly highlight: THREE.Mesh;
  private readonly tint: THREE.MeshBasicMaterial;
  private tinted: Array<{ source: THREE.Mesh; mesh: THREE.Mesh }> = [];
  private readonly plane = new THREE.Plane();
  private caps: SectionCaps | null = null;
  private slices: Array<{ part: Part; segments: number[] }> = [];
  private sliceGraph: EdgeGraph | null = null;
  private clipped = new Set<THREE.Material>();
  private hover: MeasureTarget | null = null;
  private pointer: { x: number; y: number; touch: boolean } | null = null;
  private pressed: { id: number; x: number; y: number } | null = null;
  private readonly labelSizes = new WeakMap<HTMLElement, { text: string; width: number; height: number }>();
  private readonly anchors = new Map<HTMLElement, () => { at: THREE.Vector3; along?: THREE.Vector3 } | null>();
  private readonly canvas: HTMLCanvasElement;
  private handleEdge = 0;
  private dragging = false;

  constructor(
    private readonly stage: Stage,
    private readonly model: ModelConfig,
    private readonly lines: { hover: SVGPathElement; picks: SVGPathElement; dimension: SVGPathElement; frame: SVGPathElement },
    private readonly events: EngineEvents,
    options: EngineOptions,
  ) {
    this.options = options;
    this.canvas = stage.renderer.domElement;
    stage.renderer.localClippingEnabled = true;
    this.overlay.name = "workbench-overlay";
    this.overlay.userData.workbench = true;
    stage.scene.add(this.overlay);
    const glow = (opacity: number) =>
      new THREE.MeshBasicMaterial({
        color: ACCENT,
        depthWrite: false,
        opacity,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        side: THREE.DoubleSide,
        transparent: true,
      });
    this.tint = glow(0.42);
    this.highlight = new THREE.Mesh(new THREE.BufferGeometry(), glow(0.5));
    this.highlight.frustumCulled = false;
    this.highlight.renderOrder = 1000;
    this.overlay.add(this.highlight);

    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerleave", this.onPointerLeave);
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointerup", this.onPointerUp);
  }

  dispose() {
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    for (const { mesh } of findPartMeshes(this.stage.scene, this.model.id)) {
      mesh.layers.set(0);
      mesh.matrixAutoUpdate = true;
    }
    this.setClipping(null);
    this.caps?.dispose();
    this.tint.dispose();
    this.highlight.geometry.dispose();
    (this.highlight.material as THREE.Material).dispose();
    this.overlay.removeFromParent();
  }

  update(options: EngineOptions) {
    this.options = options;
    this.stale = true;
    if (!options.measuring) this.setHover(null);
  }

  /** Call once per frame, before rendering. */
  frame() {
    const { scene, camera } = this.stage;
    const found = findPartMeshes(scene, this.model.id);
    const signature = found
      .map(({ mesh, key }) => {
        const position = mesh.geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
        return `${key}:${mesh.id}:${mesh.geometry.id}:${position?.version ?? 0}`;
      })
      .join("|");
    if (signature !== this.signature) {
      const first = this.signature === "";
      this.signature = signature;
      this.parts = buildParts(found, this.model, this.options.params);
      this.stale = true;
      this.events.onParts(this.parts);
      if (!first) this.events.onGeometryChange();
    }
    if (this.stale) {
      this.stale = false;
      this.layout();
    }
    camera.updateMatrixWorld();
    if (this.pointer && this.options.measuring) {
      this.setHover(this.targetAt(this.pointer.x, this.pointer.y, this.pointer.touch));
      this.pointer = null;
    }
    this.drawLines();
    this.placeAnchors();
  }

  /** Some layouts raise the printed body off the plate. */
  bodyLift() {
    return this.stage.scene.getObjectByName(`${this.model.id}-adjustable-body`)?.position.z ?? 0;
  }

  private isVisible(part: Part) {
    return !this.options.hidden.has(part.id);
  }

  /** Apply visibility, exploded offsets, tint, and the cutting plane. */
  private layout() {
    const { explode, params, section, selected } = this.options;
    const dimensions = getModelDimensions(this.model, params);
    const size = Math.max(dimensions.length, dimensions.width, dimensions.height);
    this.bounds.makeEmpty();
    this.printedBounds.makeEmpty();
    // The ground grid would slice through lowered or cut-open parts.
    this.stage.scene.traverse((object) => {
      if (object instanceof THREE.GridHelper) object.layers.set(explode > 0 || section ? HIDDEN_LAYER : 0);
    });
    for (const mesh of this.tinted) mesh.mesh.removeFromParent();
    this.tinted = [];
    for (const part of this.parts) {
      const visible = this.isVisible(part);
      const offset = part.explode.clone().multiplyScalar(explode * size);
      for (const mesh of part.meshes) {
        mesh.layers.set(visible ? 0 : HIDDEN_LAYER);
        // Own the matrix, not the position, which belongs to the viewer.
        mesh.matrixAutoUpdate = false;
        mesh.matrix.compose(mesh.position.clone().add(offset), mesh.quaternion, mesh.scale);
        mesh.updateMatrixWorld(true);
        if (!visible) continue;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        const box = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
        this.bounds.union(box);
        if (part.kind === "printed") this.printedBounds.union(box);
        if (part.id === selected) {
          const tint = new THREE.Mesh(mesh.geometry, this.tint);
          tint.matrixAutoUpdate = false;
          tint.matrix.copy(mesh.matrixWorld);
          tint.renderOrder = 950;
          this.overlay.add(tint);
          this.tinted.push({ source: mesh, mesh: tint });
        }
      }
    }
    this.layoutSection(section);
    this.overlay.updateMatrixWorld(true);
  }

  private setClipping(plane: THREE.Plane | null) {
    const wanted = new Set<THREE.Material>();
    if (plane) {
      wanted.add(this.tint);
      for (const part of this.parts) {
        for (const mesh of part.meshes) wanted.add(mesh.material as THREE.Material);
      }
    }
    for (const material of this.clipped) if (!wanted.has(material)) material.clippingPlanes = null;
    for (const material of wanted) material.clippingPlanes = [plane!];
    this.clipped = wanted;
  }

  private layoutSection(section: SectionState | null) {
    if (!section || this.bounds.isEmpty()) {
      this.setClipping(null);
      this.caps?.dispose();
      this.caps = null;
      this.slices = [];
      this.sliceGraph = null;
      return;
    }
    this.plane.copy(sectionPlane(section));
    this.setClipping(this.plane);
    if (!this.caps) {
      this.caps = new SectionCaps(this.plane);
      this.overlay.add(this.caps.group);
    }
    const visible = this.parts.filter((part) => this.isVisible(part));
    const sliced = visible.flatMap((part) =>
      part.meshes.map((mesh) => ({
        part,
        mesh,
        segments: sliceGeometry(mesh.geometry, mesh.matrixWorld, this.plane),
      })),
    );
    const cut = sliced.filter((entry) => entry.segments.length > 0);
    this.slices = cut
      .map(({ part, segments }) => ({ part, segments }))
      .sort((a, b) => CAP_LAYER[b.part.kind] - CAP_LAYER[a.part.kind]);
    this.sliceGraph = null;
    this.caps.setSources(
      cut.map(({ part, mesh }) => ({
        mesh,
        matrix: mesh.matrixWorld,
        color: new THREE.Color(part.color).lerp(new THREE.Color("#ffffff"), part.kind === "hardware" ? 0.25 : 0.12),
        layer: CAP_LAYER[part.kind],
      })),
    );
    this.caps.update(section, this.bounds, cut.map((entry) => entry.segments));
  }

  // -------------------------------------------------------------------------
  // Picking and snapping
  // -------------------------------------------------------------------------

  private rayAt(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    this.raycaster.setFromCamera(
      new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2),
      this.stage.camera,
    );
    return this.raycaster.ray;
  }

  private hitAt(clientX: number, clientY: number): Hit | null {
    const ray = this.rayAt(clientX, clientY);
    const { section } = this.options;
    let best: Hit | null = null;
    let nearest = Infinity;
    for (const part of this.parts) {
      if (!this.isVisible(part)) continue;
      for (const mesh of part.meshes) {
        for (const hit of this.raycaster.intersectObject(mesh, false)) {
          if (hit.distance >= nearest) break;
          if (section && this.plane.distanceToPoint(hit.point) < 0) continue;
          nearest = hit.distance;
          best = { point: hit.point, part, surface: { mesh, triangle: hit.faceIndex ?? 0 } };
          break;
        }
      }
    }
    // Entering the kept side through the plane means the cut face is in front.
    if (section && ray.direction.dot(this.plane.normal) > 0) {
      const point = ray.intersectPlane(this.plane, new THREE.Vector3());
      if (point && point.distanceTo(ray.origin) < nearest + 1e-6) {
        const slice = this.slices.find((entry) => insideSlice(entry.segments, section.axis, point));
        if (slice) best = { point, part: slice.part, surface: null };
      }
    }
    return best;
  }

  private featuresOf(geometry: THREE.BufferGeometry) {
    const version = (geometry.getAttribute("position") as THREE.BufferAttribute).version;
    const cached = this.features.get(geometry);
    if (cached?.version === version) return cached.features;
    const features = new MeshFeatures(geometry);
    this.features.set(geometry, { version, features });
    return features;
  }

  /** What the measure tool would pick at a screen position. */
  targetAt(clientX: number, clientY: number, touch = false): MeasureTarget | null {
    const reach = touch ? 22 : 11;
    let hit = this.hitAt(clientX, clientY);
    // Just outside the silhouette still counts, or outer corners would be
    // almost impossible to catch.
    for (let step = 0; !hit && step < 8; step += 1) {
      const angle = (step / 8) * Math.PI * 2;
      hit = this.hitAt(clientX + Math.cos(angle) * reach * 0.7, clientY + Math.sin(angle) * reach * 0.7);
    }
    if (!hit) return null;

    const { snap, section } = this.options;
    const { camera } = this.stage;
    const depth = hit.point.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()));
    const millimetersPerPixel =
      (2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / this.canvas.clientHeight;
    const tolerance = reach * millimetersPerPixel * (snap === "auto" ? 1 : 4);

    let graph: EdgeGraph;
    let toWorld: THREE.Matrix4;
    if (hit.surface) {
      graph = this.featuresOf(hit.surface.mesh.geometry).edges;
      toWorld = hit.surface.mesh.matrixWorld;
    } else {
      this.sliceGraph ??= sliceEdges(this.slices.flatMap((slice) => slice.segments));
      graph = this.sliceGraph;
      toWorld = new THREE.Matrix4();
    }
    const local = hit.point.clone().applyMatrix4(toWorld.clone().invert());
    const shown = (point: THREE.Vector3) =>
      !section || this.plane.distanceToPoint(point.clone().applyMatrix4(toWorld)) > -0.01;

    if (snap === "auto" || snap === "corner") {
      let nearest = tolerance;
      let corner: THREE.Vector3 | null = null;
      for (const index of graph.corners) {
        const distance = graph.vertices[index].distanceTo(local);
        if (distance < nearest && shown(graph.vertices[index])) {
          nearest = distance;
          corner = graph.vertices[index];
        }
      }
      if (corner) return { type: "corner", at: corner.clone().applyMatrix4(toWorld) };
      if (snap === "corner") return null;
    }
    if (snap === "auto" || snap === "edge") {
      let nearest = tolerance * (snap === "auto" ? 0.8 : 1);
      let segment = -1;
      const at = new THREE.Vector3();
      const line = new THREE.Line3();
      const foot = new THREE.Vector3();
      for (let index = 0; index < graph.segments.length; index += 2) {
        line.start = graph.vertices[graph.segments[index]];
        line.end = graph.vertices[graph.segments[index + 1]];
        line.closestPointToPoint(local, true, foot);
        const distance = foot.distanceTo(local);
        if (distance < nearest && shown(foot)) {
          nearest = distance;
          segment = index / 2;
          at.copy(foot);
        }
      }
      if (segment >= 0) {
        const edge = graph.resolve(segment);
        at.applyMatrix4(toWorld);
        if (edge.type === "circle") {
          return {
            type: "circle",
            at,
            center: edge.circle.center.clone().applyMatrix4(toWorld),
            normal: edge.circle.normal.clone().transformDirection(toWorld),
            radius: edge.circle.radius,
            loop: edge.loop.map((point) => point.clone().applyMatrix4(toWorld)),
          };
        }
        if (edge.type === "line") {
          return {
            type: "line",
            at,
            a: edge.a.clone().applyMatrix4(toWorld),
            b: edge.b.clone().applyMatrix4(toWorld),
          };
        }
        return { type: "point", at };
      }
      if (snap === "edge") return null;
    }
    if (!hit.surface) return { type: "face", at: hit.point, normal: this.plane.normal.clone(), triangles: [] };
    const features = this.featuresOf(hit.surface.mesh.geometry);
    const face = features.face(hit.surface.triangle);
    if (!face.flat) return { type: "point", at: hit.point };
    return {
      type: "face",
      at: hit.point,
      normal: face.normal.transformDirection(toWorld),
      triangles: face.triangles.flatMap((triangle) =>
        features.triangle(triangle).map((vertex) => features.vertices[vertex].clone().applyMatrix4(toWorld)),
      ),
    };
  }

  private setHover(target: MeasureTarget | null) {
    if (target === this.hover) return;
    this.hover = target;
    this.events.onHover(target);
  }

  /** Snap at a position given by the keyboard crosshair. */
  hoverAt(clientX: number, clientY: number) {
    this.pointer = { x: clientX, y: clientY, touch: false };
  }

  pickAt(clientX: number, clientY: number, touch = false) {
    const target = this.targetAt(clientX, clientY, touch);
    if (target) this.events.onPick(target);
  }

  private readonly onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === "touch" || event.buttons !== 0) return;
    if (this.options.measuring) this.hoverAt(event.clientX, event.clientY);
  };

  private readonly onPointerLeave = () => {
    this.pointer = null;
    this.setHover(null);
  };

  private readonly onPointerDown = (event: PointerEvent) => {
    // A second finger means a pinch, not a tap.
    this.pressed =
      event.isPrimary && event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
  };

  private readonly onPointerUp = (event: PointerEvent) => {
    const pressed = this.pressed;
    this.pressed = null;
    if (!pressed || pressed.id !== event.pointerId) return;
    const touch = event.pointerType === "touch";
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > (touch ? 10 : 4)) return;
    if (this.options.measuring) this.pickAt(event.clientX, event.clientY, touch);
    else this.events.onSelect(this.hitAt(event.clientX, event.clientY)?.part.id ?? null);
  };

  // -------------------------------------------------------------------------
  // Screen-space overlays
  // -------------------------------------------------------------------------

  private project(point: THREE.Vector3) {
    const projected = point.clone().project(this.stage.camera);
    if (projected.z > 1) return null;
    return {
      x: ((projected.x + 1) / 2) * this.canvas.clientWidth,
      y: ((1 - projected.y) / 2) * this.canvas.clientHeight,
    };
  }

  private polyline(points: THREE.Vector3[], closed = false) {
    const projected = points.map((point) => this.project(point));
    if (projected.length === 0 || projected.some((point) => point === null)) return "";
    return `M${projected.map((point) => `${point!.x.toFixed(1)} ${point!.y.toFixed(1)}`).join("L")}${closed ? "Z" : ""}`;
  }

  private dot(point: THREE.Vector3, radius: number) {
    const center = this.project(point);
    if (!center) return "";
    return `M${(center.x - radius).toFixed(1)} ${center.y.toFixed(1)}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0`;
  }

  private outline(target: MeasureTarget) {
    switch (target.type) {
      case "line":
        return this.polyline([target.a, target.b]);
      case "circle":
        return this.polyline(target.loop, true) + this.dot(target.center, 3);
      default:
        return this.dot(target.at, target.type === "corner" ? 6 : 3);
    }
  }

  private drawLines() {
    const { measurement, picks, section } = this.options;
    const draw = (path: SVGPathElement, d: string) => {
      if (path.getAttribute("d") !== d) path.setAttribute("d", d);
    };
    draw(this.lines.hover, this.hover ? this.outline(this.hover) : "");
    draw(this.lines.picks, picks.map((pick) => this.outline(pick)).join(""));
    draw(
      this.lines.dimension,
      measurement
        ? this.polyline([measurement.from, measurement.to]) + this.dot(measurement.from, 4) + this.dot(measurement.to, 4)
        : "",
    );
    draw(this.lines.frame, section ? this.polyline(this.sectionFrame(section), true) : "");

    const faces = [...picks, ...(this.hover ? [this.hover] : [])].flatMap((target) =>
      target.type === "face" ? target.triangles : [],
    );
    const position = this.highlight.geometry.getAttribute("position");
    if ((position?.count ?? 0) !== faces.length || faces.some((point, index) =>
      index % 97 === 0 && point.distanceToSquared(new THREE.Vector3().fromBufferAttribute(position, index)) > 1e-6)) {
      this.highlight.geometry.dispose();
      this.highlight.geometry = new THREE.BufferGeometry().setFromPoints(faces);
    }
    this.highlight.visible = faces.length > 0;
  }

  private sectionFrame(section: SectionState, bounds = this.bounds) {
    const box = bounds.clone().expandByScalar(bounds.getSize(new THREE.Vector3()).length() * 0.03);
    const [u, v] = (["x", "y", "z"] as const).filter((axis) => axis !== section.axis);
    return ([["min", "min"], ["max", "min"], ["max", "max"], ["min", "max"]] as const).map(([atU, atV]) => {
      const point = new THREE.Vector3();
      point[section.axis] = section.position;
      point[u] = box[atU][u];
      point[v] = box[atV][v];
      return point;
    });
  }

  /** Where the drag handle of the cutting plane sits. */
  sectionAnchor() {
    const { section } = this.options;
    if (!section || this.bounds.isEmpty()) return null;
    // Beside the printed parts, on whichever side is in clear view.
    const frame = this.sectionFrame(section, this.printedBounds.isEmpty() ? this.bounds : this.printedBounds);
    const edges = [1, 3, 2, 0].map((corner) => frame[corner].clone().add(frame[(corner + 1) % 4]).multiplyScalar(0.5));
    const panel = this.canvas.closest(".scene-panel")?.querySelector(".wb-panel")?.getBoundingClientRect();
    const area = this.canvas.getBoundingClientRect();
    const clear = (point: THREE.Vector3) => {
      const at = this.project(point);
      if (!at || at.x < 84 || at.x > area.width - 30 || at.y < 70 || at.y > area.height - 70) return false;
      const [x, y] = [at.x + area.left, at.y + area.top];
      return !panel || x < panel.left - 24 || x > panel.right + 24 || y < panel.top - 24 || y > panel.bottom + 24;
    };
    if (!this.dragging && !clear(edges[this.handleEdge])) {
      this.handleEdge = Math.max(0, edges.findIndex(clear));
    }
    return { at: edges[this.handleEdge], along: AXIS_VECTORS[section.axis] };
  }

  /** Keep an HTML element pinned to a point in the model. */
  anchor(element: HTMLElement, locate: () => { at: THREE.Vector3; along?: THREE.Vector3 } | null) {
    this.anchors.set(element, locate);
    return () => {
      this.anchors.delete(element);
    };
  }

  private placeAnchors() {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const shownAt: Array<{ element: HTMLElement; x: number; y: number }> = [];
    for (const [element, locate] of this.anchors) {
      const target = locate();
      const at = target && this.project(target.at);
      const shown = !!at && at.x > -40 && at.y > -40 && at.x < width + 40 && at.y < height + 40;
      element.style.visibility = shown ? "visible" : "hidden";
      if (!shown) continue;
      element.style.translate = `${at.x.toFixed(1)}px ${at.y.toFixed(1)}px`;
      shownAt.push({ element, x: at.x, y: at.y });
      if (!target.along) continue;
      const scale = this.stage.camera.position.distanceTo(target.at) * 0.05;
      const tip = this.project(target.at.clone().addScaledVector(target.along, scale));
      if (tip) {
        element.style.setProperty("--angle", `${Math.atan2(tip.y - at.y, tip.x - at.x).toFixed(3)}rad`);
      }
    }
    this.placeLabels(shownAt, width);
  }

  /**
   * Put each handle's label beside it where it covers no other label or handle.
   * One with no room is hidden until its handle is pointed at or focused.
   */
  private placeLabels(handles: Array<{ element: HTMLElement; x: number; y: number }>, width: number) {
    const taken = handles.map(({ element, x, y }) => ({ element, left: x - 13, right: x + 13, top: y - 13, bottom: y + 13 }));
    for (const { element, x, y } of handles) {
      const label = element.querySelector<HTMLElement>(".wb-handle-label");
      if (!label) continue;
      // Reading a size forces layout, so only do it when the text changes.
      const text = label.textContent ?? "";
      let size = this.labelSizes.get(label);
      if (size?.text !== text) {
        size = { text, width: label.offsetWidth, height: label.offsetHeight };
        this.labelSizes.set(label, size);
      }
      const { width: w, height: h } = size;
      const near = x > width * 0.55 ? ["left", "right"] : ["right", "left"];
      const spots = near.flatMap((side) => [0, -20, 20].map((shift) => ({ side, shift })));
      // Stay put while orbiting unless something is in the way.
      const last = spots.find(({ side, shift }) => element.dataset.side === side && element.dataset.shift === `${shift}`);
      if (last) spots.unshift(last);
      const spot = spots.find(({ side, shift }) => {
        const left = side === "right" ? x + 26 : x - 26 - w;
        const box = { left, right: left + w, top: y - 12 + shift, bottom: y - 12 + shift + h };
        if (box.left < 0 || box.right > width) return false;
        if (taken.some((other) => other.element !== element && box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)) return false;
        taken.push({ element: label, ...box });
        return true;
      });
      const { side, shift } = spot ?? spots[0];
      element.dataset.side = side;
      element.dataset.shift = `${shift}`;
      element.dataset.crowded = `${!spot}`;
      label.style.top = `${shift - 12}px`;
    }
  }

  /**
   * Drag along a line in the model. `onTravel` gets the distance in mm from
   * where the drag began.
   */
  dragAlong(
    event: { pointerId: number; clientX: number; clientY: number; currentTarget: HTMLElement },
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    onTravel: (millimeters: number) => void,
    onEnd: () => void,
  ) {
    const element = event.currentTarget;
    const start = closestOnAxis(origin, direction, this.rayAt(event.clientX, event.clientY));
    if (start === null) return false;
    element.setPointerCapture(event.pointerId);
    this.dragging = true;
    let queued = 0;
    let latest: PointerEvent | null = null;
    // One update per frame, since each one may rebuild the model.
    const apply = () => {
      queued = 0;
      if (!latest) return;
      const travel = closestOnAxis(origin, direction, this.rayAt(latest.clientX, latest.clientY));
      if (travel !== null) onTravel(travel - start);
    };
    const move = (next: PointerEvent) => {
      if (next.pointerId !== event.pointerId) return;
      latest = next;
      if (!queued) queued = requestAnimationFrame(apply);
    };
    const stop = (next: PointerEvent) => {
      if (next.pointerId !== event.pointerId) return;
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", stop);
      element.removeEventListener("pointercancel", stop);
      cancelAnimationFrame(queued);
      apply();
      this.dragging = false;
      onEnd();
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", stop);
    element.addEventListener("pointercancel", stop);
    return true;
  }

  /** The visible parts exactly as shown, for the photo renderer. */
  photoParts(): PhotoPart[] {
    return this.parts.filter((part) => this.isVisible(part)).flatMap((part) =>
      part.meshes.map((mesh) => ({
        geometry: mesh.geometry,
        matrix: mesh.matrixWorld.clone(),
        color: part.color,
        finish: part.finish,
      })),
    );
  }
}
