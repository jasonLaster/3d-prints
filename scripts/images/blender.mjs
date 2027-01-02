import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const studio = fileURLToPath(new URL("studio.py", import.meta.url));

/** Render jobs one after another in a single Blender. Calls back after each shot. */
export function renderStudio(jobs, directory, onShot) {
  const jobsFile = path.join(directory, `jobs-${process.pid}.json`);
  fs.writeFileSync(jobsFile, JSON.stringify(jobs));
  return new Promise((resolve, reject) => {
    const child = spawn("blender", [
      "--background", "--factory-startup", "--python-exit-code", "1",
      "--python", studio, "--", jobsFile,
    ]);
    const stop = () => child.kill();
    process.once("exit", stop);
    let log = "";
    let line = "";
    child.stdout.on("data", (chunk) => {
      log += chunk;
      const lines = (line + chunk).split("\n");
      line = lines.pop();
      for (const text of lines) {
        const match = text.match(/^RENDERED (\S+) (\S+) (\S+)/);
        if (match) onShot(match[1], match[2], match[3]);
      }
    });
    child.stderr.on("data", (chunk) => (log += chunk));
    child.on("error", (error) =>
      reject(error.code === "ENOENT" ? new Error("Studio renders need Blender on the PATH.") : error),
    );
    child.on("close", (code) => {
      process.off("exit", stop);
      fs.rmSync(jobsFile, { force: true });
      if (code === 0) resolve();
      else reject(new Error(`Blender ended with ${code}\n${log.trim().split("\n").slice(-12).join("\n")}`));
    });
  });
}
