export function readParams(search = window.location.search) {
  const query = new URLSearchParams(search);
  const ratio = query.get('ratio') === '16:9' ? '16:9' : '9:16';
  const rawTime = query.get('t')?.trim();
  const rawSeed = query.get('seed')?.trim();
  return {
    ratio,
    record: query.get('record') === '1',
    live: query.get('live') === '1',
    t: rawTime && Number.isFinite(Number(rawTime)) ? Math.max(0, Number(rawTime)) : null,
    name: query.get('name') ?? '',
    text: query.get('text') ?? '',
    seed: rawSeed && Number.isFinite(Number(rawSeed)) ? Number(rawSeed) : 2026,
    debug: query.get('debug') === '1',
  };
}

export function assetUrl(path) {
  const root = document.querySelector('meta[name="asset-root"]')?.content ?? './';
  return new URL(path, new URL(root, document.baseURI)).href;
}
