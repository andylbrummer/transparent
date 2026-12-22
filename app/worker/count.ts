/**
 * POST /app/count: one use of one part of the site (src/usage.ts), written to Workers Analytics Engine as the event and
 * its word. Public and unauthenticated, as the page that calls it is, so it takes only what that page can send: a body
 * of MAX_BODY bytes at most, from the site's own origin, naming a known event and a word shaped like one of the site's
 * ids, and so many a minute from one address (wrangler.jsonc). The address is used for that limit and never written.
 * What comes back says nothing but the status.
 */

import { MAX_USAGE_DETAIL, USAGE_DETAIL, USAGE_EVENTS, type UsageEvent } from '../src/usage';

export const COUNT_PATH = '/app/count';
export const MAX_BODY = 120;

export interface CountEnv {
  readonly USAGE: { writeDataPoint(point: { indexes: string[]; blobs: string[] }): void };
  readonly COUNT_LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

/** The event and word of a body, or null for anything else. */
export function readCount(body: string): readonly [UsageEvent, string] | null {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [event, detail] = value as unknown[];
  if (typeof detail !== 'string' || detail.length > MAX_USAGE_DETAIL || !USAGE_DETAIL.test(detail)) return null;
  const known = USAGE_EVENTS.find((name) => name === event);
  return known ? [known, detail] : null;
}

export async function countUse(request: Request, env: CountEnv): Promise<Response> {
  const answer = (status: number): Response => new Response(null, { status, headers: { 'cache-control': 'no-store' } });
  if (request.headers.get('origin') !== new URL(request.url).origin) return answer(403);
  // The runtime holds a body to its content-length, so a body that names none, or a long one, is never read.
  const length = Number(request.headers.get('content-length') ?? NaN);
  if (!(length > 0 && length <= MAX_BODY)) return answer(413);
  const { success } = await env.COUNT_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'none' });
  if (!success) return answer(429);
  const count = readCount(await request.text());
  if (count === null) return answer(400);
  env.USAGE.writeDataPoint({ indexes: [count[0]], blobs: [...count] });
  return answer(204);
}
