import type { ModelConfig, NoteSection } from "../models/definition";

export function PrintNotes({
  config,
  notes: { items, link, paragraphs, steps, title },
}: {
  config: ModelConfig;
  notes: NoteSection<ModelConfig>;
}) {
  const download = link?.(config);
  return (
    <section className="panel-section print-notes">
      <h2>{title}</h2>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {steps ? (
        <ol>
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      ) : null}
      {paragraphs.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      {download ? (
        <a download={download.fileName} href={download.url}>
          {download.label}
        </a>
      ) : null}
    </section>
  );
}
