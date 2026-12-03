// Cinder Peak Circuit — hand-in program.
//
// The game itself is plain static files under game/: open game/index.html in
// a desktop browser and it plays offline, with no build step and no network.
// This program is only the delivery step. It stages a copy of game/ and
// screenshots/ into the output directory and asks the vendored make.fun
// library to summarise that copy into dossier.json, the one file the scorer
// grades and the judge reads.
//
// Inside the grading container the output directory is /output; anywhere
// else the MAKEFUN_OUTPUT_DIR environment variable names it instead:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Node 22, standard library only.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// The ceilings the scorer grades this entry against. text_max_bytes is the
// one that shapes dossier.json itself; the others are promises the entry
// keeps — no more than 4 screenshots of 256 KiB apiece, no more than 993
// entries and 48 MiB under game/, no game path over 1000 bytes — so the
// dossier builder is told to refuse, rather than describe, an entry the
// scorer would turn away.
const ENTRY_LIMITS: DossierCaps = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 50_331_648,
  game_path_max_bytes: 1_000,
};

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputRoot = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Stage the repository's game/ and screenshots/ folders into the output directory and write its dossier. */
function deliver(): void {
  mkdirSync(outputRoot, { recursive: true });
  for (const folder of ['game', 'screenshots']) {
    const source = join(repoRoot, folder);
    const target = join(outputRoot, folder);
    if (!existsSync(source)) {
      // screenshots/ may be absent; the empty folder is staged anyway and the
      // dossier builder then refuses, which the report below spells out.
      mkdirSync(target, { recursive: true });
      continue;
    }
    cpSync(source, target, { recursive: true });
  }

  try {
    writeFileSync(join(outputRoot, 'dossier.json'), buildDossier(outputRoot, ENTRY_LIMITS));
  } catch (error) {
    if (!(error instanceof DossierError)) throw error;
    // A grading run's console is never shown to us, so this report earns its
    // keep on a local run: name every problem found, not just the first one
    // the builder stopped at, and fail the run.
    console.error(describeProblems(error));
    process.exitCode = 1;
  }
}

deliver();

// ---- why a dossier was refused -------------------------------------------

/** Thousands-separated rendering of a count, for the refusal report. */
const fmt = (value: number): string => value.toLocaleString('en-GB');

/** True when `path` exists and is a folder; false when missing or anything else. */
function isFolder(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** The names directly inside a folder, or an empty list when it cannot be listed. */
function entryNames(path: string): string[] {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
}

interface GameSurvey {
  entries: number;
  bytes: number;
  longPaths: string[];
  biggest: { path: string; bytes: number }[];
  indexBytes: number;
  indexIsFolder: boolean;
  strayKinds: string[];
}

/**
 * Walk the staged game tree once, gathering the measurements the limits care
 * about: how many entries it holds, how many bytes its files add up to, which
 * relative paths run over the path cap, what the largest files are, and where
 * index.html stands.
 */
function surveyGameTree(root: string): GameSurvey {
  const survey: GameSurvey = {
    entries: 0,
    bytes: 0,
    longPaths: [],
    biggest: [],
    indexBytes: -1,
    indexIsFolder: false,
    strayKinds: [],
  };
  const pathCap = ENTRY_LIMITS.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  const visit = (relative: string): void => {
    const folderPath = relative === '' ? root : join(root, relative);
    for (const name of entryNames(folderPath)) {
      const path = relative === '' ? name : `${relative}/${name}`;
      const stats = lstatSync(join(root, path));
      survey.entries += 1;
      if (Buffer.byteLength(path) > pathCap) survey.longPaths.push(path);
      if (stats.isDirectory()) {
        if (path === 'index.html') survey.indexIsFolder = true;
        visit(path);
      } else if (stats.isFile()) {
        survey.bytes += stats.size;
        survey.biggest.push({ path, bytes: stats.size });
        if (path === 'index.html') survey.indexBytes = stats.size;
      } else {
        survey.strayKinds.push(path);
      }
    }
  };
  visit('');
  survey.biggest.sort((a, b) => b.bytes - a.bytes);
  return survey;
}

/** Every way the staged output breaks the entry limits, in plain words; an empty list when none is found. */
function collectProblems(): string[] {
  const problems: string[] = [];

  const gameDir = join(outputRoot, 'game');
  if (!isFolder(gameDir)) {
    problems.push('game/ is missing: the entry is a folder of static files with index.html at its root');
  } else {
    const survey = surveyGameTree(gameDir);
    const maxEntries = ENTRY_LIMITS.game_max_files ?? Number.POSITIVE_INFINITY;
    if (survey.entries > maxEntries) {
      problems.push(`game/ holds ${fmt(survey.entries)} files and folders, over the limit of ${fmt(maxEntries)}`);
    }
    const maxBytes = ENTRY_LIMITS.game_max_bytes ?? Number.POSITIVE_INFINITY;
    if (survey.bytes > maxBytes) {
      const largest = survey.biggest.slice(0, 3).map((f) => `${f.path} (${fmt(f.bytes)} bytes)`).join(', ');
      problems.push(`game/ adds up to ${fmt(survey.bytes)} bytes, over the limit of ${fmt(maxBytes)}; the largest files are ${largest}`);
    }
    const pathCap = ENTRY_LIMITS.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
    for (const path of survey.longPaths.slice(0, 5)) {
      problems.push(`game/${path} is a path of ${fmt(Buffer.byteLength(path))} bytes, over the limit of ${fmt(pathCap)}`);
    }
    if (survey.longPaths.length > 5) {
      problems.push(`and ${fmt(survey.longPaths.length - 5)} more paths under game/ run over ${fmt(pathCap)} bytes`);
    }
    for (const path of survey.strayKinds) {
      problems.push(`game/${path} is a link or special file; game/ holds plain files and folders only`);
    }
    if (survey.indexIsFolder) {
      problems.push('game/index.html is a folder, not the page the browser opens');
    } else if (survey.indexBytes < 0) {
      problems.push('game/index.html is missing; it is the page the browser opens, at the root of game/');
    } else if (survey.indexBytes > INDEX_HTML_MAX_BYTES) {
      problems.push(`game/index.html is ${fmt(survey.indexBytes)} bytes, over the limit of ${fmt(INDEX_HTML_MAX_BYTES)}`);
    }
  }

  const shotsDir = join(outputRoot, 'screenshots');
  if (!isFolder(shotsDir)) {
    problems.push('screenshots/ is missing: it holds the screenshots of the game, the first by name the cover');
  } else {
    const names = entryNames(shotsDir)
      .filter((name) => !name.startsWith('.'))
      .filter((name) => {
        try {
          return lstatSync(join(shotsDir, name)).isFile();
        } catch {
          return false;
        }
      })
      .sort();
    const maxCount = Math.min(ENTRY_LIMITS.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
    const maxBytes = Math.min(ENTRY_LIMITS.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
    if (names.length === 0) problems.push('screenshots/ holds no screenshot (the first by name is the cover)');
    if (names.length > maxCount) {
      problems.push(`screenshots/ holds ${fmt(names.length)} files, over the limit of ${fmt(maxCount)}: ${names.join(', ')}`);
    }
    for (const name of names) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        problems.push(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, never starting with . or -`);
      }
      const size = lstatSync(join(shotsDir, name)).size;
      if (size > maxBytes) {
        problems.push(`screenshots/${name} is ${fmt(size)} bytes, over the limit of ${fmt(maxBytes)}`);
      }
      // A PNG starts 89 50 4E 47 0D 0A 1A 0A and a JPEG FF D8 FF; anything
      // else in screenshots/ is not an image the judge can be shown.
      const head = readFileSync(join(shotsDir, name)).subarray(0, 8).toString('hex');
      if (head !== '89504e470d0a1a0a' && !head.startsWith('ffd8ff')) {
        problems.push(`screenshots/${name} is neither a PNG nor a JPEG image`);
      }
    }
  }
  return problems;
}

/** The stderr report for a refused dossier: every problem collectProblems finds, then the builder's own words. */
function describeProblems(error: Error): string {
  let problems: string[] = [];
  try {
    problems = collectProblems();
  } catch {
    // A file vanished mid-walk; the builder's own words below still name the refusal.
    problems = [];
  }
  if (problems.length === 0) return `main.ts: dossier.json was not written: ${error.message}`;
  return [
    `main.ts: dossier.json was not written; ${fmt(problems.length)} problem${problems.length === 1 ? '' : 's'} found:`,
    ...problems.map((line) => `  - ${line}`),
    `(the dossier builder itself stopped at the first: ${error.message})`,
  ].join('\n');
}
