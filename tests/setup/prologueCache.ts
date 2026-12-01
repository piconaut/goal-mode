// Vitest global setup: a directory, private to this run, where the first test file that needs the prologue's
// reference pass writes it for the other files to load (tests/helpers/prologueReplay.ts). Creating it costs nothing,
// so runs that never touch the prologue pay nothing; it is removed when the run ends, so no pass outlives the code
// that produced it.
import { mkdtempSync, rmSync } from 'node:fs';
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
  return () => rmSync(dir, { recursive: true, force: true });
}
