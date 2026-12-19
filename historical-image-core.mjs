// Shared image adapter. No network requests until the caller explicitly loads a source.
export function allowedUrl(value, hosts) {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && hosts.includes(u.hostname) ? u.href : null; } catch { return null; }
}
export function canPublish(s) {
  return s?.review?.image === true && s?.review?.rights === true && s?.review?.content === true && s?.studentVisible === true;
}
export function extractImages(manifest, hosts) {
  const v2 = manifest?.sequences?.[0]?.canvases;
  const v3 = manifest?.items;
  const bodies = Array.isArray(v2) ? v2.flatMap(c => (c.images ?? []).map(a => a.resource)) : Array.isArray(v3) ? v3.flatMap(c => (c.items ?? []).flatMap(p => (p.items ?? []).map(a => a.body))) : [];
  return [...new Set(bodies.flatMap(b => Array.isArray(b) ? b : [b]).map(b => allowedUrl(b?.id ?? b?.['@id'], hosts)).filter(Boolean))];
}
export async function loadImages(source, fetcher = fetch) {
  if (!source?.manifestUrl) return [];
  const url = allowedUrl(source.manifestUrl, source.allowedHosts);
  if (!url) throw Error('Unapproved manifest URL');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetcher(url, {signal:controller.signal, credentials:'omit', redirect:'error'});
    if (!response.ok) throw Error('HTTP '+response.status);
    return extractImages(await response.json(), source.allowedHosts);
  } finally { clearTimeout(timer); }
}
