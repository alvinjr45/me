import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createDeveloperToken, fetchPlaylist, parsePlaylistUrl } from './apple.ts';

const table = 'ajt3_music_playlists';
const adminColumns = 'key, storefront, apple_id, url, title, is_published, synced_at';
type Database = ReturnType<typeof createClient>;
type PlaylistRow = { key: string; storefront: string; apple_id: string; title: string };

function requiredEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error('Missing ' + name + '.');
  return value;
}

function developerToken() {
  return createDeveloperToken(requiredEnv('APPLE_MUSIC_TEAM_ID'), requiredEnv('APPLE_MUSIC_KEY_ID'), requiredEnv('APPLE_MUSIC_PRIVATE_KEY'));
}

async function listPlaylists(db: Database) {
  const { data, error } = await db.from(table).select(adminColumns).order('position').order('key');
  if (error) throw new Error('Unable to read the playlist collection.');
  return data;
}

async function syncPlaylists(db: Database, playlists: PlaylistRow[]) {
  if (!playlists.length) return [];
  let token;
  try {
    token = await developerToken();
  } catch {
    throw new Error('Apple Music credentials are missing or invalid. Check the Edge Function secrets.');
  }

  const syncedAt = new Date().toISOString();
  const results = [];
  const batchSize = 3;
  for (let offset = 0; offset < playlists.length; offset += batchSize) {
    if (offset > 0) await new Promise((resolve) => setTimeout(resolve, 1200));
    results.push(...await Promise.all(playlists.slice(offset, offset + batchSize).map(async (playlist) => {
      try {
        const snapshot = await fetchPlaylist(playlist.storefront, playlist.apple_id, token);
        const { error } = await db.from(table).update({ ...snapshot, synced_at: syncedAt })
          .eq('key', playlist.key).or('synced_at.is.null,synced_at.lt.' + syncedAt);
        if (error) throw new Error('Unable to save playlist metadata.');
        return { key: playlist.key, title: playlist.title, ok: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Playlist refresh failed.';
        return { key: playlist.key, title: playlist.title, ok: false, error: message };
      }
    })));
  }
  return results;
}

Deno.serve(async (request) => {
  const origins = (Deno.env.get('ADMIN_CORS_ORIGINS') || Deno.env.get('ADMIN_CORS_ORIGIN') || '*')
    .split(',').map((item) => item.trim());
  const origin = request.headers.get('origin') || '';
  const headers = {
    'Access-Control-Allow-Origin': origins.includes('*') ? '*' : origins.includes(origin) ? origin : origins[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-admin-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Vary: 'Origin'
  };
  const respond = (payload: unknown, status = 200) => new Response(JSON.stringify(payload), { status, headers });
  if (request.method === 'OPTIONS') return respond({});
  if (request.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405);

  const adminSecret = Deno.env.get('ADMIN_POST_SECRET');
  const cronSecret = Deno.env.get('MUSIC_SYNC_SECRET');
  const isAdmin = Boolean(adminSecret && request.headers.get('x-admin-secret') === adminSecret);
  const isScheduled = Boolean(cronSecret && request.headers.get('x-music-sync-secret') === cronSecret);
  if (!isAdmin && !isScheduled) return respond({ error: 'Unauthorized.' }, 401);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return respond({ error: 'Invalid request.' }, 400);
  if (!isAdmin && (body.action !== 'sync' || body.key !== undefined)) return respond({ error: 'Unauthorized.' }, 401);

  try {
    const db = createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'));
    if (body.action === 'add') {
      const playlist = parsePlaylistUrl(body.url);
      if (!playlist) return respond({ error: 'Enter a shared Apple Music playlist URL.' }, 400);
      const snapshot = await fetchPlaylist(playlist.storefront, playlist.apple_id, await developerToken());
      const { error } = await db.from(table).insert({
        key: crypto.randomUUID(), ...playlist, ...snapshot, synced_at: new Date().toISOString()
      });
      if (error?.code === '23505') return respond({ error: 'This playlist is already in the collection.' }, 409);
      if (error) throw new Error('Unable to add the playlist.');
    } else if (body.action === 'visibility') {
      if (typeof body.key !== 'string' || typeof body.published !== 'boolean') {
        return respond({ error: 'Select a playlist and its visibility.' }, 400);
      }
      const { error } = await db.from(table).update({ is_published: body.published }).eq('key', body.key)
        .select('key').single();
      if (error) throw new Error('Unable to update playlist visibility.');
    } else if (body.action === 'move') {
      if (typeof body.key !== 'string' || ![-1, 1].includes(body.direction)) {
        return respond({ error: 'Select a playlist and direction.' }, 400);
      }
      const { error } = await db.rpc('move_ajt3_music_playlist', { playlist_key: body.key, direction: body.direction });
      if (error) throw new Error('Unable to move the playlist.');
    } else if (body.action === 'sync') {
      const playlists = await listPlaylists(db);
      const selected = body.key === undefined ? playlists : playlists.filter((playlist) => playlist.key === body.key);
      if (body.key !== undefined && !selected.length) return respond({ error: 'Playlist not found.' }, 404);
      const results = await syncPlaylists(db, selected);
      if (!isAdmin) return respond({ results }, results.some((item) => !item.ok) ? 502 : 200);
      return respond({ playlists: await listPlaylists(db), results });
    } else if (body.action !== 'list') {
      return respond({ error: 'Unknown playlist action.' }, 400);
    }

    return respond({ playlists: await listPlaylists(db) });
  } catch (error) {
    return respond({ error: error instanceof Error ? error.message : 'Music playlist service is unavailable.' }, 503);
  }
});
