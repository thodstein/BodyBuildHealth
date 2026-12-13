/**
 * update-asset.ts — резолвер ссылки на ассет GitHub Release для APK-апдейтера.
 *
 * Зачем: `github.com/<repo>/releases/download/...` в ряде сетей (в т.ч. РФ)
 * недоступен по 443, хотя `api.github.com` отвечает. GitHub API умеет отдать
 * ассет: `GET /releases/assets/{id}` с `Accept: application/octet-stream`
 * отвечает 302 на подписанный `release-assets.githubusercontent.com` (живёт ~1 ч).
 * Браузерный fetch не может прочитать Location при redirect: 'manual', поэтому
 * резолвим на сервере: GET /api/update-asset?url=<browser_download_url> →
 * { ok, url }.
 *
 * Безопасность: принимаем только URL вида
 * https://github.com/thodstein/BodyBuildHealth/releases/download/<tag>/<name>
 * и только известные имена ассетов — наружу ходим лишь к GitHub, без SSRF.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';

const OWNER = 'thodstein';
const REPO = 'BodyBuildHealth';
const REPO_SLUG = `${OWNER}/${REPO}`;
const DOWNLOAD_PREFIX = `/${OWNER}/${REPO}/releases/download/`;
/** Имена, которые публикует android-apk.yml. */
const ASSET_NAME_RE =
  /^(app-(release|debug)\.apk|web-bundle-[A-Za-z0-9._-]+\.zip|HealthEngine-[A-Za-z0-9._-]+-ios[^/]*\.ipa)$/;

function setCors(res: VercelResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function ghHeaders(accept: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    'User-Agent': 'health-engine-updater',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  // Необязательный токен поднимает лимит 60/час; резолвер кэшируется на CDN.
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

interface ReleaseAsset {
  id?: number;
  name?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  setCors(res);

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method_not_allowed' });

  const wantRedirect = String(req.query.redirect || '') === '1';
  const raw = String(req.query.url || '').trim();
  const queryTag = String(req.query.tag || '').trim();
  const queryName = String(req.query.name || '').trim();

  let tag = '';
  let name = '';

  if (raw) {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return res.status(400).json({ ok: false, error: 'bad_url' });
    }

    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 'github.com' ||
      !parsed.pathname.startsWith(DOWNLOAD_PREFIX)
    ) {
      return res.status(400).json({ ok: false, error: 'bad_url' });
    }

    const rest = parsed.pathname.slice(DOWNLOAD_PREFIX.length);
    const slash = rest.indexOf('/');
    tag = slash > 0 ? decodeURIComponent(rest.slice(0, slash)) : '';
    name = slash > 0 ? decodeURIComponent(rest.slice(slash + 1)) : '';
  } else {
    // Короткая форма для ручной установки: ?tag=v3.0.33&name=app-release.apk
    tag = queryTag;
    name = queryName;
  }

  if (!tag || !name || !ASSET_NAME_RE.test(name)) {
    return res.status(400).json({ ok: false, error: 'bad_asset' });
  }

  try {
    const releaseRes = await fetch(
      `https://api.github.com/repos/${REPO_SLUG}/releases/tags/${encodeURIComponent(tag)}`,
      { headers: ghHeaders('application/vnd.github+json') },
    );
    if (!releaseRes.ok) {
      return res.status(releaseRes.status === 404 ? 404 : 502).json({ ok: false, error: 'release_lookup_failed' });
    }
    const release = (await releaseRes.json()) as { assets?: ReleaseAsset[] };
    const asset = Array.isArray(release.assets) ? release.assets.find((a) => a && a.name === name) : null;
    if (!asset || typeof asset.id !== 'number') {
      return res.status(404).json({ ok: false, error: 'asset_not_found' });
    }

    const assetRes = await fetch(`https://api.github.com/repos/${REPO_SLUG}/releases/assets/${asset.id}`, {
      headers: ghHeaders('application/octet-stream'),
      redirect: 'manual',
    });
    const location = assetRes.headers.get('location');
    if (!location) {
      return res.status(502).json({ ok: false, error: 'no_redirect' });
    }

    // Подписанная CDN-ссылка живёт ~1 час: 10 минут кэша CDN безопасны
    // и снимают лимит GitHub API (60/час на IP).
    if (wantRedirect) {
      res.setHeader('Cache-Control', 'no-store');
      return res.redirect(302, location);
    }
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=60');
    return res.status(200).json({ ok: true, tag, name, url: location });
  } catch {
    return res.status(502).json({ ok: false, error: 'github_unreachable' });
  }
}
