import solidWasm from "manifold-3d/manifold.wasm?url";
import csgWasm from "manifold-3d-v4/manifold.wasm?url";
import { initCsg } from "./models/csg";
import type { KernelName, PrintDefinition } from "./models/definition";
import { prepareSolidExport } from "./solidExport.mjs";

const LOADERS: Record<KernelName, () => Promise<unknown>> = {
  csg: () => initCsg({ wasmUrl: csgWasm }),
  "solid-export": () => prepareSolidExport(solidWasm),
};

/** Load the WebAssembly a definition needs. Pass `only` to skip the others. */
export async function loadKernels(
  { kernels = [] }: PrintDefinition,
  only: KernelName[] = kernels,
) {
  await Promise.all(
    kernels.filter((name) => only.includes(name)).map((name) => LOADERS[name]()),
  );
}
