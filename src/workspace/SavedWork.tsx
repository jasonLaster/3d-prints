import { Sparkles } from "lucide-react";
import { LibraryUnavailableMessage } from "../LibraryPanel";
import type { SavedBrochure } from "../brochure";

function formatBrochureDate(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(timestamp);
}

export function WorkspaceSavedBrochures({
  brochures,
  convexEnabled,
  onGenerateBrochure,
  onOpenBrochure,
  selectedModelId,
  selectedModelName,
}: {
  brochures?: SavedBrochure[];
  convexEnabled: boolean;
  onGenerateBrochure?: () => void;
  onOpenBrochure: (brochure: SavedBrochure) => void;
  selectedModelId: string;
  selectedModelName: string;
}) {
  const visibleBrochures = (brochures ?? []).filter(
    (brochure) => brochure.modelKey === selectedModelId,
  );
  return (
    <div className="workspace-sidebar-section workspace-brochures-section">
      <div className="workspace-sidebar-section-heading">
        <span>Brochures</span>
        <strong title={selectedModelName}>{selectedModelName}</strong>
      </div>
      {onGenerateBrochure ? (
        <button
          className="workspace-brochure-generate"
          onClick={onGenerateBrochure}
          type="button"
        >
          <Sparkles aria-hidden="true" />
          Generate brochure
        </button>
      ) : null}
      <div className="workspace-brochure-content">
        {!convexEnabled ? (
          <LibraryUnavailableMessage>
            Connect Convex to save and browse generated brochures.
          </LibraryUnavailableMessage>
        ) : brochures === undefined ? (
          <p className="library-empty">Loading brochures...</p>
        ) : visibleBrochures.length === 0 ? (
          <p className="library-empty">
            No brochures yet. Generate the first one above.
          </p>
        ) : (
          <div className="workspace-brochure-grid">
            {visibleBrochures.map((brochure) => (
              <button
                aria-label={`Open brochure from ${formatBrochureDate(brochure.createdAt)}`}
                className="workspace-brochure-card"
                key={brochure.generationId}
                onClick={() => onOpenBrochure(brochure)}
                type="button"
              >
                <img
                  alt=""
                  decoding="async"
                  loading="lazy"
                  src={brochure.imageUrl}
                />
                <span>
                  <strong>{formatBrochureDate(brochure.createdAt)}</strong>
                  <small>
                    {(brochure.dimensions.length / 25.4).toFixed(0)} ×{" "}
                    {(brochure.dimensions.width / 25.4).toFixed(1)} in ·{" "}
                    {brochure.assets.length} {brochure.assets.length === 1 ? "view" : "views"}
                  </small>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
