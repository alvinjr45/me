import React from 'react';
import { render, screen } from '@testing-library/react';
import Music from './Music';
import { supabase } from '../lib/supabaseClient';

jest.mock('../lib/supabaseClient', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../lib/musicPlaylists', () => ({ MUSIC_PLAYLISTS_UPDATED: 'ajt3-music-playlists-updated' }));
jest.mock('../components/MusicSolarSystem', () => () => null);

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
