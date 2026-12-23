import React, { useEffect, useRef, useState } from 'react';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import FastRewindRounded from '@mui/icons-material/FastRewindRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import SkipNextRounded from '@mui/icons-material/SkipNextRounded';
import MusicSolarSystem from '../components/MusicSolarSystem';
import { usePhoneBack } from '../components/deviceSettings';
import bundledPlaylists from '../data/musicPlaylists';
import { MUSIC_PLAYLISTS_UPDATED } from '../lib/musicPlaylists';
import { supabase } from '../lib/supabaseClient';
import './Music.css';

const APPLE_MUSIC_PROFILE_URL = 'https://music.apple.com/profile/_ajt3_';
const bundledMobilePlaylists = [...bundledPlaylists];
const bundledByKey = new Map(bundledPlaylists.map((playlist) => [playlist.key, playlist]));

function swapMobilePlaylists(firstKey, secondKey) {
  const firstIndex = bundledMobilePlaylists.findIndex((playlist) => playlist.key === firstKey);
  const secondIndex = bundledMobilePlaylists.findIndex((playlist) => playlist.key === secondKey);

  if (firstIndex !== -1 && secondIndex !== -1) {
    [bundledMobilePlaylists[firstIndex], bundledMobilePlaylists[secondIndex]] =
      [bundledMobilePlaylists[secondIndex], bundledMobilePlaylists[firstIndex]];
  }
}

swapMobilePlaylists('thug', 'hm');
swapMobilePlaylists('funk', 'jermaine');
swapMobilePlaylists('baby', 'workout');

function MusicPlaylistPlayer({ playlist, id, titleId, titleRef, showMore = false, desktop = false }) {
  const playlistUrl = playlist.url || playlist.src.replace('embed.music.apple.com', 'music.apple.com');

  return (
    <aside id={id} className="music-player" aria-label="Apple Music playlist preview"
      style={{ '--playlist-color': playlist.color }}>
      <a className="music-player__link" href={playlistUrl} target="_blank" rel="noopener noreferrer"
        aria-label={`Open ${playlist.title} playlist in Apple Music (opens in a new tab)`}>
        <div key={playlist.key} className="music-player__preview">
          {playlist.artwork && <img className="music-player__artwork" src={playlist.artwork} alt={`${playlist.title} cover`}
            onError={(event) => { event.currentTarget.hidden = true; }} />}
          {desktop && <span className="music-player__eyebrow">Playlist preview <OpenInNewRounded aria-hidden="true" /></span>}
          <h2 id={titleId} ref={titleRef} tabIndex={titleRef ? -1 : undefined}
            className="music-player__title" aria-live="polite">{playlist.title}</h2>
          {!desktop && (
            <div className="music-player__controls" aria-hidden="true">
              <span className="music-player__control"><FastRewindRounded /></span>
              <span className="music-player__control music-player__control--play"><PlayArrowRounded /></span>
              <span className="music-player__control"><SkipNextRounded /></span>
            </div>
          )}
          <ol className="music-player__tracks" aria-label={`${playlist.title} song preview`}>
            {playlist.tracks.map((track, index) => (
              <li key={`${track.id}-${index}`}>
                <span className="music-player__track-number" aria-hidden="true">{index + 1}</span>
                <span className="music-player__track-info">
                  <span>{track.title}</span><small>{track.artist}</small>
                </span>
                <span className="music-player__duration">{track.duration}</span>
              </li>
            ))}
          </ol>
          {showMore && (playlist.has_more_tracks ?? playlist.tracks.length === 15) && (
            <span className="music-player__more">+ more on Apple Music &rarr;</span>
          )}
        </div>
      </a>
    </aside>
  );
}

function Music() {
  const [livePlaylists, setLivePlaylists] = useState(null);
  const [loadStatus, setLoadStatus] = useState(supabase ? 'loading' : 'bundled');
  const [selectedKey, setSelectedKey] = useState(null);
  const [mobilePlaylistOpen, setMobilePlaylistOpen] = useState(false);
  const mobileTitleRef = useRef(null);
  const mobileSelectionRef = useRef(null);
  const mobileLibraryRef = useRef(null);
  const mobileScrollRef = useRef(0);
  const musicPlaylists = livePlaylists ?? (loadStatus === 'bundled' ? bundledPlaylists : []);
  const mobileMusicPlaylists = livePlaylists ?? (loadStatus === 'bundled' ? bundledMobilePlaylists : []);
  const current = musicPlaylists.find((playlist) => playlist.key === selectedKey) || musicPlaylists[0];
  const mobileDetailOpen = mobilePlaylistOpen && current?.key === selectedKey;

  useEffect(() => {
    if (!supabase) return undefined;
    let request;
    async function refresh() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const { data, error } = await supabase.from('ajt3_music_playlists')
          .select('key,url,title,artwork,color,size,tracks,has_more_tracks,position')
          .order('position').order('key').abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error?.code === 'PGRST205' || error?.code === '42P01') {
          setLoadStatus('bundled');
          return;
        }
        if (error || !Array.isArray(data)) throw new Error('Playlists unavailable');
        setLivePlaylists(data.map((playlist) => {
          if (playlist.tracks !== null) return playlist;
          const tracks = bundledByKey.get(playlist.key)?.tracks || [];
          return { ...playlist, tracks, has_more_tracks: tracks.length === 15 };
        }));
        setLoadStatus('ready');
      } catch {
        if (!controller.signal.aborted) setLoadStatus('error');
      }
    }
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener(MUSIC_PLAYLISTS_UPDATED, refresh);
    return () => {
      request?.abort();
      window.removeEventListener('focus', refresh);
      window.removeEventListener(MUSIC_PLAYLISTS_UPDATED, refresh);
    };
  }, []);

  useEffect(() => {
    if (mobileDetailOpen) {
      mobileTitleRef.current?.focus({ preventScroll: true });
    } else if (mobileLibraryRef.current && mobileSelectionRef.current?.isConnected) {
      mobileLibraryRef.current.scrollTop = mobileScrollRef.current;
      mobileSelectionRef.current.focus({ preventScroll: true });
    }
  }, [mobileDetailOpen]);

  usePhoneBack(() => setMobilePlaylistOpen(false), mobileDetailOpen, 'Music');

  if (!current) {
    return (
      <main className="music-page app-view" aria-label="Music">
        <div className="music-page__status">
          <h1>Music</h1>
          <p role="status">{loadStatus === 'loading' ? 'Loading playlists...' : loadStatus === 'error' ? 'Playlists are temporarily unavailable.' : 'No playlists are published yet.'}</p>
          <a className="music-profile-link" href={APPLE_MUSIC_PROFILE_URL} target="_blank" rel="noopener noreferrer">View AJT3 on Apple Music <OpenInNewRounded aria-hidden="true" /></a>
        </div>
      </main>
    );
  }

  return (
    <main className="music-page app-view" aria-label="Music">
      <section className="music-mobile" aria-label="Music library">
        <div className="music-mobile__library" ref={mobileLibraryRef} hidden={mobileDetailOpen}>
          <header className="music-mobile__header">
            <p className="music-mobile__eyebrow">THE COLLECTION / {musicPlaylists.length} PLAYLISTS</p>
            <h1>Your next listen.</h1>
            <p className="music-mobile__intro">Pick a playlist. Find your mood.</p>
            <a className="music-profile-link" href={APPLE_MUSIC_PROFILE_URL} target="_blank"
              rel="noopener noreferrer" aria-label="View AJT3 on Apple Music (opens in a new tab)">
              View AJT3 on Apple Music <OpenInNewRounded aria-hidden="true" />
            </a>
          </header>
          <ul className="music-mobile__grid">
            {mobileMusicPlaylists.map((playlist) => (
              <li key={playlist.key}>
                <button type="button" className="music-mobile__playlist"
                  aria-label={`Browse ${playlist.title} playlist`}
                  onClick={(event) => {
                    mobileSelectionRef.current = event.currentTarget;
                    mobileScrollRef.current = mobileLibraryRef.current.scrollTop;
                    setSelectedKey(playlist.key);
                    setMobilePlaylistOpen(true);
                  }}>
                  <span className="music-mobile__cover" style={{ '--playlist-color': playlist.color }}>
                    <span aria-hidden="true">{playlist.title.slice(0, 1)}</span>
                    {playlist.artwork && <img src={playlist.artwork} alt="" loading="lazy" decoding="async"
                      onError={(event) => { event.currentTarget.hidden = true; }} />}
                  </span>
                  <strong>{playlist.title}</strong>
                  <span className="music-mobile__playlist-label">View playlist <span aria-hidden="true">&rarr;</span></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        {mobileDetailOpen && (
          <section className="music-mobile__detail" aria-labelledby="music-mobile-title">
            <div className="music-mobile__navigation">
              <button type="button" className="music-mobile__back" onClick={() => setMobilePlaylistOpen(false)}>
                <ArrowBackRounded aria-hidden="true" /> All playlists
              </button>
            </div>
            <MusicPlaylistPlayer playlist={current} titleId="music-mobile-title" titleRef={mobileTitleRef}
              showMore />
          </section>
        )}
      </section>
      <section className="music-experience" aria-label="Music library">
        <MusicSolarSystem playlists={musicPlaylists} selectedKey={current.key} onSelect={setSelectedKey}
          profileUrl={APPLE_MUSIC_PROFILE_URL} />
        <MusicPlaylistPlayer id="music-playlist-player" playlist={current} desktop />
      </section>
    </main>
  );
}

export default Music;
