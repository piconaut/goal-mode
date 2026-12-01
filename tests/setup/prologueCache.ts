// Vitest global setup: a directory, private to this run, where the first test file that needs the prologue's
// reference pass writes it for the other files to load (tests/helpers/prologueReplay.ts). Creating it costs nothing,
// so runs that never touch the prologue pay nothing; it is emptied before each watch-mode rerun and removed when the
// run ends, so no pass outlives the code that produced it.
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    prologueCacheDir: string;
  }
}

export default function setup(project: TestProject): () => void {
  const dir = mkdtempSync(join(tmpdir(), 'goal-mode-prologue-'));
  project.provide('prologueCacheDir', dir);
  // Watch mode keeps the global setup alive across reruns, and a rerun usually follows a code change.
  project.onTestsRerun(() => {
    for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true });
  });
  return () => rmSync(dir, { recursive: true, force: true });
}
