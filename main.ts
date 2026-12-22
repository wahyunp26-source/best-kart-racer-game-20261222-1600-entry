// SUNSET HARBOR GP — make.fun entrypoint.
//
// Copies the static game and its screenshots into /output and writes
// /output/dossier.json through the vendor kit helper. Pure Node stdlib,
// no network, deterministic: the same repo always produces the same
// /output tree, byte for byte.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const CAPS = {
  text_max_bytes: 1572864,
  screenshots: { max: 4, max_bytes: 262144 },
} as const;

const OUTPUT_DIR = "/output";

function copyTree(source: string, target: string): void {
  if (!existsSync(source)) {
    throw new Error(`missing entry directory: ${source}`);
  }
  // Clear any stale tree first so a second run can never leave behind
  // files from an older build; the output stays byte-identical.
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(source, target, { recursive: true, force: true });
}

async function main(): Promise<void> {
  const entryDir = dirname(fileURLToPath(import.meta.url));

  // The grader may hand us a fresh container where /output does not
  // exist yet, so create it before copying anything into it.
  mkdirSync(OUTPUT_DIR, { recursive: true });

  copyTree(join(entryDir, "game"), join(OUTPUT_DIR, "game"));
  copyTree(join(entryDir, "screenshots"), join(OUTPUT_DIR, "screenshots"));

  const dossier: unknown = await buildDossier(OUTPUT_DIR, CAPS);

  // buildDossier may either return the dossier object for us to persist
  // or write dossier.json itself; support both without clobbering.
  const dossierPath = join(OUTPUT_DIR, "dossier.json");
  if (dossier !== null && typeof dossier === "object") {
    writeFileSync(dossierPath, `${JSON.stringify(dossier, null, 2)}\n`, "utf8");
  }
  if (!existsSync(dossierPath)) {
    throw new Error("buildDossier did not produce /output/dossier.json");
  }
}

await main();
