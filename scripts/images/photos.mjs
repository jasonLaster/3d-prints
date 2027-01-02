// Puts a model in a real scene with Codex's image generation.
// Needs the Codex CLI, signed in. It uses that account's image allowance.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const TIMEOUT = 6 * 60_000;

function prompt({ name, scene, references }) {
  return `Use the built-in image_gen tool once to make a photorealistic product photo.
Then copy the generated file to ./photo.png in the current directory. Do not write
code, do not edit the picture afterwards and do not make variants.

Subject: the exact 3D-printed part in the attached images (${name}). The attached
images are renders of its real geometry${references > 1 ? " from different sides" : ""}. Keep its shape, proportions, colours,
openings, holes, screws and markings unchanged. Do not add, remove, join or
simplify features, and do not make up mechanisms. Matte PLA with very fine
horizontal layer lines.
Scene: ${scene}
Framing: landscape 4:3. The whole part is in frame, in sharp focus, and is the
clear subject. Leave a margin around it: the picture may be cropped.
Style: editorial product photography, natural light, true-to-life scale, calm
uncluttered background.
Avoid: people, hands, text, labels, logos, brand names, watermarks, spinning blades.
`;
}

function run(directory, references, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "codex",
      [
        "exec", "--ephemeral", "--skip-git-repo-check", "--sandbox", "workspace-write",
        "-C", directory, ...references.flatMap((file) => ["-i", file]), "-",
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    let log = "";
    const timer = setTimeout(() => child.kill(), TIMEOUT);
    child.stdout.on("data", (chunk) => (log += chunk));
    child.stderr.on("data", (chunk) => (log += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      fs.writeFileSync(path.join(directory, "codex.log"), log);
      if (code === 0) resolve();
      else reject(new Error(`codex ended with ${code}. ${log.trim().split("\n").at(-1)}`));
    });
    child.stdin.end(input);
  });
}

/** Make one photo from studio renders. Returns the path of the PNG. */
export async function makePhoto({ name, photo, references, directory }) {
  const output = path.join(directory, "photo.png");
  let failure;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    fs.rmSync(directory, { recursive: true, force: true });
    fs.mkdirSync(directory, { recursive: true });
    try {
      await run(directory, references, prompt({ name, scene: photo.scene, references: references.length }));
      if (fs.existsSync(output)) return output;
      failure = new Error("Codex finished without saving a photo");
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

export function checkCodex() {
  try {
    execFileSync("codex", ["login", "status"], { stdio: "pipe" });
  } catch {
    throw new Error("Photos need the Codex CLI. Install it and run `codex login`.");
  }
}
