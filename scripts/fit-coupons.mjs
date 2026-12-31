// Generates the standard fit coupon STLs, or with --check audits them together
// with the measurement log. `npm run audit` runs the check.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { loadSculta } from "sculta-3d";
import { inspectStl } from "../src/sculta.mjs";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "public/fit-coupons");
const checking = process.argv.includes("--check");
const assert = (condition, message) => {
  console.log(`${condition ? "PASS" : "FAIL"} ${message}`);
  if (!condition) process.exitCode = 1;
};
const bundlePath = path.join(import.meta.dirname, `.bundle-${process.pid}-${Date.now()}.mjs`);

try {
  await build({
    bundle: true,
    stdin: {
      contents: `export * from "./src/fits/coupons.ts"; export * from "./src/fits/marks.ts";
        export * from "./src/fits/library.ts"; export { initCsg } from "./src/models/csg.ts";`,
      resolveDir: root,
      loader: "ts",
    },
    external: ["manifold-3d-v4", "three"],
    format: "esm",
    outfile: bundlePath,
    platform: "node",
  });
  const fits = await import(pathToFileURL(bundlePath).href);
  await fits.initCsg();
  const files = [
    ...fits.COUPON_JOINTS.map((joint) => [fits.COUPON_FAMILIES[joint].fileName, () => fits.createCouponGeometry(joint)]),
    [fits.COUPON_SET_FILE_NAME, fits.createCouponSetGeometry],
  ];
  const engine = checking ? await loadSculta() : null;
  if (checking) console.log("Auditing Fit Library");
  else fs.mkdirSync(outDir, { recursive: true });

  for (const [fileName, create] of files) {
    const geometry = create();
    const result = new STLExporter().parse(new THREE.Mesh(geometry), { binary: true });
    const bytes = Buffer.from(result.buffer, result.byteOffset, result.byteLength);
    const filePath = path.join(outDir, fileName);
    if (!checking) {
      fs.writeFileSync(filePath, bytes);
      console.log(`Generated public/fit-coupons/${fileName}`);
    } else {
      const saved = fs.existsSync(filePath) ? fs.readFileSync(filePath) : null;
      assert(saved?.equals(bytes), `${fileName} matches the current source`);
      if (saved) {
        const { mesh, finding } = inspectStl(engine, saved, () => {});
        assert(!finding, `${fileName} passes the strict mesh check${finding ? `: ${finding}` : ""}`);
        assert(Math.max(mesh.size[0], mesh.size[1]) <= 248, `${fileName} fits a 256 mm bed (${mesh.size.map((n) => n.toFixed(1)).join(" × ")} mm)`);
      }
    }
    geometry.dispose();
  }

  if (checking) {
    const log = JSON.parse(fs.readFileSync(path.join(root, "src/fits/measurements.json"), "utf8"));
    assert(log.version === 1, "measurement log is version 1");
    log.measurements.forEach((entry, index) => {
      const problems = fits.getMeasurementProblems(entry);
      assert(problems.length === 0, `measurement ${entry?.id ?? index + 1} is valid${problems.length ? `: ${problems.join("; ")}` : ""}`);
    });
    assert(new Set(log.measurements.map((entry) => entry.id)).size === log.measurements.length, "measurement ids are unique");
  }
} finally {
  fs.rmSync(bundlePath, { force: true });
}
