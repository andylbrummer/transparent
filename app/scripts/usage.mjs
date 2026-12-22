/**
 * Prints which parts of the site were used (src/usage.ts), from Workers Analytics Engine:
 *
 *   beaglectl secret run CLOUDFLARE_API_TOKEN -- npm run usage [-- <days>]
 *
 * The token needs Account Analytics Read. Counts are estimates where Analytics Engine sampled: each row says how many it
 * stands for. It keeps three months.
 */

const days = Number(process.argv[2] ?? 7);
if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error('usage: npm run usage -- <days, 1 to 90>');
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) throw new Error('CLOUDFLARE_API_TOKEN is not set: run this through beaglectl secret run');

async function cloudflare(path, init) {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`${path.replace(/[0-9a-f]{32}/, '<account>')}: HTTP ${response.status}`);
  return response.json();
}

const { result: accounts } = await cloudflare('/accounts');
if (accounts.length !== 1) throw new Error(`the token sees ${accounts.length} accounts, not one`);
const { data } = await cloudflare(`/accounts/${accounts[0].id}/analytics_engine/sql`, {
  method: 'POST',
  body: `SELECT blob1 AS event, blob2 AS detail, SUM(_sample_interval) AS uses FROM transparent_usage
    WHERE timestamp > NOW() - INTERVAL '${days}' DAY GROUP BY event, detail ORDER BY event, uses DESC FORMAT JSON`,
});
if (data.length === 0) console.log(`Nothing counted in the last ${days} days.`);
for (const { event, detail, uses } of data) console.log(`${event.padEnd(14)}${String(uses).padStart(8)}  ${detail}`);
