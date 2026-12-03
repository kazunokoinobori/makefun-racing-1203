// NEON SLIPSTREAM — make.fun hand-in program.
//
// The game itself is static files under game/ and its maker-taken renders
// under screenshots/. This program's only job is to hand those in exactly:
// copy both trees into the output directory and write the dossier the kit
// library builds from them, byte for byte, twice over.
//
// It runs on Node 22 with the standard library only. No network, no
// environment secrets, no reading outside this repository: the grader gives
// it a read-only copy of the repo and a writable output directory, and the
// two runs must write the same bytes.
//
// Output directory: MAKEFUN_OUTPUT_DIR when set (local runs), else /output.

import { buildDossier } from './vendor/makefun-game.ts';
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const OUTPUT_DIR = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// The gate's caps, as the competition's RULES.txt states them: the dossier
// text holds at most 160 KiB, at most 4 screenshots of at most 256 KiB each,
// game/ at most 993 entries and 48 MiB, paths at most 1000 bytes.
const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

function checkTreePresent(dir: string, label: string): void {
  if (!existsSync(dir)) fail(`${label} is missing at ${dir}`);
  if (!statSync(dir).isDirectory()) fail(`${label} at ${dir} is not a directory`);
}

function listFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = join(dir, entry.name);
    // The gate refuses symlinks under game/: refuse them here first, with
    // a readable error, rather than copying one into the output.
    if (lstatSync(path).isSymbolicLink()) {
      fail(`symlink in ${labelOf(dir)}: ${path} — the gate takes plain files only`);
    }
    if (entry.isDirectory()) found.push(...listFiles(path));
    else if (entry.isFile()) found.push(path);
    else fail(`unsupported entry in ${labelOf(dir)}: ${path} is neither a file nor a directory`);
  }
  return found;
}

function labelOf(dir: string): string {
  return dir === join(REPO_ROOT, 'game') ? 'game/' : 'screenshots/';
}

function main(): void {
  const gameDir = join(REPO_ROOT, 'game');
  const shotsDir = join(REPO_ROOT, 'screenshots');
  checkTreePresent(gameDir, 'game/');
  checkTreePresent(shotsDir, 'screenshots/');

  const gameFiles = listFiles(gameDir);
  const shotFiles = listFiles(shotsDir);
  if (gameFiles.length === 0) fail('game/ holds no files');
  if (shotFiles.length < 3 || shotFiles.length > 4) {
    fail(`screenshots/ holds ${shotFiles.length} files, expected 3 or 4`);
  }
  const indexHtml = join(gameDir, 'index.html');
  if (!existsSync(indexHtml) || !statSync(indexHtml).isFile()) {
    fail('game/index.html is missing');
  }

  // Start from a clean output directory so a re-run can never leave a
  // stale file behind and make the two graded runs differ.
  rmSync(OUTPUT_DIR, { recursive: true, force: true });
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const outGame = join(OUTPUT_DIR, 'game');
  const outShots = join(OUTPUT_DIR, 'screenshots');
  mkdirSync(outGame, { recursive: true });
  mkdirSync(outShots, { recursive: true });

  cpSync(gameDir, outGame, { recursive: true, dereference: false });
  cpSync(shotsDir, outShots, { recursive: true, dereference: false });

  // The dossier is built from the repository's own trees, so what the
  // judge reads is exactly what was copied above.
  const dossier = buildDossier(REPO_ROOT, DOSSIER_CAPS);
  writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossier);

  // Outputs must be readable by the collector, which runs as another user:
  // files 0644, directories 0755, set explicitly rather than trusting umask.
  const chmodTree = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        chmodSync(path, 0o755);
        chmodTree(path);
      } else if (entry.isFile()) {
        chmodSync(path, 0o644);
      }
    }
  };
  chmodTree(OUTPUT_DIR);
  chmodSync(join(OUTPUT_DIR, 'dossier.json'), 0o644);

  const shotNames = readdirSync(shotsDir).sort().join(', ');
  console.log(
    `NEON SLIPSTREAM handed in: ${gameFiles.length} game files, screenshots [${shotNames}], dossier ${dossier.length} bytes`,
  );
}

main();
