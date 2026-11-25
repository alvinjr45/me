import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseFunctionHeaders, readResponsePayload } from './adminPostEditor';
import { supabase } from './supabaseClient';

export async function publishSiteVersion(secret, version, releaseNotes) {
  const baseUrl = process.env.REACT_APP_SUPABASE_URL;
  if (!baseUrl || !secret) throw new Error('Sign in before publishing the site version.');

  const response = await fetch(`${baseUrl}/functions/v1/admin-site-version`, {
    method: 'POST',
    headers: { ...getSupabaseFunctionHeaders({ json: true }), 'x-admin-secret': secret },
    body: JSON.stringify({ version, release_notes: releaseNotes })
  });
  const { data } = await readResponsePayload(response);
  if (!response.ok) throw new Error(data?.error || 'Version publishing is unavailable. Please retry.');
  if (data?.release?.version !== version || typeof data.release.release_notes !== 'string') {
    throw new Error('The published version could not be confirmed. Please retry.');
  }
  return data.release;
}

export default function useSiteVersion() {
  const [release, setRelease] = useState(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const revision = useRef(0);

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;

    async function load() {
      const requestRevision = ++revision.current;
      try {
        const { data, error } = await supabase.from('ajt3_site_version')
          .select('version, release_notes').eq('id', 'site').maybeSingle();
        if (active && requestRevision === revision.current && !error && data?.version) setRelease(data);
      } catch {
        // Keep the last confirmed version if this refresh fails.
      } finally {
        if (active && requestRevision === revision.current) setLoading(false);
      }
    }

    load();
    window.addEventListener('focus', load);
    return () => {
      active = false;
      window.removeEventListener('focus', load);
    };
  }, []);

  const updateRelease = useCallback((published) => {
    revision.current += 1;
    setRelease(published);
    setLoading(false);
  }, []);

  return { release, loading, updateRelease };
}
