import { useEffect, useState } from "react";
import { ScanLine, X } from "lucide-react";
import { renderStl, type Review } from "../scultaClient";

type Props = {
  files: () => { fileName: string; blob: Blob }[];
  params: object;
  onOpenChange: (open: boolean) => void;
};

type Part = Review & { name: string; urls: string[] };

export function PrintReview({ files, params, onOpenChange }: Props) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    onOpenChange(open);
    return () => onOpenChange(false);
  }, [open, onOpenChange]);
  const [section, setSection] = useState(false);
  const [index, setIndex] = useState(0);
  const [parts, setParts] = useState<Part[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let stale = false;
    const urls: string[] = [];
    setParts([]);
    setError("");
    const timer = window.setTimeout(async () => {
      try {
        const next: Part[] = [];
        for (const { blob, fileName } of files()) {
          const result = await renderStl(blob);
          if (stale) return;
          const views = result.images.map(image => URL.createObjectURL(image));
          urls.push(...views);
          next.push({ ...result, name: fileName, urls: views });
        }
        if (!next.length) throw Error("No printable mesh");
        setParts(next);
      } catch (reason) {
        if (!stale) setError(String(reason));
      }
    }, 280);
    return () => {
      stale = true;
      clearTimeout(timer);
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [files, params]);

  const part = parts[index] ?? parts[0];
  const flagged = parts.filter(item => item.finding).length;
  return (
    <>
      <button type="button" className="review-trigger" aria-expanded={open}
        hidden={open} onClick={() => setOpen(true)} data-warning={!!flagged || !!error}>
        <ScanLine aria-hidden="true" size={16} />
        {error ? "Review unavailable" : !part ? "Checking STL…" :
          flagged ? `Review STL · ${flagged} flagged` : "Review STL"}
      </button>
      {open && <section className="print-review" aria-label="Sculta print review"
        onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}>
        <header>
          <strong>Sculta · Current export</strong>
          <button type="button" autoFocus aria-label="Close print review" onClick={() => setOpen(false)}>
            <X aria-hidden="true" size={18} />
          </button>
        </header>
        {error ? <p role="alert">{error}</p> : !part ? <p>Checking STL…</p> : <>
          {parts.length > 1 && <select aria-label="Print part" value={parts.indexOf(part)}
            onChange={event => setIndex(Number(event.target.value))}>
            {parts.map((item, i) => <option key={item.name} value={i}>
              {item.finding ? "⚠ " : ""}{item.name}
            </option>)}
          </select>}
          <div className="review-modes">
            <button type="button" aria-pressed={!section} onClick={() => setSection(false)}>Shaded</button>
            <button type="button" aria-pressed={section} onClick={() => setSection(true)}>Cross-section</button>
          </div>
          <img src={part.urls[Number(section)]} alt={`${section ? "Section" : "Shaded"} views of ${part.name}`} />
          <div>
            <strong>{part.mesh.size.map(n => n.toFixed(2)).join(" × ")} mm</strong>
            <p>{part.mesh.tris.toLocaleString()} triangles · {part.mesh.components} {part.mesh.components === 1 ? "shell" : "shells"}</p>
            {part.finding ? <p role="alert">
              {part.finding.replace(/^line 1: invariant violation on 'part': /, "").replace(/ \(auto-rolled back\)$/, "")}
            </p> : <p>Strict mesh check passed</p>}
          </div>
        </>}
      </section>}
    </>
  );
}
