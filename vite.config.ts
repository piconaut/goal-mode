import ShardSequencer from './tests/setup/shardSequencer';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFile } from 'node:fs/promises';
import type { Connect, Plugin } from 'vite';

// Spectator mode (PROGRESS M8.9): serve runs/<name>.json, which tools/play.ts rewrites after every command,
// to the UI opened with ?spectate=<name>. Dev and preview servers only; nothing is built into dist/.
const spectateRoute: Connect.NextHandleFunction = (req, res, next) => {
  const m = /\/__spectate\/([\w.-]+?)(?:\.json)?(?:\?.*)?$/.exec(req.url ?? '');
  if (!m) return next();
  readFile(`runs/${m[1]}.json`, 'utf8').then(
    (text) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(text);
    },
    () => {
      res.statusCode = 404;
      res.end(`runs/${m[1]}.json not found`);
    },
  );
};
const spectate = (): Plugin => ({
  name: 'goal-mode-spectate',
  configureServer: (server) => void server.middlewares.use(spectateRoute),
  configurePreviewServer: (server) => void server.middlewares.use(spectateRoute),
});

export default defineConfig({
  // Relative asset paths so dist/ works from any static host sub-path.
  base: './',
  plugins: [react(), spectate()],
  test: {
    include: ['tests/**/*.test.ts'],
    // One replay of the prologue's reference week per run, shared by the files that need it (CL-66).
    globalSetup: ['tests/setup/prologueCache.ts'],
    // --shard splits by recorded file durations, not path hash, so CI's parallel shards finish together.
    sequence: { sequencer: ShardSequencer },
    globals: true,
    testTimeout: 30_000,
    // beforeAll hooks that play several sim hours (evidence, storageJobWmPins) take ~3 s alone and can exceed the
    // 10 s default when a busy host runs the full suite in parallel.
    hookTimeout: 30_000,
  },
});
