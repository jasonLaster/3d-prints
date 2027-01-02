import { loadSculta, type ScultaSession } from "sculta-3d";
import wasmUrl from "sculta-3d/sculta.wasm?url";
import { inspectStl } from "./sculta.mjs";

let engine: ReturnType<typeof loadSculta> | undefined;
self.onmessage = async ({ data: { id, blob } }) => {
  try {
    engine ??= loadSculta(wasmUrl);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const images: Blob[] = [];
    const result = inspectStl(await engine, bytes, (session: ScultaSession) => {
      for (const mode of ["shaded", "section"] as const) {
        const png = session.exportViewPngBytes({
          part: "part", size: 1024, view: "quad",
          mode, transparent: false, labels: true,
        });
        images.push(new Blob([new Uint8Array(png)], { type: "image/png" }));
      }
    });
    self.postMessage({ id, ...result, images });
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
