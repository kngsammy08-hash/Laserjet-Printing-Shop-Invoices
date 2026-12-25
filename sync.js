/* Google Drive sync: one file in the app's private Drive folder. Records are merged, never overwritten. */
const Drive = (() => {
  let token = null, expires = 0;
  const clientId = () => window.CONFIG.googleClientId;
  const script = () => window.google?.accounts ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('No internet connection')); }; document.head.append(s); });
  async function signIn() {
    if (token && Date.now() < expires) return;
    await script();
    await new Promise((ok, no) => google.accounts.oauth2.initTokenClient({ client_id: clientId(), scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback: r => { if (r.error) return no(new Error(r.error)); token = r.access_token; expires = Date.now() + (r.expires_in - 60) * 1000; ok(); },
      error_callback: e => no(new Error(e.message || e.type)) }).requestAccessToken());
  }
  async function api(url, opt = {}) {
    const r = await fetch('https://www.googleapis.com/' + url, { ...opt, headers: { Authorization: 'Bearer ' + token, ...opt.headers } });
    if (!r.ok) { if (r.status === 401) token = null; throw new Error('Google Drive error ' + r.status); }
    return r;
  }
  /* getLocal() returns current data; apply(merged) saves it */
  async function sync(getLocal, apply) {
    if (!clientId()) throw new Error('Google Drive is not set up yet. See README.');
    await signIn();
    const list = await (await api("drive/v3/files?spaces=appDataFolder&q=name%3D'laserjet-data.json'&fields=files(id)")).json();
    let id = list.files[0]?.id;
    for (const f of list.files) apply(Core.merge(getLocal(), await (await api(`drive/v3/files/${f.id}?alt=media`)).json()));
    if (!id) id = (await (await api('drive/v3/files', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'laserjet-data.json', parents: ['appDataFolder'] }) })).json()).id;
    await api(`upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(getLocal()) });
  }
  if (clientId()) script().catch(() => {}); // load early so the sign-in pop-up is not blocked
  return { sync, ready: () => !!clientId() };
})();
