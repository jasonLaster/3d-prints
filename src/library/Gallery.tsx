import { Box } from "lucide-react";
import { type CSSProperties, lazy, Suspense, useState } from "react";
import type { ThemeMode } from "../appTypes";
import type { CatalogEntry } from "./catalog";

// Three.js and the model code load when someone opens the 3D view.
const MiniModelViewer = lazy(() =>
  import("../components/MiniModelViewer").then((module) => ({ default: module.MiniModelViewer })));

const KIND_LABELS = { photo: "AI-generated scene", render: "Blender render" };

export function Gallery({ model, theme }: { model: CatalogEntry; theme: ThemeMode }) {
  const images = model.images ?? [];
  const [selected, setSelected] = useState<number | "3d">(images.length ? 0 : "3d");
  const image = selected === "3d" ? null : images[selected];
  return (
    <div className="gallery">
      <div className="gallery-stage">
        {image ? (
          <>
            <img alt={image.alt} key={image.url} src={image.url} />
            <span className="gallery-caption">{`${image.caption} — ${KIND_LABELS[image.kind]}`}</span>
          </>
        ) : (
          <Suspense fallback={<span className="gallery-caption">Loading 3D view</span>}>
            <MiniModelViewer
              configUrl={model.configUrl}
              modelKey={model.id}
              modelName={model.name}
              theme={theme}
            />
            <span className="gallery-caption">Drag to orbit, scroll to zoom</span>
          </Suspense>
        )}
      </div>
      <div
        aria-label={`Views of ${model.name}`}
        className="gallery-thumbs"
        role="group"
        style={{ "--thumbs": images.length + 1 } as CSSProperties}
      >
        {images.map(({ caption, thumbUrl, url }, index) => (
          <button
            aria-label={`Show ${caption}`}
            aria-pressed={selected === index}
            key={url}
            onClick={() => setSelected(index)}
            type="button"
          >
            <img alt="" decoding="async" src={thumbUrl} />
          </button>
        ))}
        <button aria-pressed={selected === "3d"} onClick={() => setSelected("3d")} type="button">
          <Box aria-hidden="true" />
          3D View
        </button>
      </div>
    </div>
  );
}
