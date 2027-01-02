import { Sparkles } from "lucide-react";
import { useConvexConnectionState, useQuery } from "convex/react";
import { Component, type ReactNode, useMemo } from "react";
import { api } from "../../convex/_generated/api";
import { LibraryUnavailableMessage, type SavedLibraryVersion } from "../LibraryPanel";
import type { Id } from "../../convex/_generated/dataModel";
import type { SavedBrochure } from "../brochure";

export const PLAYWRIGHT_TEST_VERSION_TITLE_PREFIX = "Playwright ";

export function formatWorkspaceVersionDate(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(timestamp);
}

export function isVisibleSavedVersion(version: SavedLibraryVersion) {
  return !version.title.startsWith(PLAYWRIGHT_TEST_VERSION_TITLE_PREFIX);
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
                aria-label={`Open brochure from ${formatWorkspaceVersionDate(brochure.createdAt)}`}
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
                  <strong>{formatWorkspaceVersionDate(brochure.createdAt)}</strong>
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

export class WorkspaceVersionsErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error("Unable to render workspace saved versions.", error);
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

type SavedVersionsProps = {
  activeVersionId: Id<"versions"> | null;
  /** Show only the newest. */
  limit?: number;
  /** Leave out for the versions of every model. */
  modelId?: string;
  onOpenVersion: (version: SavedLibraryVersion) => void;
};

export function SavedVersions({
  convexEnabled,
  ...props
}: SavedVersionsProps & { convexEnabled: boolean }) {
  if (!convexEnabled) {
    return <p className="saved-note">Saved versions are unavailable offline.</p>;
  }
  return (
    <WorkspaceVersionsErrorBoundary
      fallback={<p className="saved-note">Saved versions could not load.</p>}
    >
      <ConnectedSavedVersions {...props} />
    </WorkspaceVersionsErrorBoundary>
  );
}

function ConnectedSavedVersions({
  activeVersionId,
  limit,
  modelId,
  onOpenVersion,
}: SavedVersionsProps) {
  const connectionState = useConvexConnectionState();
  const library = useQuery(api.library.listLibrary);
  const versions = useMemo(
    () =>
      ((library?.versions ?? []) as SavedLibraryVersion[])
        .filter(
          (version) => (!modelId || version.modelKey === modelId) && isVisibleSavedVersion(version),
        )
        .slice(0, limit),
    [library, limit, modelId],
  );
  const hasConnectionIssue =
    !connectionState.isWebSocketConnected &&
    (connectionState.hasEverConnected || connectionState.connectionRetries > 0);

  return (
    <>
      {hasConnectionIssue ? <p className="saved-note">Saved versions are reconnecting.</p> : null}
      {library === undefined ? (
        hasConnectionIssue ? null : <p className="saved-note">Loading saved versions...</p>
      ) : versions.length === 0 ? (
        <p className="saved-note">No saved versions yet</p>
      ) : (
        <div className="saved-list">
          {versions.map((version) => (
            <button
              aria-current={activeVersionId === version._id ? "page" : undefined}
              aria-label={`Open ${version.title}`}
              key={version._id}
              onClick={() => onOpenVersion(version)}
              title={`${version.modelName} · ${version.source === "fork" ? "Fork" : "Saved"}`}
              type="button"
            >
              <strong>{version.title}</strong>
              <span>{formatWorkspaceVersionDate(version.updatedAt)}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
