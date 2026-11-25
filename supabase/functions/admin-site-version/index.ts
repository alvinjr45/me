import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const versionFormat = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;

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
  const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

  if (request.method === 'OPTIONS') return respond({});
  if (request.method !== 'POST') return respond({ error: 'Method not allowed' }, 405);

  const secret = Deno.env.get('ADMIN_POST_SECRET');
  if (!secret || request.headers.get('x-admin-secret') !== secret) {
    return respond({ error: 'Sign in before publishing the site version.' }, 401);
  }

  const body = await request.json().catch(() => null);
  const version = typeof body?.version === 'string' ? body.version.trim() : '';
  const notes = typeof body?.release_notes === 'string' ? body.release_notes.trim() : null;
  if (version.length > 32 || !versionFormat.test(version)) {
    return respond({ error: 'Enter a version in major.minor.patch format, such as 1.1.0.' }, 400);
  }
  if (notes === null || notes.length > 2000) {
    return respond({ error: 'Release notes must contain at most 2,000 characters.' }, 400);
  }

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) throw new Error('Missing database configuration');
    const { data, error } = await createClient(url, key)
      .from('ajt3_site_version')
      .update({ version, release_notes: notes })
      .eq('id', 'site')
      .select('version, release_notes')
      .single();
    if (error || !data) throw new Error('Version update failed');
    return respond({ release: data });
  } catch {
    return respond({ error: 'Version publishing is unavailable. Check that the migration and function are deployed, then retry.' }, 503);
  }
});
