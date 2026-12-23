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
  expect(new Set(planets.map((planet) => planet.style.transform)).size).toBe(24);
  expect(stage.getAllByText(/^Mix /)).toHaveLength(1);
  fireEvent.pointerOver(planets[7]);
  expect(stage.getByText('Mix 8')).toBeInTheDocument();
  expect(planets[0]).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(planets[7]);
  fireEvent.pointerOut(planets[7]);
  const picker = screen.getByRole('combobox', { name: 'Jump to a playlist' });
  expect(picker).toHaveValue('playlist-7');
  expect(screen.getByRole('heading', { name: 'Mix 8' })).toBeInTheDocument();
  fireEvent.change(picker, { target: { value: 'playlist-23' } });
  expect(planets[23]).toHaveAttribute('aria-pressed', 'true');
  expect(stage.getByText('Mix 24')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Open Mix 24 playlist in Apple Music/ })).toHaveAttribute('href', playlists[23].url);
});

test('starts still for reduced motion and pauses without resetting the current orbit', async () => {
  jest.useFakeTimers();
  window.matchMedia.mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  playlistResponse(playlists);
  render(<Music />);
  const planet = await screen.findByRole('button', { name: 'Open Mix 1 playlist' });
  const initial = planet.style.transform;
  act(() => jest.advanceTimersByTime(100));
  expect(planet.style.transform).toBe(initial);
  fireEvent.click(screen.getByRole('button', { name: 'Resume orbits' }));
  act(() => jest.advanceTimersByTime(100));
  const moved = planet.style.transform;
  expect(moved).not.toBe(initial);
  fireEvent.click(screen.getByRole('button', { name: 'Pause orbits' }));
  act(() => jest.advanceTimersByTime(100));
  expect(planet.style.transform).toBe(moved);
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
