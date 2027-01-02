// The mesh box shares its geometry code and its checks with the solid box.
import path from "node:path";

process.argv[2] ??= path.join(import.meta.dirname, "../../public/models/sandpaper-box-mesh/model.json");
await import("../sandpaper-box/audit.mjs");
