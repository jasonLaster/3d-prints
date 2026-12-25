// Shared by the browser worker and Node audit. A diagnostic import never clears
// a strict finding. Sessions must not outlive their input mesh.
export function inspectStl(engine, bytes, render, previewOnly = false) {
  const session = engine.createSession();
  try {
    session.insertAsset("input.stl", bytes);
    const evaluate = strict => session.eval('part = load("input.stl")', { strict, unit: "mm" });
    const start = performance.now();
    let observation, finding;
    try {
      observation = evaluate(!previewOnly);
    } catch (error) {
      if (previewOnly || !error.message.includes("invariant violation")) throw error;
      finding = error.message;
      observation = evaluate(false);
    }
    if (!previewOnly && !observation.ok && !finding) {
      throw Error(observation.text || "Strict import failed");
    }
    const mesh = observation.parts.part;
    if (!mesh) throw Error("Sculta returned no mesh");
    const loaded = performance.now();
    render(session, mesh);
    return { finding, mesh, warnings: observation.warnings,
      inspectMs: loaded - start, renderMs: performance.now() - loaded };
  } finally {
    session.free();
  }
}
