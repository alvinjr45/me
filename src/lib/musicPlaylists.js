import { getSupabaseFunctionHeaders, readResponsePayload } from './adminPostEditor';

export const MUSIC_PLAYLISTS_UPDATED = 'ajt3-music-playlists-updated';

export async function requestMusicPlaylists(secret, payload, { signal } = {}) {
  const baseUrl = process.env.REACT_APP_SUPABASE_URL;
  if (!baseUrl || !secret) throw new Error('Sign in before managing Music playlists.');

  const response = await fetch(baseUrl + '/functions/v1/admin-music-playlists', {
    method: 'POST',
    headers: { ...getSupabaseFunctionHeaders({ json: true }), 'x-admin-secret': secret },
    body: JSON.stringify(payload),
    signal
  });
  const { data } = await readResponsePayload(response);
  if (!response.ok) throw new Error(data?.error || 'Music playlists are unavailable. Check that the migration and function are deployed.');
  if (!Array.isArray(data?.playlists)) throw new Error('The playlist service returned an invalid collection.');
  return data;
}
