const KEY = 'laserjet-v1';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s), view = $('#view'), F = Out.fmt;
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const TYPES = ['Data Entry', 'Printing', 'Designing', 'Data Analysis', 'Other'];
let db;
try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { alert('Saved data could not be read. Restore from a backup or sync.'); }
db ||= { version: 1, txns: [], customers: [], services: [{ id: 'merit', name: 'Exam merit list', type: 'Data Entry', cost: 20000, updated: 0 }] };
let dirty = !!localStorage.getItem(KEY + '-dirty');
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { alert('NOT SAVED: phone storage is full or blocked.'); throw e; } }
function changed() { save(); dirty = true; localStorage.setItem(KEY + '-dirty', '1'); status(); }
function status() { $('#syncState').textContent = !Drive.ready() ? 'Saved on this phone only (Google Drive not set up)' : dirty ? 'Changes not yet synced. Tap Sync.' : 'Last sync: ' + (localStorage.getItem(KEY + '-sync') || 'never'); }
function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => t.style.display = 'none', 3500); }
const cust = p => db.customers.find(c => c.phone === p) || { name: '(unknown)', phone: p };
const led = p => Core.ledger(db.txns, p);
const everyone = () => db.customers.map(c => ({ c, ...led(c.phone) })).sort((a, b) => a.c.name.localeCompare(b.c.name));
const balText = b => b > 0 ? `<span class="owe">Owes ${F(b)}</span>` : b < 0 ? `<span class="cr">Credit ${F(-b)}</span>` : '<span class="muted">Cleared</span>';
const match = (c, q) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(Core.normPhone(q) || q.replace(/\s/g, ''));
const form = () => Object.fromEntries(new FormData($('form')));
const field = (label, name, attrs = '') => `<label>${label}</label><input name="${name}" ${attrs}>`;
const money = (label, name, attrs = '') => field(label, name, `type="number" step="0.01" min="0.01" inputmode="decimal" ${attrs}`);
const options = (a, sel) => a.map(v => `<option ${v === sel ? 'selected' : ''}>${v}</option>`).join('');

const pages = {
  home() {
    const all = everyone(), sum = f => all.reduce((s, x) => s + f(x.balance), 0);
    const paid = db.txns.filter(t => !t.void && t.kind === 'payment' && t.date === today()).reduce((s, t) => s + t.amount, 0);
    view.innerHTML = `<div class="card">Debtors owe you<div class="owe">Ksh ${F(sum(b => Math.max(b, 0)))}</div></div>
    <div class="card">You hold for creditors<div class="cr">Ksh ${F(sum(b => Math.max(-b, 0)))}</div></div>
    <div class="card">Received today<div>Ksh ${F(paid)}</div></div><a class="card" href="#new">+ Record a service or payment</a>`;
  },
  new(phone = '', kind = 'service') {
    const c = phone ? cust(phone) : null;
    view.innerHTML = `<form><label>What are you recording?</label><select name="kind">${[['service', 'Service offered'], ['payment', 'Payment received'], ['refund', 'Refund paid out'], ['opening', 'Opening balance']].map(([v, l]) => `<option value="${v}" ${v === kind ? 'selected' : ''}>${l}</option>`).join('')}</select>
    ${field('Phone number', 'phone', `type="tel" required list="phones" value="${esc(phone)}"`)}<datalist id="phones">${db.customers.map(x => `<option value="${x.phone}">${esc(x.name)}</option>`).join('')}</datalist>
    ${field('Customer name', 'name', `required value="${esc(c?.name)}"`)}<p id="who"></p>${field('Date', 'date', `type="date" required value="${today()}" max="${today()}"`)}<div id="extra"></div><button>Save</button></form>`;
    const f = $('form');
    const who = () => { const p = Core.normPhone(f.phone.value), c = db.customers.find(x => x.phone === p); if (c) f.name.value = c.name; f.name.readOnly = !!c; $('#who').innerHTML = c ? `Existing customer. ${balText(led(p).balance)}` : p ? 'New customer' : ''; };
    const extra = () => {
      const k = f.kind.value;
      $('#extra').innerHTML = k === 'service' ? `<label>Price list (optional)</label><select name="pick"><option value="">Choose…</option>${db.services.filter(s => !s.hidden).map(s => `<option value="${s.id}">${esc(s.name)} (${F(s.cost)})</option>`).join('')}</select>
        <label>Type of task</label><select name="type">${options(TYPES)}</select>${field('Description of task', 'desc', 'required')}${money('Unit cost or flat fee (Ksh)', 'unit', 'required')}${field('Task volume (1 for a flat fee)', 'vol', 'type="number" step="any" min="0.01" value="1" required')}<p>Total amount due: <b id="total">Ksh 0.00</b></p>`
        : k === 'opening' ? `<label>Balance</label><select name="side"><option value="1">Customer owes me</option><option value="-1">I owe customer (credit)</option></select>${money('Amount (Ksh)', 'amount', 'required')}`
        : `${money('Amount (Ksh)', 'amount', 'required')}<label>Method</label><select name="method">${options(['CASH', 'MPESA'])}</select>${field('M-Pesa code (required for MPESA)', 'code', 'autocapitalize="characters"')}`;
    };
    f.kind.onchange = extra; f.phone.oninput = who; extra(); who();
    f.oninput = e => {
      if (e.target.name === 'pick') { const s = db.services.find(x => x.id === e.target.value); if (s) { f.type.value = s.type; f.desc.value = s.name; f.unit.value = s.cost / 100; } }
      if (f.unit) $('#total').textContent = 'Ksh ' + F(Math.round(Core.cents(f.unit.value) * f.vol.value));
    };
    f.onsubmit = e => {
      e.preventDefault(); const v = form(), p = Core.normPhone(v.phone), name = v.name.trim();
      if (!p) return toast('Enter a valid phone number, e.g. 0712345678');
      if (!name) return toast('Enter the customer name');
      const t = { id: uid(), phone: p, kind: v.kind, date: v.date, created: Date.now() };
      if (v.kind === 'service') Object.assign(t, { type: v.type, desc: v.desc.trim(), unit: Core.cents(v.unit), vol: Number(v.vol), amount: Math.round(Core.cents(v.unit) * v.vol) });
      else t.amount = Core.cents(v.amount) * (v.side ? Number(v.side) : 1);
      if (!t.amount) return toast('Amount must be more than zero');
      if (v.kind === 'payment' || v.kind === 'refund') {
        t.method = v.method; t.code = v.method === 'MPESA' ? v.code.trim().toUpperCase() : '';
        if (v.method === 'MPESA' && !/^[A-Z0-9]{8,12}$/.test(t.code)) return toast('Enter the M-Pesa transaction code');
        if (t.code && db.txns.some(x => !x.void && x.code === t.code)) return toast('That M-Pesa code is already recorded');
      }
      if (v.kind === 'refund' && t.amount > -led(p).balance) return toast('Refund cannot be more than the customer’s credit');
      if (!confirm(`Save ${v.kind} of Ksh ${F(Math.abs(t.amount))} for ${name} (${p})?`)) return;
      if (!db.customers.some(x => x.phone === p)) db.customers.push({ phone: p, name, updated: Date.now() });
      db.txns.push(t); changed(); location.hash = 'customer/' + p; toast('Saved');
    };
  },
  invoices(tab = 'open') {
    view.innerHTML = `<button class="${tab === 'open' ? '' : 'alt'}" data-go="invoices/open">Open</button><button class="${tab === 'archive' ? '' : 'alt'}" data-go="invoices/archive">Archive (cleared)</button><input id="q" placeholder="Search name or phone"><div id="list"></div>`;
    const all = everyone().flatMap(x => x.invoices.filter(i => (i.status === 'open') === (tab === 'open')).map(i => ({ i, c: x.c }))).reverse();
    const draw = () => $('#list').innerHTML = all.filter(x => match(x.c, $('#q').value)).map(({ i, c }) => `<a class="card" href="#invoice/${c.phone}/${i.no}"><span>${esc(c.name)}<br><span class="muted">${c.phone} · ${i.no}</span></span>${i.status === 'open' ? balText(i.balance) : `<span class="muted">Cleared ${Out.short(i.clearedOn)}</span>`}</a>`).join('') || '<p>No invoices here.</p>';
    $('#q').oninput = draw; draw();
  },
  async invoice(phone, no) {
    const inv = led(phone).invoices.find(i => i.no === no); if (!inv) return location.hash = 'invoices';
    const canvases = await Out.invoice(inv, cust(phone));
    view.innerHTML = `<p><button id="send">Send / save PNG</button><button class="alt" data-go="customer/${phone}">Customer history</button></p>`;
    view.append(...canvases);
    const blobs = await Promise.all(canvases.map(c => new Promise(r => c.toBlob(r, 'image/png'))));
    $('#send').onclick = async () => { for (const [i, b] of blobs.entries()) { if (i && !confirm(`Send page ${i + 1}?`)) break; await Out.deliver(b, `${no}${blobs.length > 1 ? '-p' + (i + 1) : ''}.png`); } };
  },
  customer(phone) {
    const c = cust(phone), l = led(phone), rows = db.txns.filter(t => t.phone === phone).sort(Core.order);
    const open = l.invoices.find(i => i.status === 'open');
    view.innerHTML = `<div class="card"><b>${esc(c.name)}</b><br>${phone}<br>${balText(l.balance)}</div>
    <button data-go="new/${phone}/service">Add service</button><button data-go="new/${phone}/payment">Add payment</button>${l.balance < 0 ? `<button data-go="new/${phone}/refund">Record refund</button>` : ''}${open ? `<button class="alt" data-go="invoice/${phone}/${open.no}">Open invoice</button>` : ''}<button class="alt" id="rename">Edit name</button>
    <h3>History</h3><button class="small" id="x">Excel</button><button class="small" id="p">PDF</button><div class="scroll"><table>${rows.map(t => `<tr class="${t.void ? 'void' : ''}"><td>${Out.short(t.date)}</td><td>${esc(describe(t))}${t.void ? `<br>Voided: ${esc(t.void.reason)}` : ''}</td><td class="n">${F(t.amount)}</td><td>${t.void ? '' : `<button class="small bad" data-void="${t.id}">Void</button>`}</td></tr>`).join('')}</table></div>`;
    const report = () => history(c);
    $('#x').onclick = () => Out.excel(report(), 'history-' + phone); $('#p').onclick = () => Out.pdf(report(), 'history-' + phone);
    $('#rename').onclick = () => { const n = prompt('Customer name', c.name)?.trim(); if (n) { c.name = n; c.updated = Date.now(); changed(); render(); } };
    view.querySelectorAll('[data-void]').forEach(b => b.onclick = () => { const reason = prompt('Why is this entry wrong? It stays in history, marked as voided.')?.trim(); if (!reason) return; db.txns.find(t => t.id === b.dataset.void).void = { reason, at: Date.now() }; changed(); render(); });
  },
  reports() {
    view.innerHTML = `<div class="card"><b>Debtors</b> (pending invoices)<br><button data-r="debtors" data-f="excel">Excel</button><button class="alt" data-r="debtors" data-f="pdf">PDF</button></div>
    <div class="card"><b>Creditors / Overpaid customers</b><br><button data-r="creditors" data-f="excel">Excel</button><button class="alt" data-r="creditors" data-f="pdf">PDF</button></div>
    <div class="card"><b>Payments received</b><label>Period</label><select id="period"><option value="day">Daily</option><option value="week">Weekly (Monday to Sunday)</option><option value="month">Monthly</option></select><label>Any date in the period</label><input type="date" id="on" value="${today()}"><button data-r="payments" data-f="excel">Excel</button><button class="alt" data-r="payments" data-f="pdf">PDF</button></div>`;
    view.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
      const k = b.dataset.r, r = k === 'payments' ? payments($('#period').value, $('#on').value || today()) : balances(k);
      Out[b.dataset.f](r, k + '-' + (r.from || today()));
    });
  },
  settings() {
    view.innerHTML = `<div class="card"><b>Price list</b><table>${db.services.filter(s => !s.hidden).map(s => `<tr><td>${esc(s.name)}<br><span class="muted">${s.type}</span></td><td class="n">${F(s.cost)}</td><td><button class="small bad" data-del="${s.id}">Remove</button></td></tr>`).join('')}</table>
    <form>${field('Service name', 'name', 'required')}<label>Type</label><select name="type">${options(TYPES)}</select>${money('Unit cost or flat fee (Ksh)', 'cost', 'required')}<button>Add service</button></form></div>
    <div class="card"><b>Backup file</b><br><button id="backup">Save backup</button><label>Restore (merges with what is here)</label><input type="file" id="restore" accept=".json"></div>`;
    $('form').onsubmit = e => { e.preventDefault(); const v = form(); db.services.push({ id: uid(), name: v.name, type: v.type, cost: Core.cents(v.cost), updated: Date.now() }); changed(); render(); };
    view.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { Object.assign(db.services.find(s => s.id === b.dataset.del), { hidden: true, updated: Date.now() }); changed(); render(); });
    $('#backup').onclick = () => Out.deliver(new Blob([JSON.stringify(db)], { type: 'application/json' }), `laserjet-backup-${today()}.json`);
    $('#restore').onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(d.txns) || !Array.isArray(d.customers)) throw 0; db = Core.merge(db, d); changed(); toast('Restored'); render(); } catch { toast('That is not a LaserJet backup file'); } };
  }
};
const describe = t => t.kind === 'service' ? `${t.type}: ${t.desc} (${F(t.unit)} × ${t.vol})` : t.kind === 'opening' ? (t.amount > 0 ? 'Opening debt' : 'Opening credit') : `${t.kind === 'refund' ? 'Refund' : 'Payment'} ${t.method} ${t.code || ''}`;
function history(c) {
  let bal = 0;
  const rows = db.txns.filter(t => t.phone === c.phone && !t.void).sort(Core.order).map(t => {
    const debit = t.kind === 'service' || t.kind === 'refund' || (t.kind === 'opening' && t.amount > 0), a = Math.abs(t.amount); bal += debit ? a : -a;
    return [Out.short(t.date), describe(t), debit ? a : '', debit ? '' : a, `${bal < 0 ? 'Credit ' : ''}${F(Math.abs(bal))}`];
  });
  return { title: `Payment history: ${c.name} (${c.phone})`, sub: `As at ${Out.short(today())}. ${bal > 0 ? 'Owes Ksh ' + F(bal) : bal < 0 ? 'Credit Ksh ' + F(-bal) : 'Cleared'}`, head: ['Date', 'Details', 'Charged (Ksh)', 'Paid (Ksh)', 'Balance (Ksh)'], rows, money: [2, 3] };
}
function balances(kind) {
  const sign = kind === 'debtors' ? 1 : -1;
  const rows = everyone().filter(x => x.balance * sign > 0).map(x => { const i = x.invoices.find(i => i.status === 'open'); return [x.c.name, x.c.phone, i.no, Out.short(i.date), x.balance * sign]; });
  return { title: kind === 'debtors' ? 'Debtors: total value of pending invoices' : 'Creditors: customers who overpaid (refund or credit due)', sub: 'As at ' + Out.short(today()), head: ['Customer', 'Phone', 'Invoice', 'Opened', kind === 'debtors' ? 'Owed (Ksh)' : 'Credit (Ksh)'], rows, money: [4] };
}
function payments(period, on) {
  const d = new Date(on + 'T00:00:00Z'), iso = x => x.toISOString().slice(0, 10); let a = new Date(d), b = new Date(d);
  if (period === 'week') { a.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); b = new Date(a); b.setUTCDate(a.getUTCDate() + 6); }
  if (period === 'month') { a.setUTCDate(1); b = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)); }
  const from = iso(a), to = iso(b), list = db.txns.filter(t => !t.void && t.kind === 'payment' && t.date >= from && t.date <= to).sort(Core.order);
  const tot = m => F(list.filter(t => t.method === m).reduce((s, t) => s + t.amount, 0));
  return { from, title: { day: 'Daily', week: 'Weekly', month: 'Monthly' }[period] + ' payments received', sub: `${Out.short(from)} to ${Out.short(to)}. Cash Ksh ${tot('CASH')}, M-Pesa Ksh ${tot('MPESA')}. Refunds are not deducted.`, head: ['Date', 'Customer', 'Phone', 'Method', 'M-Pesa code', 'Amount (Ksh)'], rows: list.map(t => [Out.short(t.date), cust(t.phone).name, t.phone, t.method, t.code, t.amount]), money: [5] };
}
function render() {
  const [page, ...args] = (location.hash.slice(1) || 'home').split('/');
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.hash === '#' + page));
  (pages[page] || pages.home)(...args); status(); scrollTo(0, 0);
}
view.addEventListener('click', e => { if (e.target.dataset.go) location.hash = e.target.dataset.go; });
$('#syncBtn').onclick = async () => {
  try { toast('Syncing…'); await Drive.sync(() => db, m => { db = m; save(); }); dirty = false; localStorage.removeItem(KEY + '-dirty'); localStorage.setItem(KEY + '-sync', new Date().toLocaleString('en-GB')); toast('Synced with Google Drive'); render(); }
  catch (e) { toast(e.message); }
};
addEventListener('hashchange', render); render();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
