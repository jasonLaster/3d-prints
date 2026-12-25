import type { ScultaInvariants } from "sculta-3d";

export type Review = { mesh: ScultaInvariants; finding?: string; images: Blob[] };
let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<number, { resolve: (value: Review) => void; reject: (reason: Error) => void }>();

export function renderStl(blob: Blob, preview = false) {
  return new Promise<Review>((resolve, reject) => {
    if (!worker) {
      worker = new Worker(new URL("./sculta.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }) => {
        const request = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) request?.reject(new Error(data.error));
        else request?.resolve(data);
      };
      worker.onerror = () => {
        for (const request of pending.values()) request.reject(new Error("Sculta worker failed"));
        pending.clear();
        worker?.terminate();
        worker = undefined;
      };
    }
    const id = ++nextId;
    worker.postMessage({ id, blob, preview });
    pending.set(id, { resolve, reject });
  });
}
