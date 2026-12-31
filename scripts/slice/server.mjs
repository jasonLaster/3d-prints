// Local-only helper: lets the app running on this Mac slice its current parameters.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { loadCatalog, loadModelCode, root } from "./parts.mjs";
import { sliceModel } from "./slice-model.mjs";
import { studioInstalled } from "./studio.mjs";

export const HOST = "127.0.0.1";
export const PORT = 5199;
const defaultOrigins = ["http://127.0.0.1:5173", "http://localhost:5173"];

/** Accepts only a catalog id and in-range numbers for that model's own parameters. */
export async function parseRequest(text, catalog = loadCatalog()) {
  const body = JSON.parse(text);
  const entry = catalog.find(({ id }) => id === body?.modelId);
  if (!entry) throw Error("Unknown model");
  const sent = body.params;
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) throw Error("Missing parameters");
  const keys = entry.model.parameters.map(({ key }) => key);
  const extra = Object.keys(sent).filter(key => !keys.includes(key));
  if (extra.length) throw Error("Unknown parameter");
  const params = {};
  for (const key of keys) {
    if (typeof sent[key] !== "number" || !Number.isFinite(sent[key])) throw Error(`Invalid value for ${key}`);
    params[key] = sent[key];
  }
  const { getParameterLimits } = await loadModelCode();
  for (const key of keys) {
    const { min, max } = getParameterLimits(entry.model, params, key);
    if (params[key] < min - 0.01 || params[key] > max + 0.01) throw Error(`${key} is out of range`);
  }
  return { entry, params };
}

export function createServer({ origins = defaultOrigins, slice = sliceCurrent } = {}) {
  let busy = false;
  return http.createServer(async (request, response) => {
    const { origin } = request.headers;
    const send = (status, body) => {
      response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify(body));
    };
    if (!origins.includes(origin)) return send(403, { error: "Origin not allowed" });
    response.setHeader("access-control-allow-origin", origin);
    response.setHeader("vary", "origin");
    if (request.url !== "/slice") return send(404, { error: "Not found" });
    if (request.method === "OPTIONS") {
      response.writeHead(204, {
        "access-control-allow-methods": "POST",
        "access-control-allow-headers": "content-type",
      });
      return response.end();
    }
    if (request.method !== "POST") return send(405, { error: "Use POST" });

    let input;
    try {
      let text = "";
      for await (const chunk of request.setEncoding("utf8")) {
        text += chunk;
        if (text.length > 64_000) return send(413, { error: "Request too large" });
      }
      input = await parseRequest(text);
    } catch (error) {
      return send(400, { error: error.message });
    }
    if (busy) return send(409, { error: "Another slice is running. Try again in a moment." });
    busy = true;
    try {
      send(200, await slice(input.entry, input.params));
    } catch (error) {
      console.error(error);
      send(500, { error: "Slicing failed. See the helper's terminal for details." });
    } finally {
      busy = false;
    }
  });
}

async function sliceCurrent(entry, params) {
  const file = path.join(root, "artifacts/slice", `${entry.id}-current.3mf`);
  const report = await sliceModel(entry, params, file);
  if (report.projectFile) report.projectFile = path.relative(root, file);
  return report;
}

if (process.argv[1] && import.meta.filename === fs.realpathSync(process.argv[1])) {
  if (!studioInstalled()) throw Error("Bambu Studio is not installed");
  // Set SLICE_ORIGINS when Vite runs on another port.
  const origins = process.env.SLICE_ORIGINS?.split(",") ?? defaultOrigins;
  createServer({ origins }).listen(PORT, HOST, () => {
    console.log(`Slice helper on http://${HOST}:${PORT} for ${origins.join(", ")}`);
    console.log("It only writes project files to artifacts/slice. It never contacts a printer.");
  });
}
