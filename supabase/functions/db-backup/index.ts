// THE RISE · db-backup Edge Function (2026-12-22): lets the nightly backup in the private repository gamu666/rise-backup
// read the database, without any stored password.
//   POST {action: "open"}  -> { user, password, files: [{bucket, name, url}] }  read-only sign-in and file links, 15 minutes
//   POST {action: "close"} -> the sign-in stops working at once
// The caller proves who it is with the signed identity token that GitHub gives a running workflow. Only the main branch of
// that one repository is accepted, so knowing this address is of no use to anybody else.
// Deploy with "Verify JWT" off (the token is GitHub's, not Supabase's). Needs migrations/2026-12-22-daily-backup.sql.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5.10.0';

const REPO = 'gamu666/rise-backup';
const OWNER_ID = '314583540';  // gamu666: stays the same even if the account name is ever taken by someone else
const ISSUER = 'https://token.actions.githubusercontent.com';
const AUDIENCE = 'rise-backup';
const JWKS = createRemoteJWKSet(new URL(Deno.env.get('BACKUP_JWKS_URL') ?? ISSUER + '/.well-known/jwks'));

const key = (plural: string, single: string) => {
  try { const j = JSON.parse(Deno.env.get(plural) ?? ''); const v = j.default ?? Object.values(j)[0]; if (v) return String(v); } catch { /* not set */ }
  return Deno.env.get(single) ?? '';
};
const admin = createClient(Deno.env.get('SUPABASE_URL')!, key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'),
  { auth: { persistSession: false, autoRefreshToken: false } });
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function allowed(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '');
  if (!token) return false;
  try {
    const { payload: p } = await jwtVerify(token, JWKS, { issuer: ISSUER, audience: AUDIENCE, algorithms: ['RS256'] });
    return p.repository === REPO && p.repository_owner_id === OWNER_ID && p.ref === 'refs/heads/main' && p.repository_visibility === 'private'
      && (p.event_name === 'schedule' || p.event_name === 'workflow_dispatch');
  } catch { return false; }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return reply({ error: 'method' }, 405);
  if (!await allowed(req)) return reply({ error: 'not allowed' }, 403);
  const { action } = await req.json().catch(() => ({}));
  if (action === 'close') {
    const { error } = await admin.rpc('backup_close');
    return error ? reply({ error: 'close failed' }, 500) : reply({ ok: true });
  }
  if (action !== 'open') return reply({ error: 'action' }, 400);
  const { data, error } = await admin.rpc('backup_open');
  if (error) { console.error('backup_open', error.message); return reply({ error: 'open failed' }, 500); }
  const byBucket = new Map<string, string[]>();
  for (const f of data.files as { bucket: string; name: string }[]) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.name]);
  const files: { bucket: string; name: string; url: string }[] = [];
  for (const [bucket, names] of byBucket) {
    for (let i = 0; i < names.length; i += 500) {
      const { data: urls, error: e } = await admin.storage.from(bucket).createSignedUrls(names.slice(i, i + 500), 900);
      if (e) { console.error('signed urls', bucket, e.message); return reply({ error: 'files failed' }, 500); }
      for (const u of urls) if (u.signedUrl) files.push({ bucket, name: u.path!, url: u.signedUrl });
    }
  }
  return reply({ user: data.user, password: data.password, files, fileCount: data.files.length });
});
