import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { packOf } from '../../src/content/packs';
import { scenarioFor } from '../../src/game/difficulty';
import { buildView } from '../../src/game/view';
import { Console } from '../../src/ui/console/Console';
import type { GameHandle } from '../../src/ui/useGame';
import { newPlayFile } from '../../tools/playCore';

describe('Console PI heat map', () => {
  it('labels the displayed readings as live WLM samples', () => {
    const file = newPlayFile(7);
    const scenario = scenarioFor(packOf(file.run.scenarioId).scenario, file.run.difficulty);
    const view = buildView(file.run, scenario);
    const game = { history: [], send: () => {} } as unknown as GameHandle;
    const html = renderToStaticMarkup(createElement(Console, { v: view, game }));
    const panel = html.split('data-tour="console.pi-heatmap"')[1]!;
    expect(panel.match(/<h3>(.*?)<\/h3>/)?.[1]).toContain('live WLM samples');
  });
});
