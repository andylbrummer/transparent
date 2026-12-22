import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEATH_FROM_THE_SKIES } from './walkthroughs';

describe('DEATH_FROM_THE_SKIES', () => {
  it('names only guides the site has', () => {
    const ids = JSON.parse(readFileSync('public/guides/index.json', 'utf8')) as string[];
    for (const { id } of DEATH_FROM_THE_SKIES.walkthroughs) expect(ids).toContain(id);
  });
});
