// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { countUse, readCount } from './count';
import { LAYER_DEFINITIONS } from '../src/layers/registry';
import { switchesWithLazyLayers } from '../src/ui/layers-panel';
import { LAYER_PRESETS } from '../src/ui/presets';
import { FEATURED_PLACES } from '../src/view/places';

const setup = (allowed = true) => {
  const points: unknown[] = [];
  const keys: string[] = [];
  return {
    points,
    keys,
    env: {
      USAGE: { writeDataPoint: (point: unknown) => void points.push(point) },
      COUNT_LIMIT: { limit: async ({ key }: { key: string }) => (keys.push(key), { success: allowed }) },
    },
  };
};
const post = (body: string, headers: Record<string, string> = {}): Request =>
  new Request('https://x.test/app/count', {
    method: 'POST',
    body,
    headers: { origin: 'https://x.test', 'content-length': String(body.length), 'cf-connecting-ip': '192.0.2.1', ...headers },
  });

describe('countUse', () => {
  it('writes the event and its word, and not who sent it', async () => {
    const { env, points, keys } = setup();
    expect((await countUse(post('["layer","slabs"]'), env)).status).toBe(204);
    expect(points).toEqual([{ indexes: ['layer'], blobs: ['layer', 'slabs'] }]);
    expect(keys).toEqual(['192.0.2.1']);
    expect(JSON.stringify(points)).not.toContain('192.0.2.1');
  });

  it('refuses another site, a long body, one of no stated length, too many, and what is not a count', async () => {
    const { env, points } = setup();
    expect((await countUse(post('["layer","slabs"]', { origin: 'https://other.test' }), env)).status).toBe(403);
    expect((await countUse(post(`["layer","${'a'.repeat(200)}"]`), env)).status).toBe(413);
    expect((await countUse(post('["layer","slabs"]', { 'content-length': '' }), env)).status).toBe(413);
    expect((await countUse(post('["layer","slabs"]'), setup(false).env)).status).toBe(429);
    expect((await countUse(post('nonsense'), env)).status).toBe(400);
    expect(points).toEqual([]);
  });
});

describe('readCount', () => {
  it('takes a known event with a word shaped like an id, so no position can be sent', () => {
    expect(readCount('["place","kilauea"]')).toEqual(['place', 'kilauea']);
    for (const body of ['["place","19.42,-155.29"]', '["other","x"]', '["place","A b"]', '["place"]', '{"place":"x"}', '["place",1]']) {
      expect(readCount(body), body).toBeNull();
    }
  });

  it('takes every id the site can send', () => {
    for (const { id } of switchesWithLazyLayers(LAYER_DEFINITIONS)) expect(readCount(JSON.stringify(['layer', id])), id).not.toBeNull();
    for (const { id } of LAYER_PRESETS) expect(readCount(JSON.stringify(['preset', id])), id).not.toBeNull();
    for (const { slug } of FEATURED_PLACES) expect(readCount(JSON.stringify(['place', slug])), slug).not.toBeNull();
  });
});
