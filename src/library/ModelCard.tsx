import type { CatalogEntry } from "./catalog";
import { linkTo, modelHref } from "./route";

export function ModelCard({ model, wide = false }: { model: CatalogEntry; wide?: boolean }) {
  const image = model.images?.[0];
  return (
    <a className={`model-card${wide ? " is-wide" : ""}`} {...linkTo(modelHref(model.id))}>
      <div className="render-frame">
        {image ? (
          <img
            alt={image.alt}
            decoding="async"
            loading="lazy"
            sizes={wide ? "(max-width: 760px) 100vw, 700px" : "(max-width: 760px) 100vw, 360px"}
            src={image.url}
            srcSet={`${image.thumbUrl} 640w, ${image.url} 1280w`}
          />
        ) : null}
      </div>
      <h3>{model.name}</h3>
      {model.tagline ? <p>{model.tagline}</p> : null}
    </a>
  );
}
