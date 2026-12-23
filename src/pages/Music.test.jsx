import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import Music from './Music';
import { supabase } from '../lib/supabaseClient';

jest.mock('../lib/supabaseClient', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../lib/musicPlaylists', () => ({ MUSIC_PLAYLISTS_UPDATED: 'ajt3-music-playlists-updated' }));

const savedMatchMedia = window.matchMedia;
const savedResizeObserver = window.ResizeObserver;
const savedIntersectionObserver = window.IntersectionObserver;
const playlists = Array.from({ length: 24 }, (_, index) => ({
  key: `playlist-${index}`, title: `Mix ${index + 1}`, tracks: [],
  url: `https://music.apple.com/us/playlist/mix-${index}`
}));

beforeEach(() => {
  window.matchMedia = jest.fn(() => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }));
  window.ResizeObserver = jest.fn(() => ({
    observe: (stage) => Object.defineProperties(stage, {
      clientWidth: { value: 488 }, clientHeight: { value: 318 }
    }),
    disconnect: jest.fn()
  }));
  window.IntersectionObserver = jest.fn((callback) => ({
    observe: () => callback([{ isIntersecting: true }]), disconnect: jest.fn()
  }));
});

afterEach(() => {
  window.matchMedia = savedMatchMedia;
  window.ResizeObserver = savedResizeObserver;
  window.IntersectionObserver = savedIntersectionObserver;
  jest.useRealTimers();
});

function playlistResponse(data, error) {
  const query = {
    select: jest.fn(() => query),
    order: jest.fn(() => query),
    abortSignal: jest.fn(async () => ({ data, error }))
  };
  supabase.from.mockReturnValue(query);
}

test('shows the synced preview from the public collection', async () => {
  playlistResponse([{
    key: 'michael', title: 'Michael', url: 'https://music.apple.com/us/playlist/michael/pl.u-YGB2FD2PrGE',
    tracks: [{ id: 'added-track', title: 'Newly synced track', artist: 'Michael Jackson', duration: '3:12' }]
  }]);
  render(<Music />);
  expect(await screen.findAllByText('Newly synced track')).toHaveLength(1);
  expect(supabase.from).toHaveBeenCalledWith('ajt3_music_playlists');
});

test('keeps a deliberately empty published collection empty', async () => {
  playlistResponse([]);
  render(<Music />);
  expect(await screen.findByText('No playlists are published yet.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Browse Michael playlist' })).not.toBeInTheDocument();
});

test('uses bundled playlists before the database migration is applied', async () => {
  playlistResponse(null, { code: 'PGRST205' });
  render(<Music />);
  expect(await screen.findByRole('button', { name: 'Browse Michael playlist' })).toBeInTheDocument();
});

test('keeps all playlists in orbit and shows one label while inspecting or selecting', async () => {
  playlistResponse(playlists);
  render(<Music />);
  const stage = within(await screen.findByRole('group', { name: 'Playlist planets' }));
  const planets = stage.getAllByRole('button');
  expect(planets).toHaveLength(24);
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Pause orbits' })).not.toBeInTheDocument();
  expect(new Set(planets.map((planet) => planet.style.transform)).size).toBe(24);
  expect(stage.getAllByText(/^Mix /)).toHaveLength(1);
  fireEvent.pointerOver(planets[7]);
  expect(stage.getByText('Mix 8')).toBeInTheDocument();
  expect(planets[0]).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(planets[7]);
  fireEvent.pointerOut(planets[7]);
  expect(screen.getByRole('heading', { name: 'Mix 8' })).toBeInTheDocument();
  fireEvent.click(planets[23]);
  expect(planets[23]).toHaveAttribute('aria-pressed', 'true');
  expect(stage.getByText('Mix 24')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Open Mix 24 playlist in Apple Music/ })).toHaveAttribute('href', playlists[23].url);
});

test('keeps the preview open over its cover and selects the playlist when the cover is clicked', async () => {
  jest.useFakeTimers();
  const artwork = '/covers/mix-2.jpg';
  playlistResponse([playlists[0], { ...playlists[1], artwork }]);
  render(<Music />);
  const stage = await screen.findByRole('group', { name: 'Playlist planets' });
  const [planet, other] = within(stage).getAllByRole('button');
  fireEvent.pointerOver(stage);
  const initial = planet.style.transform;
  act(() => jest.advanceTimersByTime(100));
  const moving = planet.style.transform;
  expect(moving).not.toBe(initial);

  const position = other.style.transform;
  fireEvent.pointerOver(other);
  const cover = within(other).getByAltText('');
  expect(cover).toHaveAttribute('src', artwork);
  expect(other.style.transform).toBe(position);
  expect(other).toHaveAttribute('data-preview', 'true');
  expect(planet).toHaveAttribute('aria-pressed', 'true');
  fireEvent(other, new MouseEvent('pointerout', { bubbles: true, relatedTarget: cover }));
  fireEvent(cover, new MouseEvent('pointerover', { bubbles: true, relatedTarget: other }));
  act(() => jest.advanceTimersByTime(100));
  expect(cover).toBeInTheDocument();
  expect(planet.style.transform).toBe(moving);

  fireEvent.click(cover);
  expect(other).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('heading', { name: 'Mix 2' })).toBeInTheDocument();
  expect(cover).toBeInTheDocument();
  fireEvent.pointerOut(cover, { relatedTarget: stage });
  expect(within(stage).queryByAltText('')).not.toBeInTheDocument();
  expect(other).toHaveAttribute('data-preview', 'false');
  expect(planet.style.transform).toBe(moving);
  act(() => jest.advanceTimersByTime(100));
  expect(planet.style.transform).not.toBe(moving);
});

test('respects reduced motion and falls back to the playlist title if artwork fails', async () => {
  jest.useFakeTimers();
  window.matchMedia.mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  playlistResponse([playlists[0], { ...playlists[1], artwork: '/covers/unavailable.jpg' }]);
  render(<Music />);
  const stage = within(await screen.findByRole('group', { name: 'Playlist planets' }));
  const [planet, other] = stage.getAllByRole('button');
  const initial = planet.style.transform;
  fireEvent.pointerOver(other);
  fireEvent.error(stage.getByAltText(''));
  expect(stage.queryByAltText('')).not.toBeInTheDocument();
  expect(stage.getByText('Mix 2')).toBeInTheDocument();
  fireEvent.pointerOut(other);
  act(() => jest.advanceTimersByTime(100));
  expect(planet.style.transform).toBe(initial);
});

test('returns to the same mobile playlist after closing its detail screen', async () => {
  playlistResponse(playlists);
  render(<Music />);
  const tile = await screen.findByRole('button', { name: 'Browse Mix 3 playlist' });
  fireEvent.click(tile);
  const detail = within(screen.getByRole('region', { name: 'Mix 3' }));
  expect(detail.getByRole('heading', { name: 'Mix 3' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'All playlists' }));
  expect(tile).toHaveFocus();
});
