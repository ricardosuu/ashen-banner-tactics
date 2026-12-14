// Ashen Banner — make.fun entry program (Node standard library only).
//
// The game itself is the static site under game/ (open game/index.html in a
// desktop browser; no build step, no network). This program hands the entry
// in: it copies game/ and the screenshot images into the output directory
// (MAKEFUN_OUTPUT_DIR, or /output in the grader) and writes dossier.json
// there with the vendored make.fun library, byte-for-byte deterministic.
//
// Local check:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty. Only text_max_bytes shapes the dossier
// bytes; the rest make this program refuse exactly what the scorer refuses
// (over 4 screenshots or one over 256 KiB, an oversized game tree, …).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outDir, { recursive: true });

// 1. The playable game, verbatim.
cpSync(join(root, 'game'), join(outDir, 'game'), { recursive: true });

// 2. Screenshots: images only. Dotfiles (e.g. a .gitkeep placeholder that
// keeps the folder in git before the real shots land) stay behind.
const shotsIn = join(root, 'screenshots');
const shotsOut = join(outDir, 'screenshots');
mkdirSync(shotsOut, { recursive: true });
if (existsSync(shotsIn)) {
  for (const entry of readdirSync(shotsIn, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    const ext = extname(entry.name).toLowerCase();
    if (ext !== '.png' && ext !== '.jpg' && ext !== '.jpeg') continue;
    copyFileSync(join(shotsIn, entry.name), join(shotsOut, entry.name));
  }
}

// 3. The dossier the judge reads.
try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`dossier.json written (${dossier.length} bytes) to ${outDir}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`entry refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
