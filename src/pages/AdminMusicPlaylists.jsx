import React, { useEffect, useState } from 'react';
import { MUSIC_PLAYLISTS_UPDATED, requestMusicPlaylists } from '../lib/musicPlaylists';
import './Admin.css';

export default function AdminMusicPlaylists({ secret, busy, onBusy }) {
  const [playlists, setPlaylists] = useState([]);
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [message, setMessage] = useState(null);
  const [failed, setFailed] = useState([]);

  useEffect(() => {
    const controller = new AbortController();
    requestMusicPlaylists(secret, { action: 'list' }, { signal: controller.signal }).then(({ playlists: rows }) => {
      if (!controller.signal.aborted) setPlaylists(rows);
    }).catch((error) => {
      if (!controller.signal.aborted) setMessage({ error: true, text: error.message });
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [secret, reload]);

  async function change(payload, success) {
    if (busy || loading) return;
    onBusy(true);
    setMessage({ text: payload.action === 'sync' ? 'Refreshing playlists...' : 'Saving playlist changes...' });
    setFailed([]);

    try {
      const result = await requestMusicPlaylists(secret, payload);
      setPlaylists(result.playlists);
      if (payload.action === 'add') setUrl('');
      if (payload.action === 'sync') {
        const completed = result.results?.filter((item) => item.ok).length ?? 0;
        const errors = result.results?.filter((item) => !item.ok) ?? [];
        setFailed(errors);
        setMessage({ error: Boolean(errors.length), text: 'Refreshed ' + completed + ' of ' + (completed + errors.length) + ' playlists.' });
      } else {
        setMessage({ text: success });
      }
      window.dispatchEvent(new Event(MUSIC_PLAYLISTS_UPDATED));
    } catch (error) {
      setMessage({ error: true, text: error.message });
    } finally {
      onBusy(false);
    }
  }

  return (
    <section className="admin-page admin-page--mission-control mission-control__music" aria-labelledby="admin-music-title">
      <header className="admin-music__heading">
        <div><h1 id="admin-music-title">Music</h1><p>Choose which shared Apple Music playlists appear on the site.</p></div>
        <button type="button" disabled={busy || loading || !playlists.length} onClick={() => change({ action: 'sync' })}>Sync now</button>
      </header>

      <form className="admin-music__add" onSubmit={(event) => {
        event.preventDefault();
        change({ action: 'add', url: url.trim() }, 'Playlist added. Show it when you are ready.');
      }}>
        <label>Shared Apple Music playlist URL
          <input type="url" required maxLength={2048} value={url} onChange={(event) => setUrl(event.target.value)} disabled={busy || loading} />
        </label>
        <button type="submit" disabled={busy || loading || !url.trim()}>Add playlist</button>
      </form>

      {loading && <p role="status">Loading playlists...</p>}
      {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      {failed.length > 0 && (
        <ul className="admin-music__errors">
          {failed.map((item) => <li key={item.key}>{item.title}: {item.error}</li>)}
        </ul>
      )}
      {!loading && !playlists.length && message?.error && (
        <button type="button" disabled={busy} onClick={() => {
          setMessage(null);
          setLoading(true);
          setReload((value) => value + 1);
        }}>Retry loading playlists</button>
      )}

      <ol className="admin-music__list" aria-label="Playlist display order">
        {playlists.map((playlist, index) => (
          <li key={playlist.key}>
            <div>
              <a href={playlist.url} target="_blank" rel="noopener noreferrer">{playlist.title}</a>
              <span>{playlist.is_published ? 'Published' : 'Hidden'}</span>
              <span>{playlist.synced_at ? <>Last synced <time dateTime={playlist.synced_at}>{new Date(playlist.synced_at).toLocaleString()}</time></> : 'Awaiting first sync'}</span>
            </div>
            <div className="admin-music__actions">
              <button type="button" aria-label={'Move ' + playlist.title + ' up'} disabled={busy || index === 0} onClick={() => change({ action: 'move', key: playlist.key, direction: -1 }, 'Playlist moved.')}>Up</button>
              <button type="button" aria-label={'Move ' + playlist.title + ' down'} disabled={busy || index === playlists.length - 1} onClick={() => change({ action: 'move', key: playlist.key, direction: 1 }, 'Playlist moved.')}>Down</button>
              <button type="button" aria-label={'Sync ' + playlist.title} disabled={busy} onClick={() => change({ action: 'sync', key: playlist.key })}>Sync</button>
              <button type="button" aria-label={(playlist.is_published ? 'Hide ' : 'Show ') + playlist.title} disabled={busy}
                onClick={() => change({ action: 'visibility', key: playlist.key, published: !playlist.is_published }, playlist.is_published ? 'Playlist hidden.' : 'Playlist published.')}>
                {playlist.is_published ? 'Hide' : 'Show'}
              </button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
