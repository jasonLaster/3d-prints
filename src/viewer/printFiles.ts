import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import type {
  ExportContext,
  ExportFile,
  ModelConfig,
  PrintDefinition,
} from "../models/definition";
import type { ModelParams } from "../models/types";
import { solidStl } from "../solidExport.mjs";
import { createCleanExportGeometry, downloadBlob } from "./exportStl";

export type PrintFile = { fileName: string; blob: Blob };

function buildFile(
  { fileName, meshes, solid }: ExportFile,
  body: THREE.BufferGeometry,
): PrintFile {
  const group = new THREE.Group();
  const clean = meshes.map(({ geometry, place }) => {
    const mesh = new THREE.Mesh(createCleanExportGeometry(geometry));
    place?.(mesh);
    group.add(mesh);
    if (geometry !== body) geometry.dispose();
    return mesh.geometry;
  });
  group.updateMatrixWorld(true);
  const stl = solid ? solidStl(group) : new STLExporter().parse(group, { binary: true });
  clean.forEach((geometry) => geometry.dispose());
  return { fileName, blob: new Blob([stl], { type: "model/stl" }) };
}

/** Builds the STL files of one model at its current settings. */
export function createPrintFiles(
  definition: PrintDefinition,
  config: ModelConfig,
  params: ModelParams,
  body: THREE.BufferGeometry,
) {
  const spec = definition.export;
  const fileName = spec.fileName(params, config);
  const context: ExportContext<ModelConfig> = {
    config,
    params,
    body,
    baseName: fileName.replace(/\.stl$/, ""),
  };
  const build = (files: ExportFile[]) => files.map((file) => buildFile(file, body));
  const combined = () =>
    buildFile(
      {
        fileName,
        solid: spec.solid,
        meshes: spec.combined?.(context) ?? [{ geometry: body }],
      },
      body,
    );
  /** One file per printed part, or one file for a one-piece model. */
  const parts = () =>
    spec.parts
      ? build(
          spec.parts(params, config).map(({ key, geometry, solid }) => ({
            fileName: `${context.baseName}-${key}.stl`,
            meshes: [{ geometry }],
            solid,
          })),
        )
      : [combined()];
  return {
    combined,
    parts,
    /** What the main Export button downloads. */
    primary: () => (spec.primary ? build(spec.primary(context)) : parts()),
    extra: (index: number) => build(spec.extras?.[index]?.files(context) ?? []),
  };
}

/** Browsers drop downloads that start at the same moment, so space them out. */
export function downloadPrintFiles(files: PrintFile[]) {
  const next = (index: number) => {
    const file = files[index];
    if (!file) return;
    downloadBlob(file.blob, file.fileName);
    if (index + 1 < files.length) window.setTimeout(() => next(index + 1), 100);
  };
  next(0);
}
