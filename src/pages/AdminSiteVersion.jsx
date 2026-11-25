import React, { useState } from 'react';
import { publishSiteVersion } from '../lib/useSiteVersion';

export default function AdminSiteVersion({ secret, siteVersion, busy, onBusy }) {
  const [version, setVersion] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState(null);
  const { release, loading, updateRelease } = siteVersion;

  async function publish(event) {
    event.preventDefault();
    if (busy) return;
    const nextVersion = version.trim();
    if (!/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(nextVersion)) {
      setStatus({ error: true, message: 'Enter a version in major.minor.patch format.' });
      return;
    }

    onBusy(true);
    setStatus({ message: 'Publishing site version...' });
    try {
      const published = await publishSiteVersion(secret, nextVersion, notes.trim());
      updateRelease(published);
      setVersion('');
      setNotes('');
      setStatus({ message: `Version ${published.version} published.` });
    } catch (error) {
      setStatus({ error: true, message: error.message });
    } finally {
      onBusy(false);
    }
  }

  return (
    <section className="mission-control__site-version admin-page admin-page--mission-control" aria-labelledby="site-version-heading">
      <h2 id="site-version-heading">Site version</h2>
      <p>{release ? `Published version ${release.version}` : loading ? 'Loading published version...' : 'Published version unavailable.'}</p>
      {release?.release_notes && <p className="mission-control__release-notes">{release.release_notes}</p>}
      <form onSubmit={publish}>
        <label>New version
          <input type="text" placeholder="1.1.0" value={version} onChange={(event) => setVersion(event.target.value)} maxLength={32} required disabled={busy} />
        </label>
        <label>Public release notes (optional)
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} rows={3} disabled={busy} />
        </label>
        <button type="submit" disabled={busy || !version.trim()}>Publish version</button>
      </form>
      {status && <p role={status.error ? 'alert' : 'status'}>{status.message}</p>}
    </section>
  );
}
