/**
 * Workbench tools for the 3D viewer: parts, measure, cut plane, drag handles,
 * photo render, and shortcuts. The viewer connects through `stage` (its scene,
 * camera, renderer) and `frameRef` (called before each frame is drawn).
 */
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Camera, Eye, EyeOff, FlipHorizontal2, Keyboard, ListTree, Move3d, Ruler, Slice, X } from "lucide-react";
import * as THREE from "three";
import { getEditLimits } from "../models/parameters";
import { getPrintDefinition } from "../models/registry";
import { getParam } from "../models/shared";
import type { LengthUnit, ModelConfig, ModelParams } from "../models/types";
import { formatLength } from "../units";
import { WorkbenchEngine, type PhotoPart, type Stage } from "./engine";
import { dragStep, getHandles, handleMotion, snapToUnit, type Handle } from "./handles";
import {
  describeTarget,
  formatMeasured,
  formatMeasuredAlternate,
  measureBetween,
  type MeasureTarget,
  type SnapMode,
} from "./measure";
import { PART_KIND_LABELS, type Part, type PartKind } from "./parts";
import type { SectionAxis, SectionState } from "./section";
import { SHORTCUTS, useShortcuts, type ShortcutAction } from "./shortcuts";
import "./workbench.css";

const RenderDialog = lazy(() => import("./RenderDialog"));

type ViewPreset = "iso" | "top" | "bottom" | "xEdge" | "yEdge";

const SNAP_LABELS: Record<SnapMode, string> = { auto: "Auto", corner: "Corner", edge: "Edge", face: "Face" };
const AXES: SectionAxis[] = ["x", "y", "z"];
const NONE: ReadonlySet<string> = new Set();

export type WorkbenchProps = {
  stage: () => Stage | null;
  frameRef: MutableRefObject<(() => boolean) | null>;
  host: HTMLElement | null;
  model: ModelConfig;
  params: ModelParams;
  unit: LengthUnit;
  onParamChange: (key: string, value: number) => void;
  onView: (preset: ViewPreset) => void;
};

export function Workbench({ stage, frameRef, host, model, params, unit, onParamChange, onView }: WorkbenchProps) {
  const engineRef = useRef<WorkbenchEngine | null>(null);
  const [engine, setEngine] = useState<WorkbenchEngine | null>(null);
  const hoverLine = useRef<SVGPathElement | null>(null);
  const pickLine = useRef<SVGPathElement | null>(null);
  const dimensionLine = useRef<SVGPathElement | null>(null);
  const frameLine = useRef<SVGPathElement | null>(null);

  const [parts, setParts] = useState<Part[]>([]);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(NONE);
  const [selected, setSelected] = useState<string | null>(null);
  const [explode, setExplode] = useState(0);
  const [partsOpen, setPartsOpen] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const [snap, setSnap] = useState<SnapMode>("auto");
  const [picks, setPicks] = useState<MeasureTarget[]>([]);
  const [hover, setHover] = useState<MeasureTarget | null>(null);
  const [section, setSection] = useState<SectionState | null>(null);
  const [handlesOn, setHandlesOn] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [photo, setPhoto] = useState<{ parts: PhotoPart[]; camera: THREE.PerspectiveCamera } | null>(null);
  const crosshair = useRef<HTMLButtonElement | null>(null);
  /** Set by the keyboard shortcut. The crosshair can appear a little later. */
  const focusCrosshair = useRef(false);

  const measurement = useMemo(
    () => (picks.length === 2 ? measureBetween(picks[0], picks[1]) : null),
    [picks],
  );
  const handles = useMemo(() => getHandles(model, params), [model, params]);
  const canExplode = parts.length > 1 && parts.some((part) => part.explode.lengthSq() > 0);
  const options = { params, hidden, selected, explode, section, measuring, snap, picks, measurement };
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const current = stage();
    if (!current) return undefined;
    const next = new WorkbenchEngine(
      current,
      model,
      {
        hover: hoverLine.current!,
        picks: pickLine.current!,
        dimension: dimensionLine.current!,
        frame: frameLine.current!,
      },
      {
        onParts: (list) => {
          setParts(list);
          // Assembly options can remove a part that was selected.
          setSelected((id) => (list.some((part) => part.id === id) ? id : null));
        },
        onSelect: setSelected,
        onPick: (target) => setPicks((list) => (list.length === 2 ? [target] : [...list, target])),
        onHover: setHover,
        onGeometryChange: () => setPicks((list) => (list.length ? [] : list)),
      },
      optionsRef.current,
    );
    engineRef.current = next;
    setEngine(next);
    return () => {
      engineRef.current = null;
      setEngine(null);
      next.dispose();
    };
  }, [model, stage]);

  useEffect(() => {
    engineRef.current?.update(optionsRef.current);
  }, [params, hidden, selected, explode, section, measuring, snap, picks, measurement]);

  useEffect(() => {
    // Leave the graphics device to the photo while it renders.
    frameRef.current = () => {
      if (photo) return false;
      engineRef.current?.frame();
      return true;
    };
    return () => {
      frameRef.current = null;
    };
  }, [frameRef, photo]);

  const toggleMeasuring = useCallback((on?: boolean) => {
    setMeasuring((current) => {
      const next = on ?? !current;
      // Exploded parts are not at their real distances.
      if (next) {
        setExplode(0);
        setHandlesOn(false);
      } else {
        setPicks([]);
      }
      return next;
    });
  }, []);

  const changeExplode = (value: number) => {
    setExplode(value);
    if (value === 0) return;
    toggleMeasuring(false);
    setHandlesOn(false);
  };

  const toggleHandles = () => {
    setHandlesOn(!handlesOn);
    if (handlesOn) return;
    // One set of on-model controls at a time, and handles sit on assembled parts.
    toggleMeasuring(false);
    setExplode(0);
  };

  const sectionRange = (axis: SectionAxis): [number, number] => {
    const bounds = engineRef.current?.bounds;
    return bounds && !bounds.isEmpty() ? [bounds.min[axis], bounds.max[axis]] : [-1, 1];
  };
  const openSection = (axis: SectionAxis = "y") => {
    const printed = engineRef.current?.printedBounds;
    const [min, max] = printed && !printed.isEmpty() ? [printed.min[axis], printed.max[axis]] : sectionRange(axis);
    // Keep the far side, so the cut faces the default camera.
    setSection({ axis, position: (min + max) / 2, flipped: axis === "y" });
  };

  const isolate = (id: string) => {
    const others = parts.filter((part) => part.id !== id).map((part) => part.id);
    const alone = !hidden.has(id) && others.every((other) => hidden.has(other));
    setHidden(alone ? NONE : new Set(others));
    setSelected(id);
  };
  const toggleHidden = (id: string) =>
    setHidden((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const openPhoto = () => {
    const current = stage();
    if (!current || !engineRef.current) return;
    const visible = engineRef.current.photoParts();
    if (visible.length) setPhoto({ parts: visible, camera: current.camera.clone() });
  };

  const run = (action: ShortcutAction) => {
    switch (action) {
      case "parts": return setPartsOpen((open) => !open);
      case "measure":
        focusCrosshair.current = !measuring;
        toggleMeasuring();
        return undefined;
      case "section": return section ? setSection(null) : openSection();
      case "explode": return canExplode ? changeExplode(explode > 0 ? 0 : 1) : undefined;
      case "handles": return handles.length ? toggleHandles() : undefined;
      case "render": return openPhoto();
      case "hide": return selected ? toggleHidden(selected) : undefined;
      case "isolate": return selected ? isolate(selected) : undefined;
      case "showAll": return setHidden(NONE);
      case "front": return onView("xEdge");
      case "right": return onView("yEdge");
      case "top": return onView("top");
      case "bottom": return onView("bottom");
      case "iso": return onView("iso");
      case "help": return setHelpOpen(true);
      case "escape":
        if (picks.length) return setPicks([]);
        if (measuring) return toggleMeasuring(false);
        if (selected) return setSelected(null);
        if (section) return setSection(null);
        if (handlesOn) return setHandlesOn(false);
        return setPartsOpen(false);
    }
  };
  useShortcuts(run);

  const selectedPart = parts.find((part) => part.id === selected) ?? null;
  const panelOpen = partsOpen || measuring || section !== null;

  return (
    <>
      <div aria-label="Workbench tools" className="wb-toolbar" role="toolbar">
        <ToolButton icon={<ListTree />} keys="P" label="Parts" onClick={() => run("parts")} pressed={partsOpen} />
        <ToolButton icon={<Ruler />} keys="M" label="Measure" onClick={() => toggleMeasuring()} pressed={measuring} />
        <ToolButton icon={<Slice />} keys="X" label="Cut plane" onClick={() => run("section")} pressed={section !== null} />
        {handles.length ? (
          <ToolButton icon={<Move3d />} keys="D" label="Drag" onClick={() => run("handles")} pressed={handlesOn} title="Drag handles" />
        ) : null}
        <ToolButton icon={<Camera />} keys="R" label="Render" onClick={openPhoto} title="Photo render" />
        <ToolButton icon={<Keyboard />} iconOnly keys="?" label="Keyboard shortcuts" onClick={() => setHelpOpen(true)} />
      </div>

      <svg aria-hidden="true" className="wb-lines">
        <path className="wb-line-frame" ref={frameLine} />
        <path className="wb-line-hover" ref={hoverLine} />
        <path className="wb-line-picks" ref={pickLine} />
        <path className="wb-line-dimension" ref={dimensionLine} />
      </svg>

      <div className="wb-anchors">
        {engine && measurement ? (
          <Anchored
            className="wb-dimension"
            engine={engine}
            locate={() => ({ at: measurement.from.clone().add(measurement.to).multiplyScalar(0.5) })}
          >
            {formatMeasured(measurement.distance, unit)}
          </Anchored>
        ) : null}
        {engine && selectedPart && !hidden.has(selectedPart.id) && parts.length > 1 ? (
          <Anchored className="wb-part-tag" engine={engine} locate={() => partTop(selectedPart)}>
            {partTitle(selectedPart)}
          </Anchored>
        ) : null}
        {engine && section ? (
          <SectionHandle
            engine={engine}
            onChange={(position) => setSection((current) => current && { ...current, position })}
            range={sectionRange(section.axis)}
            section={section}
            unit={unit}
          />
        ) : null}
        {engine && handlesOn
          ? handles.map((handle) => (
              <ParameterHandle
                engine={engine}
                handle={handle}
                key={handle.parameter}
                model={model}
                onChange={(value) => onParamChange(handle.parameter, value)}
                params={params}
                unit={unit}
              />
            ))
          : null}
        {engine && measuring ? <Crosshair engine={engine} ref_={crosshair} takeFocus={focusCrosshair} /> : null}
      </div>

      {host && panelOpen
        ? createPortal(
            <div className="wb-panel">
              {measuring ? (
                <Card onClose={() => toggleMeasuring(false)} title="Measure">
                  <Segments
                    label="Snap to"
                    onChange={setSnap}
                    options={(Object.keys(SNAP_LABELS) as SnapMode[]).map((mode) => [mode, SNAP_LABELS[mode]])}
                    value={snap}
                  />
                  <div className="wb-measure-result" data-testid="measure-result" role="status">
                    {measurement ? (
                      <>
                        <strong data-millimeters={measurement.distance.toFixed(4)}>
                          {formatMeasured(measurement.distance, unit)}
                        </strong>
                        <span>{formatMeasuredAlternate(measurement.distance, unit)}</span>
                        <span>{measurement.basis}</span>
                        {measurement.angle !== undefined ? <span>Angle {measurement.angle.toFixed(2)}°</span> : null}
                        <dl>
                          {AXES.map((axis) => (
                            <div key={axis}>
                              <dt>{axis.toUpperCase()}</dt>
                              <dd>{formatMeasured(Math.abs(measurement.to[axis] - measurement.from[axis]), unit)}</dd>
                            </div>
                          ))}
                        </dl>
                      </>
                    ) : picks.length === 1 ? (
                      <span>{describeTarget(picks[0], unit)}. Pick a second feature.</span>
                    ) : (
                      <span>Pick a corner, edge, hole rim, or face.</span>
                    )}
                  </div>
                  <p className="wb-hover" data-testid="measure-hover">
                    {hover ? describeTarget(hover, unit) : "\u00a0"}
                  </p>
                  {picks.length ? (
                    <button className="wb-text-button" onClick={() => setPicks([])} type="button">Clear</button>
                  ) : null}
                </Card>
              ) : null}

              {section ? (
                <Card onClose={() => setSection(null)} title="Cut plane">
                  <div className="wb-row">
                    <Segments
                      label="Cut across"
                      onChange={(axis: SectionAxis) => openSection(axis)}
                      options={AXES.map((axis) => [axis, axis.toUpperCase()])}
                      value={section.axis}
                    />
                    <button
                      aria-label="Flip kept side"
                      aria-pressed={section.flipped}
                      className="wb-icon"
                      onClick={() => setSection({ ...section, flipped: !section.flipped })}
                      title="Flip kept side"
                      type="button"
                    >
                      <FlipHorizontal2 aria-hidden="true" />
                    </button>
                  </div>
                  <SectionSlider
                    onChange={(position) => setSection({ ...section, position })}
                    range={sectionRange(section.axis)}
                    section={section}
                    unit={unit}
                  />
                </Card>
              ) : null}

              {partsOpen ? (
                <Card onClose={() => setPartsOpen(false)} title="Parts">
                  <PartsTree
                    hidden={hidden}
                    onIsolate={isolate}
                    onSelect={(id) => setSelected((current) => (current === id ? null : id))}
                    onToggle={toggleHidden}
                    parts={parts}
                    selected={selected}
                  />
                  {hidden.size ? (
                    <button className="wb-text-button" onClick={() => setHidden(NONE)} type="button">
                      Show all parts
                    </button>
                  ) : null}
                  {canExplode ? (
                    <label className="wb-slider">
                      <span>Explode</span>
                      <input
                        aria-valuetext={`${Math.round(explode * 100)}%`}
                        max={1}
                        min={0}
                        onChange={(event) => changeExplode(Number(event.target.value))}
                        step={0.01}
                        type="range"
                        value={explode}
                      />
                    </label>
                  ) : null}
                </Card>
              ) : null}
            </div>,
            host,
          )
        : null}

      {helpOpen ? <ShortcutHelp onClose={() => setHelpOpen(false)} /> : null}
      {photo
        ? createPortal(
            <Suspense fallback={<div className="wb-loading" role="status">Loading the renderer…</div>}>
              <RenderDialog
                camera={photo.camera}
                fileName={`${model.id}-render.png`}
                hasCutPlane={section !== null}
                onClose={() => setPhoto(null)}
                parts={photo.parts}
              />
            </Suspense>,
            document.body,
          )
        : null}
    </>
  );
}

function partTitle(part: Part) {
  return part.count > 1 ? `${part.label} ×${part.count}` : part.label;
}

function partTop(part: Part) {
  const box = new THREE.Box3();
  for (const mesh of part.meshes) {
    if (mesh.geometry.boundingBox) box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
  }
  if (box.isEmpty()) return null;
  const at = box.getCenter(new THREE.Vector3());
  at.z = box.max.z;
  return { at };
}

function ToolButton({
  icon,
  iconOnly = false,
  keys,
  label,
  onClick,
  pressed,
  title = label,
}: {
  icon: ReactNode;
  iconOnly?: boolean;
  keys: string;
  label: string;
  onClick: () => void;
  pressed?: boolean;
  title?: string;
}) {
  return (
    <button
      aria-keyshortcuts={keys}
      aria-label={title}
      aria-pressed={pressed}
      className={iconOnly ? "wb-tool wb-tool-end" : "wb-tool"}
      onClick={onClick}
      title={`${title} (${keys})`}
      type="button"
    >
      {icon}
      {iconOnly ? null : <span>{label}</span>}
    </button>
  );
}

function Card({ children, onClose, title }: { children: ReactNode; onClose: () => void; title: string }) {
  return (
    <section aria-label={title} className="wb-card">
      <header>
        <h2>{title}</h2>
        <button aria-label={`Close ${title.toLowerCase()}`} className="wb-icon" onClick={onClose} type="button">
          <X aria-hidden="true" />
        </button>
      </header>
      {children}
    </section>
  );
}

function Segments<Value extends string>({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: Value) => void;
  options: Array<[Value, string]>;
  value: Value;
}) {
  return (
    <div aria-label={label} className="wb-segments" role="group">
      {options.map(([option, text]) => (
        <button aria-pressed={option === value} key={option} onClick={() => onChange(option)} type="button">
          {text}
        </button>
      ))}
    </div>
  );
}

function PartsTree({
  hidden,
  onIsolate,
  onSelect,
  onToggle,
  parts,
  selected,
}: {
  hidden: ReadonlySet<string>;
  onIsolate: (id: string) => void;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  parts: Part[];
  selected: string | null;
}) {
  const groups = (Object.keys(PART_KIND_LABELS) as PartKind[])
    .map((kind) => ({ kind, members: parts.filter((part) => part.kind === kind) }))
    .filter(({ members }) => members.length > 0);
  return (
    <div className="wb-tree">
      {groups.map(({ kind, members }) => (
        <div aria-label={PART_KIND_LABELS[kind]} key={kind} role="group">
          <h3>{PART_KIND_LABELS[kind]}</h3>
          <ul>
            {members.map((part) => {
              const isHidden = hidden.has(part.id);
              return (
                <li data-hidden={isHidden} data-selected={part.id === selected} key={part.id}>
                  <button
                    aria-pressed={part.id === selected}
                    className="wb-part"
                    onClick={() => onSelect(part.id)}
                    type="button"
                  >
                    <i aria-hidden="true" style={{ background: part.color }} />
                    <span>{partTitle(part)}</span>
                  </button>
                  {parts.length > 1 ? (
                    <>
                      <button
                        aria-label={`Show only ${part.label}`}
                        className="wb-only"
                        onClick={() => onIsolate(part.id)}
                        type="button"
                      >
                        Only
                      </button>
                      <button
                        aria-label={`${isHidden ? "Show" : "Hide"} ${part.label}`}
                        className="wb-icon"
                        onClick={() => onToggle(part.id)}
                        type="button"
                      >
                        {isHidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                      </button>
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function SectionSlider({
  onChange,
  range: [min, max],
  section,
  unit,
}: {
  onChange: (position: number) => void;
  range: [number, number];
  section: SectionState;
  unit: LengthUnit;
}) {
  return (
    <label className="wb-slider">
      <span>Position</span>
      <input
        aria-valuetext={formatMeasured(section.position, unit)}
        max={max}
        min={min}
        onChange={(event) => onChange(Number(event.target.value))}
        step={0.1}
        type="range"
        value={section.position}
      />
      <output>{formatMeasured(section.position, unit)}</output>
    </label>
  );
}

type Locate = Parameters<WorkbenchEngine["anchor"]>[1];

/** Pins an element to a model point, following the camera every frame. */
function useAnchor(engine: WorkbenchEngine, element: MutableRefObject<HTMLElement | null>, locate: Locate) {
  const latest = useRef(locate);
  latest.current = locate;
  useEffect(() => (element.current ? engine.anchor(element.current, () => latest.current()) : undefined), [engine, element]);
}

function Anchored({
  children,
  className,
  engine,
  locate,
}: {
  children: ReactNode;
  className: string;
  engine: WorkbenchEngine;
  locate: Locate;
}) {
  const element = useRef<HTMLDivElement | null>(null);
  useAnchor(engine, element, locate);
  return (
    <div className="wb-anchor" ref={element}>
      <span className={className}>{children}</span>
    </div>
  );
}

const STEP_KEYS: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };

/** A 3D handle that is also a real slider for keyboards and screen readers. */
function DragHandle({
  anchor,
  className,
  engine,
  label,
  max,
  min,
  onChange,
  onDrag,
  step,
  value,
  valueText,
}: {
  anchor: Locate;
  className: string;
  engine: WorkbenchEngine;
  label: string;
  max: number;
  min: number;
  onChange: (value: number) => void;
  onDrag: (event: Parameters<WorkbenchEngine["dragAlong"]>[0], onEnd: () => void) => boolean;
  step: number;
  value: number;
  valueText: string;
}) {
  const element = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  useAnchor(engine, element, anchor);
  const set = (next: number) => onChange(Math.min(max, Math.max(min, next)));
  return (
    <div className="wb-anchor" ref={element}>
      <button
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemax={Number(max.toFixed(3))}
        aria-valuemin={Number(min.toFixed(3))}
        aria-valuenow={Number(value.toFixed(3))}
        aria-valuetext={valueText}
        className={`wb-handle ${className}`}
        data-dragging={dragging}
        onKeyDown={(event) => {
          if (event.key in STEP_KEYS) set(value + STEP_KEYS[event.key] * step);
          else if (event.key === "Home") set(min);
          else if (event.key === "End") set(max);
          else return;
          event.preventDefault();
        }}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          if (onDrag(event, () => setDragging(false))) setDragging(true);
        }}
        role="slider"
        type="button"
      >
        <svg aria-hidden="true" viewBox="-16 -16 32 32">
          <circle r="4.5" />
          <path d="M7 0H13M9.5-3.8 13.5 0 9.5 3.8M-7 0H-13M-9.5-3.8-13.5 0-9.5 3.8" />
        </svg>
      </button>
      <span aria-hidden="true" className="wb-handle-label">
        {label} <b>{valueText}</b>
      </span>
    </div>
  );
}

function ParameterHandle({
  engine,
  handle,
  model,
  onChange,
  params,
  unit,
}: {
  engine: WorkbenchEngine;
  handle: Handle;
  model: ModelConfig;
  onChange: (value: number) => void;
  params: ModelParams;
  unit: LengthUnit;
}) {
  const value = getParam(params, handle.parameter);
  const { min, max } = getEditLimits(getPrintDefinition(model), model, params, handle.parameter);
  const position = () => {
    const at = handle.position(params);
    at.z += engine.bodyLift();
    return at;
  };
  return (
    <DragHandle
      anchor={() => ({ at: position(), along: handleMotion(handle, params).direction })}
      className="wb-handle-parameter"
      engine={engine}
      label={handle.label}
      max={max}
      min={min}
      onChange={onChange}
      onDrag={(event, onEnd) => {
        const { direction, gain } = handleMotion(handle, params);
        return engine.dragAlong(
          event,
          position(),
          direction,
          (travel) => onChange(Math.min(max, Math.max(min, snapToUnit(value + travel / gain, unit, handle.fine)))),
          onEnd,
        );
      }}
      step={unit === "in" || handle.fine ? dragStep(unit, handle.fine) : 1}
      value={value}
      valueText={formatLength(value, unit)}
    />
  );
}

function SectionHandle({
  engine,
  onChange,
  range: [min, max],
  section,
  unit,
}: {
  engine: WorkbenchEngine;
  onChange: (position: number) => void;
  range: [number, number];
  section: SectionState;
  unit: LengthUnit;
}) {
  return (
    <DragHandle
      anchor={() => engine.sectionAnchor()}
      className="wb-handle-section"
      engine={engine}
      label="Cut plane position"
      max={max}
      min={min}
      onChange={onChange}
      onDrag={(event, onEnd) => {
        const anchor = engine.sectionAnchor();
        if (!anchor) return false;
        return engine.dragAlong(
          event,
          anchor.at,
          anchor.along,
          (travel) => onChange(Math.min(max, Math.max(min, section.position + travel))),
          onEnd,
        );
      }}
      step={unit === "in" ? 25.4 / 16 : 1}
      value={section.position}
      valueText={formatMeasured(section.position, unit)}
    />
  );
}

/** Lets the keyboard do what the mouse does while measuring. */
function Crosshair({
  engine,
  ref_,
  takeFocus,
}: {
  engine: WorkbenchEngine;
  ref_: MutableRefObject<HTMLButtonElement | null>;
  takeFocus: MutableRefObject<boolean>;
}) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const center = () => {
    const rect = ref_.current!.getBoundingClientRect();
    return [rect.left + rect.width / 2, rect.top + rect.height / 2] as const;
  };
  useEffect(() => {
    if (takeFocus.current) ref_.current?.focus({ preventScroll: true });
    takeFocus.current = false;
  }, [ref_, takeFocus]);
  useEffect(() => {
    if (document.activeElement === ref_.current) engine.hoverAt(...center());
  });
  const onKeyDown = (event: ReactKeyboardEvent) => {
    const step = event.shiftKey ? 1 : 8;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (move) {
      const area = ref_.current!.parentElement!.getBoundingClientRect();
      const clamp = (value: number, half: number) => Math.min(half, Math.max(-half, value));
      setOffset((current) => ({
        x: clamp(current.x + move[0], area.width / 2 - 4),
        y: clamp(current.y + move[1], area.height / 2 - 4),
      }));
      event.preventDefault();
    } else if (event.key === "Enter" || event.key === " ") {
      engine.pickAt(...center());
      event.preventDefault();
    }
  };
  return (
    <button
      aria-label="Measuring crosshair. Arrow keys move it, Shift for small steps, Enter picks."
      className="wb-crosshair"
      onFocus={() => engine.hoverAt(...center())}
      onKeyDown={onKeyDown}
      ref={ref_}
      style={{ "--x": `${offset.x}px`, "--y": `${offset.y}px` } as CSSProperties}
      type="button"
    />
  );
}

function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return createPortal(
    <dialog
      aria-labelledby="wb-help-title"
      className="wb-help"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      ref={dialog}
    >
      <header>
        <h2 id="wb-help-title">Keyboard shortcuts</h2>
        <button aria-label="Close keyboard shortcuts" className="wb-icon" onClick={onClose} type="button">
          <X aria-hidden="true" />
        </button>
      </header>
      {SHORTCUTS.map((group) => (
        <section key={group.title}>
          <h3>{group.title}</h3>
          <dl>
            {group.items.map((item) => (
              <div key={item.keys}>
                <dt><kbd>{item.keys}</kbd></dt>
                <dd>{item.label}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p>While measuring, arrow keys move the crosshair and Enter picks. On a focused handle, arrow keys change its value.</p>
    </dialog>,
    document.body,
  );
}
