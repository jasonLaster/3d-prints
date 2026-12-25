import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSculta } from "sculta-3d";
import { STLLoader } from "three/addons/loaders/STLLoader.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const out = path.join(root, "artifacts/sculta");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "public/models/index.json")));
const ids = new Set(process.argv.slice(2));
const gate = ids.delete("--gate");
for (const id of ids) {
  if (!catalog.models.some(model => model.id === id)) throw Error("Unknown model: " + id);
}
const engine = await loadSculta();
const loader = new STLLoader();
const results = [];
fs.mkdirSync(out, { recursive: true });

function audit(bytes, dest) {
  const geometry = loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const session = engine.createSession();
  try {
    session.insertAsset("input.stl", bytes);
    const evaluate = strict => session.eval('part = load("input.stl")', { strict, unit: "mm" });
    const start = performance.now();
    let observation, finding;
    try {
      observation = evaluate(true);
    } catch (error) {
      if (!error.message.includes("invariant violation")) throw error;
      finding = error.message;
      // Strict rollback leaves an empty session. Retry only for diagnostic views.
      observation = evaluate(false);
    }
    if (!observation.ok && !finding) throw Error(observation.text || "Strict import failed");
    const mesh = observation.parts.part;
    const bounds = [...mesh.bbox_min, ...mesh.bbox_max];
    const source = [...min.toArray(), ...max.toArray()];
    if (mesh.tris !== geometry.attributes.position.count / 3 ||
        source.some((n, i) => !(Math.abs(n - bounds[i]) <= 0.001))) {
      throw Error("Triangle count or bounds differ from Three.js STLLoader");
    }
    const loaded = performance.now();
    for (const mode of ["shaded", "section"]) {
      const png = session.exportViewPngBytes({ part: "part", size: 768, view: "quad", mode });
      fs.writeFileSync(dest + "." + mode + ".png", png);
    }
    return { finding, mesh, warnings: observation.warnings,
      inspectMs: loaded - start, renderMs: performance.now() - loaded };
  } finally {
    session.free();
    geometry.dispose();
  }
}

for (const { id, configUrl } of catalog.models) {
  if (ids.size && !ids.has(id)) continue;
  const dir = path.dirname(path.join(root, "public", configUrl));
  const config = JSON.parse(fs.readFileSync(path.join(root, "public", configUrl)));
  if (config.stl.units !== "mm") throw Error("Expected millimeter STL for " + id);
  const files = fs.readdirSync(dir, { recursive: true }).filter(f => /\.stl$/i.test(f)).sort();
  if (!files.includes(path.basename(config.stl.url))) throw Error("Missing primary STL for " + id);
  for (const file of files) {
    const name = id + "/" + file;
    const dest = path.join(out, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const bytes = fs.readFileSync(path.join(dir, file));
    const row = { name, sha256: createHash("sha256").update(bytes).digest("hex") };
    try {
      Object.assign(row, audit(bytes, dest));
    } catch (error) {
      row.error = error.message || String(error);
      process.exitCode = 1;
    }
    console.log(name, row.error ?? row.finding ?? "OK");
    results.push(row);
  }
}
const flagged = results.filter(r => r.finding).length;
if (gate && flagged) process.exitCode = 1;
const escape = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const priority = row => row.error ? 2 : row.finding ? 1 : 0;
results.sort((a, b) => priority(b) - priority(a));
const cards = results.map(({ name, mesh, finding, error }) => {
  const url = name.split("/").map(encodeURIComponent).join("/");
  return `<article><h2>${escape(name)}</h2>
    ${error || finding ? `<strong>${escape(error || finding)}</strong>` : "Strict import passed"}
    ${mesh ? `<p>${mesh.size.map(n => n.toFixed(2)).join(" × ")} mm · ${mesh.tris} triangles · ${mesh.components} shells</p>
      <img loading="lazy" alt="Shaded" src="${url}.shaded.png"><img loading="lazy" alt="Section" src="${url}.section.png">` : ""}
    </article>`;
});
fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(results, null, 2));
fs.writeFileSync(path.join(out, "index.html"), `<!doctype html><meta charset="utf-8">
<title>Sculta mesh review</title><style>
body{font:16px system-ui;max-width:1200px;margin:auto;padding:2vw;color:#203245}
article{border-top:1px solid #ccd6de;padding:1rem 0;overflow-wrap:anywhere}
strong{color:#a43a14}img{width:50%}@media(max-width:700px){img{width:100%}}
</style><h1>Sculta mesh review</h1>
<p>${results.length} STL files · ${flagged} strict findings · ${results.filter(r => r.error).length} errors</p>
<p>Flagged meshes use diagnostic import for previews. Dimensions assume millimeters.</p>
${cards.join("")}`);
console.log(path.join(out, "index.html"));
