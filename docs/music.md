# Apple Music sync

Edit playlist tracks in Apple Music. In Mission Control > Music, paste a shared
playlist link to add it as hidden, then choose Show to publish it. The list order
applies to both desktop and phone. Sync refreshes one playlist; Sync now refreshes
the collection. Each row shows its last successful sync. The public app shows the
first 15 tracks and links to the full playlist in Apple Music.

## Setup (site owner)

1. Review pending migrations with `supabase db push --dry-run`, then apply them
   to your linked project. The playlist migration seeds the existing 20 entries in
   desktop order. Each seeded entry uses its bundled track preview until its first
   successful sync.
2. In Supabase Edge Function secrets set `APPLE_MUSIC_TEAM_ID`,
   `APPLE_MUSIC_KEY_ID`, and `APPLE_MUSIC_PRIVATE_KEY`. Use the whole PKCS#8
   private key including its BEGIN and END lines. Keep the .p8 outside the
   repository. Create `MUSIC_SYNC_SECRET` as a separate random secret
   (`openssl rand -hex 32`). The function also uses the existing
   `ADMIN_POST_SECRET`, Supabase service role, and admin CORS configuration.
3. Deploy with `supabase functions deploy admin-music-playlists`. Deploy the
   frontend, then open Mission Control > Music and sync one playlist before syncing
   the collection. Verify that the last synced timestamp updates.
4. Enable Supabase Cron and pg_net. In the project's Vault, add
   `music_project_url` with the project API URL (no trailing slash) and
   `music_sync_secret` with the same value as the Edge Function's
   `MUSIC_SYNC_SECRET`. Run the SQL below in the SQL editor. It refreshes the
   collection hourly at minute 17 UTC. The job reads the secret from Vault when it
   runs, so the SQL contains no credentials.

```sql
select cron.schedule(
  'ajt3-music-playlist-sync',
  '17 * * * *',
  $$
    select net.http_post(
      url := project.decrypted_secret || '/functions/v1/admin-music-playlists',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-music-sync-secret', credentials.decrypted_secret
      ),
      body := '{"action":"sync"}'::jsonb,
      timeout_milliseconds := 120000
    )
    from vault.decrypted_secrets as project
    cross join vault.decrypted_secrets as credentials
    where project.name = 'music_project_url'
      and credentials.name = 'music_sync_secret';
  $$
);
```

Cron submits the HTTP request asynchronously. Check the Edge Function invocation
logs for its actual HTTP result. HTTP 502 from a scheduled run means one or more
playlist refreshes failed. Successful updates are kept and failed playlists retain
their previous metadata. The scheduled credential only authorizes a collection
sync. Mission Control uses the existing admin credential for management actions.

## Verify after deployment

- Sync Michael and confirm the artwork, track order, and sync timestamp.
- Add a playlist, verify it stays hidden in a fresh guest session, then show it.
  Reorder it in Mission Control and check both desktop and phone Music views.
- Change a track in Apple Music and verify the next scheduled sync updates the
  public preview without a site deploy. Check that a failed refresh preserves
  the previous preview, and that hiding every playlist shows the empty state.
