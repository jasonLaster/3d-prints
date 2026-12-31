import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import type * as THREE from "three";
import type { PhotoPart } from "./engine";
import { startPhotoRender, type PhotoJob } from "./photoRender";

const QUALITY = {
  draft: { label: "Draft", samples: 30 },
  standard: { label: "Standard", samples: 100 },
  fine: { label: "Fine", samples: 400 },
} as const;
type Quality = keyof typeof QUALITY;

const SHAPES = { view: "As on screen", wide: "4:3", square: "Square" } as const;
type Shape = keyof typeof SHAPES;

function photoSize(shape: Shape, viewAspect: number, compact: boolean) {
  const long = compact ? 1080 : 1600;
  const aspect = shape === "wide" ? 4 / 3 : shape === "square" ? 1 : viewAspect;
  return aspect >= 1
    ? { width: long, height: Math.round(long / aspect) }
    : { width: Math.round(long * aspect), height: long };
}

export default function RenderDialog({
  camera,
  fileName,
  hasCutPlane,
  onClose,
  parts,
}: {
  camera: THREE.PerspectiveCamera;
  fileName: string;
  hasCutPlane: boolean;
  onClose: () => void;
  parts: PhotoPart[];
}) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const stage = useRef<HTMLDivElement | null>(null);
  const job = useRef<PhotoJob | null>(null);
  const [shape, setShape] = useState<Shape>("view");
  const [quality, setQuality] = useState<Quality>("standard");
  const [done, setDone] = useState(-1);
  const [error, setError] = useState("");
  const target = QUALITY[quality].samples;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    setDone(-1);
    setError("");
    const size = photoSize(shape, camera.aspect, window.matchMedia("(max-width: 840px)").matches);
    try {
      const next = startPhotoRender(
        { parts, camera, ...size, samples: target },
        setDone,
        (reason) => setError(reason instanceof Error ? reason.message : String(reason)),
      );
      job.current = next;
      next.canvas.setAttribute("aria-label", "Rendered photo of the model");
      next.canvas.setAttribute("role", "img");
      stage.current?.replaceChildren(next.canvas);
      return () => {
        next.cancel();
        next.canvas.remove();
      };
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return undefined;
    }
  }, [camera, parts, shape, target]);

  const save = async () => {
    if (!job.current) return;
    const url = URL.createObjectURL(await job.current.save());
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  const finished = done >= target;
  return (
    <dialog
      aria-labelledby="wb-render-title"
      className="wb-render"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      ref={dialog}
    >
      <header>
        <h2 id="wb-render-title">Photo render</h2>
        <button aria-label="Close photo render" className="wb-icon" onClick={onClose} type="button">
          <X aria-hidden="true" />
        </button>
      </header>
      <div className="wb-render-stage" ref={stage} />
      {error ? (
        <p role="alert">This device could not render the photo. {error}</p>
      ) : (
        <div className="wb-render-progress">
          <progress aria-label="Render progress" max={target} value={Math.max(0, done)} />
          <span data-testid="render-progress">
            {done < 1 ? "Setting up the studio…" : finished ? "Finished" : `Pass ${done} of ${target}`}
          </span>
        </div>
      )}
      {hasCutPlane ? <p>The cutting plane is not applied; photos show whole parts.</p> : null}
      <footer>
        <label>
          Shape
          <select onChange={(event) => setShape(event.target.value as Shape)} value={shape}>
            {Object.entries(SHAPES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          Quality
          <select onChange={(event) => setQuality(event.target.value as Quality)} value={quality}>
            {Object.entries(QUALITY).map(([value, { label }]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <button className="wb-primary" disabled={done < 1 || !!error} onClick={save} type="button">
          <Download aria-hidden="true" />
          Save PNG
        </button>
      </footer>
    </dialog>
  );
}
