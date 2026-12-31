import { getParam, type ModelDefinition, type ModelParams } from "./models";

export type BrochureDimensions = {
  height: number;
  length: number;
  topThickness: number;
  width: number;
};

export const BROCHURE_ASSET_KINDS = [
  "room-hero",
  "room-alternate",
  "table-three-quarter",
  "table-profile",
] as const;

export type BrochureAssetKind = (typeof BROCHURE_ASSET_KINDS)[number];

export type BrochureAsset = {
  kind: BrochureAssetKind;
  imageUrl: string;
  mediaType: string;
};

export type StoredBrochureAsset = {
  kind: BrochureAssetKind;
  storageId: string;
  mediaType: string;
};

export type SavedBrochure = {
  assets: BrochureAsset[];
  generationId: string;
  imageUrl: string;
  modelKey: string;
  modelName: string;
  dimensions: BrochureDimensions;
  createdAt: number;
  updatedAt: number;
};

export type BrochureRecordInput = {
  clientId: string;
  dimensions: BrochureDimensions;
  generationId: string;
  imageModel: string;
  modelKey: string;
  modelName: string;
  params: ModelParams;
  promptVersion: string;
  referenceCount: number;
  outputCount: number;
};

export type BrochurePersistence = {
  create: (input: BrochureRecordInput) => Promise<void>;
  createUploadUrls: (
    kinds: BrochureAssetKind[],
  ) => Promise<Array<{ kind: BrochureAssetKind; url: string }>>;
  complete: (input: {
    assets: StoredBrochureAsset[];
    clientId: string;
    generationId: string;
    warnings: string[];
  }) => Promise<{ assets: BrochureAsset[]; imageUrl: string }>;
  fail: (input: {
    clientId: string;
    errorMessage: string;
    generationId: string;
  }) => Promise<void>;
};

export type PendingBrochureSave = {
  assets: StoredBrochureAsset[];
  record: BrochureRecordInput;
  warnings: string[];
};

export const BROCHURE_CLIENT_ID_KEY = "3d-prints:brochure-client-id";

export function getBrochureClientId() {
  const storedId = window.localStorage.getItem(BROCHURE_CLIENT_ID_KEY);
  if (storedId && /^[a-zA-Z0-9-]{8,64}$/.test(storedId)) {
    return storedId;
  }
  const nextId = globalThis.crypto?.randomUUID?.() ??
    `brochure-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(BROCHURE_CLIENT_ID_KEY, nextId);
  return nextId;
}

export async function requestDiningTableBrochure({
  clientId,
  generationId,
  images,
  model,
  params,
  signal,
  uploads,
}: {
  clientId: string;
  generationId: string;
  images: string[];
  model: ModelDefinition;
  params: ModelParams;
  signal: AbortSignal;
  uploads?: Array<{ kind: BrochureAssetKind; url: string }>;
}) {
  const response = await fetch("/api/brochure", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify({
      assetSet: true,
      clientId,
      generationId,
      dimensions: {
        height: getParam(params, "overallHeight"),
        length: getParam(params, "tableLength"),
        topThickness: getParam(params, "topThickness"),
        width: getParam(params, "tableWidth"),
      },
      images,
      modelId: model.id,
      modelName: model.name,
      uploads,
    }),
  });
  const payload = (await response.json().catch(() => null)) as
    | {
        assets?: Array<{
          imageDataUrl?: string;
          kind?: string;
          mediaType?: string;
          storageId?: string;
        }>;
        error?: string;
        generationId?: string;
        imageDataUrl?: string;
        model?: string;
        warnings?: string[];
      }
    | null;
  if (!response.ok) {
    throw new Error(
      payload?.error ?? `Brochure generation failed (${response.status}).`,
    );
  }
  const responseAssets = payload?.assets;
  const hasCompleteAssetSet =
    Array.isArray(responseAssets) &&
    responseAssets.length === BROCHURE_ASSET_KINDS.length &&
    BROCHURE_ASSET_KINDS.every((kind, index) => {
      const asset = responseAssets[index];
      if (
        asset?.kind !== kind ||
        typeof asset.mediaType !== "string" ||
        !asset.mediaType.startsWith("image/")
      ) {
        return false;
      }
      return uploads
        ? typeof asset.storageId === "string" && asset.storageId.length >= 8
        : typeof asset.imageDataUrl === "string" &&
            asset.imageDataUrl.startsWith("data:image/");
    });
  const legacyAsset = !uploads && payload?.imageDataUrl?.startsWith("data:image/")
    ? [
        {
          kind: "room-hero" as const,
          imageDataUrl: payload.imageDataUrl,
          mediaType: payload.imageDataUrl.slice(
            5,
            payload.imageDataUrl.indexOf(";"),
          ),
        },
      ]
    : null;
  if (
    payload?.generationId !== generationId ||
    (!hasCompleteAssetSet && !legacyAsset) ||
    typeof payload.model !== "string" ||
    !Array.isArray(payload.warnings)
  ) {
    throw new Error("The brochure service returned an invalid image.");
  }
  return {
    assets: hasCompleteAssetSet ? responseAssets! : legacyAsset!,
    model: payload.model,
    warnings: payload.warnings,
  };
}
