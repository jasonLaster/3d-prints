import { ChevronRight, Clock3, GitFork, Sparkles } from "lucide-react";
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

export function WorkspaceSavedVersions({
  activeVersionId,
  convexEnabled,
  selectedModelId,
  selectedModelName,
  onOpenVersion,
}: {
  activeVersionId: Id<"versions"> | null;
  convexEnabled: boolean;
  selectedModelId: string;
  selectedModelName: string;
  onOpenVersion: (version: SavedLibraryVersion) => void;
}) {
  if (!convexEnabled) {
    return (
      <div className="workspace-sidebar-section">
        <div className="workspace-sidebar-section-heading">
          <span>Saved versions</span>
          <strong title={selectedModelName}>{selectedModelName}</strong>
        </div>
        <div className="workspace-version-content">
          <LibraryUnavailableMessage>
            Connect Convex to browse saved versions for this model.
          </LibraryUnavailableMessage>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceVersionsErrorBoundary
      fallback={
        <div className="workspace-sidebar-section">
          <div className="workspace-sidebar-section-heading">
            <span>Saved versions</span>
            <strong title={selectedModelName}>{selectedModelName}</strong>
          </div>
          <div className="workspace-version-content">
            <LibraryUnavailableMessage>
              Saved versions could not load. The model is still editable and exportable.
            </LibraryUnavailableMessage>
          </div>
        </div>
      }
    >
      <ConnectedWorkspaceSavedVersions
        activeVersionId={activeVersionId}
        selectedModelId={selectedModelId}
        selectedModelName={selectedModelName}
        onOpenVersion={onOpenVersion}
      />
    </WorkspaceVersionsErrorBoundary>
  );
}

export function ConnectedWorkspaceSavedVersions({
  activeVersionId,
  selectedModelId,
  selectedModelName,
  onOpenVersion,
}: {
  activeVersionId: Id<"versions"> | null;
  selectedModelId: string;
  selectedModelName: string;
  onOpenVersion: (version: SavedLibraryVersion) => void;
}) {
  const connectionState = useConvexConnectionState();
  const library = useQuery(api.library.listLibrary);
  const versions = useMemo(
    () =>
      ((library?.versions ?? []) as SavedLibraryVersion[]).filter(
        (version) =>
          version.modelKey === selectedModelId && isVisibleSavedVersion(version),
      ),
    [library, selectedModelId],
  );
  const hasConnectionIssue =
    !connectionState.isWebSocketConnected &&
    (connectionState.hasEverConnected || connectionState.connectionRetries > 0);

  return (
    <div className="workspace-sidebar-section">
      <div className="workspace-sidebar-section-heading">
        <span>Saved versions</span>
        <strong title={selectedModelName}>{selectedModelName}</strong>
      </div>
      <div className="workspace-version-content">
        {hasConnectionIssue ? (
          <LibraryUnavailableMessage>
            Saved versions are reconnecting. You can keep editing the model.
          </LibraryUnavailableMessage>
        ) : null}
        {library === undefined ? (
          <p className="library-empty">Loading saved versions...</p>
        ) : versions.length === 0 ? (
          <p className="library-empty">No saved versions for this model yet.</p>
        ) : (
          <div className="workspace-version-list">
            {versions.map((version) => {
              const isActive = activeVersionId === version._id;
              return (
                <button
                  aria-current={isActive ? "page" : undefined}
                  aria-label={`Open ${version.title}`}
                  className={`workspace-version-row${isActive ? " active" : ""}`}
                  key={version._id}
                  onClick={() => onOpenVersion(version)}
                  type="button"
                >
                  <span className="workspace-version-icon" aria-hidden="true">
                    {version.source === "fork" ? <GitFork /> : <Clock3 />}
                  </span>
                  <span className="workspace-version-copy">
                    <strong>{version.title}</strong>
                    <span>
                      {version.source === "fork" ? "Fork" : "Saved"} ·{" "}
                      {formatWorkspaceVersionDate(version.updatedAt)}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
