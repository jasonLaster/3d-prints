import { Download, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import type { ThemeMode } from "../appTypes";
import { formatTime, type SliceReport } from "../components/SliceEstimate";
import { type CatalogEntry, formatCount, groupByPurpose } from "./catalog";
import { Gallery } from "./Gallery";
import { LibraryShell, type LibraryShellProps } from "./LibraryShell";
import { ModelCard } from "./ModelCard";
import { editorHref, libraryHref, linkTo } from "./route";
import { type ModelDetails, useModelDetails, zipFiles } from "./useModelFiles";

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

function DownloadMenu({ details, model }: { details: ModelDetails; model: CatalogEntry }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const { files, slice } = details;
  const project = slice?.projectFile;

  const downloadAll = async () => {
    setStatus("Packing STL files…");
    try {
      const url = URL.createObjectURL(await zipFiles(files));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${model.id}-stl.zip`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setStatus("");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div>
      <button
        aria-controls="download-menu"
        aria-expanded={open}
        className="page-button is-primary"
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        <Download aria-hidden="true" />
        Download
      </button>
      <div className="download-menu" hidden={!open} id="download-menu">
        {project ? (
          <a download={project} href={`/models/${model.id}/${project}`}>
            <span>
              Ready-to-slice 3MF
              <small>{`${plural(slice.plates.length, "plate")} for Bambu Studio`}</small>
            </span>
            <b>.3MF</b>
          </a>
        ) : null}
        {files.length === 1 ? (
          <a download={files[0].fileName} href={files[0].url}>
            <span>
              STL file
              <small>{files[0].fileName}</small>
            </span>
            <b>.STL</b>
          </a>
        ) : (
          <button onClick={() => void downloadAll()} type="button">
            <span>
              All STL files
              <small>One zip with every part at its default size</small>
            </span>
            <b>{`${files.length} STLs`}</b>
          </button>
        )}
      </div>
      {status ? <p className="download-status" role="status">{status}</p> : null}
    </div>
  );
}

function PrintDetails({ slice }: { slice: SliceReport | null }) {
  const printable = slice && slice.seconds > 0;
  const { settings } = slice ?? {};
  return (
    <section aria-labelledby="print-details" className="print-details">
      <h2 id="print-details">Print details</h2>
      {printable && settings ? (
        <>
          <dl className="print-stats">
            <div><dt>Print time</dt><dd>{formatTime(slice.seconds)}</dd></div>
            <div><dt>Filament weight</dt><dd>{`${slice.grams < 10 ? slice.grams.toFixed(1) : Math.round(slice.grams)} g`}</dd></div>
            <div><dt>Material</dt><dd>{settings.filament.replace(/^Bambu /, "")}</dd></div>
            <div><dt>Layer height</dt><dd>{`${settings.layerHeight.toFixed(2)} mm`}</dd></div>
          </dl>
          <dl className="print-meta">
            <div><dt>Supports</dt><dd>{settings.supports ? "Yes" : "None"}</dd></div>
            <div><dt>Walls and infill</dt><dd>{`${settings.walls}, ${settings.infillPercent}%`}</dd></div>
            <div><dt>Plates</dt><dd>{slice.plates.length}</dd></div>
            <div><dt>Sliced for</dt><dd>{settings.printer.replace(/ (\S+) nozzle$/, ", $1 mm")}</dd></div>
          </dl>
        </>
      ) : (
        <p>
          {slice?.warnings.find(({ level }) => level === "problem")?.message ??
            "No slicing estimate for this model yet."}
        </p>
      )}
    </section>
  );
}

export function ModelPage({
  id,
  theme,
  ...props
}: LibraryShellProps & { id: string; theme: ThemeMode }) {
  const { models } = props;
  const model = models.find((entry) => entry.id === id);
  const { details, error } = useModelDetails(model);

  useEffect(() => {
    document.querySelector(".library-page")?.scrollTo(0, 0);
  }, [id]);

  if (!model) {
    return (
      <LibraryShell {...props} title="Model not found · 3D Prints">
        <h1 className="page-title">Model not found</h1>
        <p className="page-desc">{`There is no model called "${id}" in the library.`}</p>
        <p className="page-back"><a {...linkTo(libraryHref())}>See all models</a></p>
      </LibraryShell>
    );
  }

  const group = groupByPurpose(models).find((candidate) => candidate.models.includes(model))!;
  const related = group.models.filter((entry) => entry !== model);
  const notes = details?.slice?.settings.notes ?? [];

  return (
    <LibraryShell {...props} activeId={id} title={`${model.name} · 3D Prints`}>
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <a {...linkTo(libraryHref())}>3D Prints</a>
        <span aria-hidden="true">/</span>
        <a {...linkTo(libraryHref(group.key))}>{group.name}</a>
      </nav>
      <h1 className="page-title">{model.name}</h1>
      {model.tagline ? <p className="page-desc">{model.tagline}</p> : null}

      <div className="model-hero">
        <Gallery key={id} model={model} theme={theme} />
        <aside aria-label="Download and print details" className="model-actions">
          <div className="model-buttons">
            {details ? <DownloadMenu details={details} key={id} model={model} /> : (
              <button className="page-button is-primary" disabled type="button">
                <Download aria-hidden="true" />
                Download
              </button>
            )}
            <a className="page-button is-accent" {...linkTo(editorHref(id))}>
              <SlidersHorizontal aria-hidden="true" />
              Customize dimensions
            </a>
          </div>
          {details ? <PrintDetails slice={details.slice} /> : null}
          {error ? <p role="alert">{error}</p> : null}
        </aside>
      </div>

      <div className="model-sections">
        {details ? (
          <>
            <section aria-labelledby="description">
              <div className="group-header"><h2 id="description">Description</h2></div>
              <p className="prose">{details.description}</p>
            </section>
            <section aria-labelledby="files">
              <div className="group-header">
                <h2 id="files">Printed parts</h2>
                <span>{formatCount(details.files.length)}</span>
              </div>
              <ul className="part-list">
                {details.files.map((file) => (
                  <li key={file.url}>
                    <div>
                      {file.label}
                      <small>{file.fileName}</small>
                    </div>
                    <span>{`Print ${file.quantity}`}</span>
                    <a aria-label={`Download ${file.label} STL`} download={file.fileName} href={file.url}>
                      <Download aria-hidden="true" />
                      STL
                    </a>
                  </li>
                ))}
              </ul>
            </section>
            {notes.length ? (
              <section aria-labelledby="notes">
                <div className="group-header"><h2 id="notes">Print notes</h2></div>
                <ul className="note-grid">
                  {notes.map((note) => <li key={note}>{note}</li>)}
                </ul>
              </section>
            ) : null}
          </>
        ) : null}
        {related.length ? (
          <section aria-labelledby="related">
            <div className="group-header">
              <h2 id="related">{`More in ${group.name}`}</h2>
              <span>{formatCount(related.length)}</span>
            </div>
            <div className="group-grid is-related">
              {related.map((entry) => <ModelCard key={entry.id} model={entry} />)}
            </div>
          </section>
        ) : null}
      </div>
    </LibraryShell>
  );
}
