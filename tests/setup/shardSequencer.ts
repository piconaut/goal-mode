// Vitest sequencer: --shard splits the test files by duration (tests/shard-weights.json, tools/ci/shardBalance.ts)
// instead of by path hash, so CI's two test shards finish close together. Ordering within a shard is Vitest's own.
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { balanceShards } from '../../tools/ci/shardBalance';

export default class ShardSequencer extends BaseSequencer {
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { root, shard } = this.ctx.config;
    if (!shard) return files;
    const weights = JSON.parse(readFileSync(join(root, 'tests/shard-weights.json'), 'utf8')) as Record<string, number>;
    const pathOf = (f: TestSpecification) => relative(root, f.moduleId).split('\\').join('/');
    const mine = new Set(balanceShards(files.map(pathOf), weights, shard.count)[shard.index - 1]);
    return files.filter((f) => mine.has(pathOf(f)));
  }
}
