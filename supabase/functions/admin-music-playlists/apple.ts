const appleMusicApi = 'https://api.music.apple.com';

export function parsePlaylistUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || !['music.apple.com', 'embed.music.apple.com'].includes(url.host)
      || url.username || url.password) return null;
    const match = url.pathname.match(/^\/([a-z]{2})\/playlist\/(?:[^/]+\/)?(pl\.[a-zA-Z0-9.-]+)\/?$/);
    if (!match) return null;
    return { storefront: match[1], apple_id: match[2], url: 'https://music.apple.com' + url.pathname };
  } catch {
    return null;
  }
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function createDeveloperToken(teamId: string, keyId: string, pem: string) {
  const pkcs8 = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\\n|\s/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8', Uint8Array.from(atob(pkcs8), (char) => char.charCodeAt(0)),
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']
  );
  const encoder = new TextEncoder();
  const encode = (value: Record<string, string | number>) => base64url(encoder.encode(JSON.stringify(value)));
  const iat = Math.floor(Date.now() / 1000);
  const claims = encode({ alg: 'ES256', kid: keyId }) + '.' + encode({ iss: teamId, iat, exp: iat + 600 });
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(claims));
  return claims + '.' + base64url(new Uint8Array(signature));
}

type AppleTrack = {
  id: string;
  attributes?: { name?: string; artistName?: string; durationInMillis?: number };
};

function trackDuration(milliseconds?: number) {
  if (typeof milliseconds !== 'number' || !Number.isFinite(milliseconds) || milliseconds < 0) return '';
  const seconds = Math.floor(milliseconds / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export async function fetchPlaylist(storefront: string, appleId: string, token: string) {
  const path = '/v1/catalog/' + storefront + '/playlists/' + encodeURIComponent(appleId);
  const fetchApple = (suffix: string) => fetch(appleMusicApi + path + suffix, {
    headers: { Authorization: 'Bearer ' + token },
    redirect: 'error',
    signal: AbortSignal.timeout(8000)
  });
  let response = await fetchApple('?include=tracks');
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after'));
    const seconds = retryAfter > 0 ? retryAfter : 2;
    if (seconds <= 8) {
      await response.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      response = await fetchApple('?include=tracks');
    }
  }
  if (!response.ok) throw new Error('Apple Music returned HTTP ' + response.status + '.');

  const { data } = await response.json();
  const playlist = data?.[0];
  const title = playlist?.attributes?.name;
  let trackList = playlist?.relationships?.tracks;
  if (playlist?.id !== appleId || typeof title !== 'string' || !title.trim() || !Array.isArray(trackList?.data)) {
    throw new Error('Apple Music returned an incomplete playlist.');
  }

  const previewSize = 15;
  if (trackList.data.length < previewSize && trackList.next) {
    const tracksResponse = await fetchApple('/tracks?limit=15');
    if (!tracksResponse.ok) throw new Error('Apple Music returned HTTP ' + tracksResponse.status + ' for tracks.');
    trackList = await tracksResponse.json();
    if (!Array.isArray(trackList?.data) || (trackList.data.length < previewSize && trackList.next)) {
      throw new Error('Apple Music returned an incomplete track preview.');
    }
  }

  const tracks = (trackList.data as AppleTrack[]).slice(0, previewSize).map((track) => ({
    id: track.id,
    title: track.attributes?.name,
    artist: track.attributes?.artistName || '',
    duration: trackDuration(track.attributes?.durationInMillis)
  }));
  if (tracks.some((track) => !track.id || !track.title)) {
    throw new Error('Apple Music returned an incomplete track.');
  }

  const art = playlist.attributes.artwork?.url;
  const artwork = typeof art === 'string' && /^https:\/\/[a-z0-9.-]+\.mzstatic\.com\//i.test(art)
    ? art.replaceAll('{w}', '400').replaceAll('{h}', '400')
    : undefined;

  return { title, ...(artwork && { artwork }), tracks, has_more_tracks: trackList.data.length > previewSize || Boolean(trackList.next) };
}
