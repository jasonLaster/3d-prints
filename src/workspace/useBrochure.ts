import { type RefObject, useEffect, useRef, useState } from "react";
import {
  type BrochureAsset,
  type BrochureAssetKind,
  type BrochurePersistence,
  type BrochureRecordInput,
  type PendingBrochureSave,
  type SavedBrochure,
  type StoredBrochureAsset,
  BROCHURE_ASSET_KINDS,
  requestDiningTableBrochure,
} from "../brochure";
import type { BrochureGenerationState } from "../components/HoverBrochurePanel";
import type { AssemblyMode, ModelConfig } from "../models/definition";
import { getParam } from "../models/shared";
import type { ModelParams } from "../models/types";
import type { ModelViewerHandle } from "../viewer/ModelViewer";

/** Generated product photos of the furniture models, and saving them. */
export function useBrochure({
  assemblyMode,
  brochureClientId,
  brochurePersistence,
  canGenerate,
  model,
  onAssemblyModeChange: setAssemblyMode,
  onOpenModel,
  params,
  savedBrochures,
  viewerRef,
}: {
  assemblyMode: AssemblyMode;
  brochureClientId: string;
  brochurePersistence?: BrochurePersistence;
  canGenerate: boolean;
  model: ModelConfig | null;
  onAssemblyModeChange: (mode: AssemblyMode) => void;
  onOpenModel: (id: string) => void;
  params: ModelParams | null;
  savedBrochures?: SavedBrochure[];
  viewerRef: RefObject<ModelViewerHandle>;
}) {
  const brochureAbortRef = useRef<AbortController | null>(null);
  const brochureRequestRef = useRef(0);
  const brochurePendingSaveRef = useRef<PendingBrochureSave | null>(null);
  const [brochureState, setBrochureState] = useState<BrochureGenerationState>({
    status: "idle",
  });

  useEffect(() => {
    const generationId = new URLSearchParams(window.location.search).get(
      "brochure",
    );
    if (!generationId || !model || !savedBrochures) return;
    const brochure = savedBrochures.find(
      (candidate) => candidate.generationId === generationId,
    );
    if (!brochure) return;
    if (model.id !== brochure.modelKey) {
      onOpenModel(brochure.modelKey);
      return;
    }
    setAssemblyMode("brochure");
    setBrochureState({
      status: "success",
      assets: brochure.assets,
      dimensions: brochure.dimensions,
      generationId: brochure.generationId,
      saved: true,
    });
  }, [model, savedBrochures]);

  const startBrochureGeneration = () => {
    if (!model || !params || !canGenerate) return;
    const viewer = viewerRef.current;
    if (!viewer) {
      setBrochureState({
        status: "error",
        message: "The 3D viewer is not ready yet. Try again in a moment.",
      });
      return;
    }

    setAssemblyMode("brochure");
    const brochureUrl = new URL(window.location.href);
    brochureUrl.searchParams.delete("brochure");
    window.history.replaceState(null, "", brochureUrl);
    const requestId = brochureRequestRef.current + 1;
    brochureRequestRef.current = requestId;
    brochureAbortRef.current?.abort();
    const controller = new AbortController();
    brochureAbortRef.current = controller;
    brochurePendingSaveRef.current = null;
    setBrochureState({ status: "generating" });

    void (async () => {
      const generationId = globalThis.crypto.randomUUID();
      const dimensions = {
        height: getParam(params, "overallHeight"),
        length: getParam(params, "tableLength"),
        topThickness: getParam(params, "topThickness"),
        width: getParam(params, "tableWidth"),
      };
      const record: BrochureRecordInput = {
        clientId: brochureClientId,
        dimensions,
        generationId,
        imageModel: "openai/gpt-image-2",
        modelKey: model.id,
        modelName: model.name,
        params,
        promptVersion: "v4",
        referenceCount: 4,
        outputCount: BROCHURE_ASSET_KINDS.length,
      };
      try {
        await brochurePersistence?.create(record);
        const uploads = await brochurePersistence?.createUploadUrls([
          ...BROCHURE_ASSET_KINDS,
        ]);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        const images = await viewer.captureBrochureViews();
        const result = await requestDiningTableBrochure({
          clientId: brochureClientId,
          generationId,
          images,
          model,
          params,
          signal: controller.signal,
          uploads,
        });
        if (brochureRequestRef.current !== requestId) return;

        if (!brochurePersistence) {
          const assets: BrochureAsset[] = result.assets.map((asset) => ({
            kind: asset.kind as BrochureAssetKind,
            imageUrl: asset.imageDataUrl!,
            mediaType: asset.mediaType!,
          }));
          setBrochureState({
            status: "success",
            assets,
            dimensions,
            generationId,
            saved: false,
            saveError: "brochure storage is unavailable",
          });
          return;
        }
        const storedAssets: StoredBrochureAsset[] = result.assets.map(
          (asset) => ({
            kind: asset.kind as BrochureAssetKind,
            storageId: "storageId" in asset ? asset.storageId! : "",
            mediaType: asset.mediaType!,
          }),
        );
        const pendingSave: PendingBrochureSave = {
          assets: storedAssets,
          record: { ...record, imageModel: result.model },
          warnings: result.warnings,
        };
        brochurePendingSaveRef.current = pendingSave;
        setBrochureState({ status: "saving" });
        const saved = await brochurePersistence.complete({
          assets: storedAssets,
          clientId: brochureClientId,
          generationId,
          warnings: result.warnings,
        });
        if (brochureRequestRef.current !== requestId) return;
        const url = new URL(window.location.href);
        url.searchParams.set("brochure", generationId);
        window.history.replaceState(null, "", url);
        brochurePendingSaveRef.current = null;
        setBrochureState({
          status: "success",
          assets: saved.assets,
          dimensions,
          generationId,
          saved: true,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (brochureRequestRef.current === requestId) {
          const message =
            error instanceof Error
              ? error.message
              : "Brochure generation failed. Please try again.";
          const pendingSave = brochurePendingSaveRef.current;
          if (pendingSave?.record.generationId === generationId) {
            setBrochureState({
              status: "error",
              message: `The images were created but could not be added to Brochures: ${message}`,
              retrySave: true,
            });
          } else {
            setBrochureState({ status: "error", message });
            void brochurePersistence?.fail({
              clientId: brochureClientId,
              errorMessage: message,
              generationId,
            });
          }
        }
      }
    })();
  };

  const retryBrochureSave = () => {
    const pendingSave = brochurePendingSaveRef.current;
    if (!pendingSave || !brochurePersistence) return;
    const requestId = brochureRequestRef.current;
    setBrochureState({ status: "saving" });
    void (async () => {
      try {
        await brochurePersistence.create(pendingSave.record);
        const saved = await brochurePersistence.complete({
          assets: pendingSave.assets,
          clientId: brochureClientId,
          generationId: pendingSave.record.generationId,
          warnings: pendingSave.warnings,
        });
        if (brochureRequestRef.current !== requestId) return;
        const url = new URL(window.location.href);
        url.searchParams.set("brochure", pendingSave.record.generationId);
        window.history.replaceState(null, "", url);
        brochurePendingSaveRef.current = null;
        setBrochureState({
          status: "success",
          assets: saved.assets,
          dimensions: pendingSave.record.dimensions,
          generationId: pendingSave.record.generationId,
          saved: true,
        });
      } catch (error) {
        if (brochureRequestRef.current !== requestId) return;
        setBrochureState({
          status: "error",
          message:
            error instanceof Error ? error.message : "Unable to save brochure.",
          retrySave: true,
        });
      }
    })();
  };

  useEffect(() => {
    if (assemblyMode !== "brochure") {
      brochureAbortRef.current?.abort();
      brochureRequestRef.current += 1;
    }
  }, [assemblyMode]);

  useEffect(
    () => () => {
      brochureAbortRef.current?.abort();
    },
    [],
  );

  const openSavedBrochure = (brochure: SavedBrochure) => {
    const url = new URL(window.location.href);
    url.searchParams.set("model", brochure.modelKey);
    url.searchParams.set("brochure", brochure.generationId);
    window.history.replaceState(null, "", url);
    brochurePendingSaveRef.current = null;
    setAssemblyMode("brochure");
    setBrochureState({
      status: "success",
      assets: brochure.assets,
      dimensions: brochure.dimensions,
      generationId: brochure.generationId,
      saved: true,
    });
  };

  /** Drop the current brochure, for example when another model opens. */
  const resetBrochure = () => {
    brochureAbortRef.current?.abort();
    setBrochureState({ status: "idle" });
  };

  return {
    brochureState,
    openSavedBrochure,
    resetBrochure,
    retryBrochureSave,
    startBrochureGeneration,
  };
}
