/* Ledger rules. Money is kept in cents. Invoices are always rebuilt from the transactions,
   so they can never disagree with what was recorded. */
(function (g) {
  const cents = v => Math.round(Number(v) * 100);
  function normPhone(p) {
    let d = String(p || '').replace(/[\s\-()]/g, '').replace(/^\+/, '');
    if (/^254[17]\d{8}$/.test(d)) d = '0' + d.slice(3);
    else if (/^[17]\d{8}$/.test(d)) d = '0' + d;
    return /^0[17]\d{8}$/.test(d) ? d : null;
  }
  const order = (a, b) => a.date.localeCompare(b.date) || a.created - b.created || a.id.localeCompare(b.id);
  function invNo(t) {
    const d = new Date(t.created), p = n => String(n).padStart(2, '0');
    return 'INV-' + String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '-' + t.id.slice(-3).toUpperCase();
  }
  /* Returns {invoices, balance}. balance > 0: customer owes (debtor). balance < 0: credit (creditor). */
  function ledger(txns, phone) {
    const list = txns.filter(t => t.phone === phone && !t.void).sort(order);
    const invoices = []; let bal = 0, cur = null;
    const open = (t, no) => { cur = { no, phone, date: t.date, lines: [], credits: [], charged: 0, paid: 0, carried: 0, status: 'open', clearedOn: null }; invoices.push(cur); };
    const close = date => { cur.status = 'cleared'; cur.clearedOn = date; cur = null; };
    for (const t of list) {
      if (!cur) open(t, invNo(t));
      const before = bal;
      if (t.kind === 'service') { cur.lines.push({ ...t }); cur.charged += t.amount; bal += t.amount; }
      else if (t.kind === 'refund') { cur.lines.push({ ...t, type: 'Refund', desc: 'Refund paid to customer' }); cur.charged += t.amount; bal += t.amount; }
      else if (t.kind === 'payment') { cur.credits.push({ ...t }); cur.paid += t.amount; bal -= t.amount; }
      else if (t.kind === 'opening') {
        if (t.amount > 0) { cur.lines.push({ ...t, type: 'Opening', desc: 'Balance brought forward' }); cur.charged += t.amount; }
        else { cur.credits.push({ ...t, label: 'Opening credit' }); cur.paid -= t.amount; }
        bal += t.amount;
      }
      if (bal === 0) close(t.date);
      else if (t.kind === 'payment' && before > 0 && bal < 0) {
        const no = cur.no + '-C'; cur.carried = -bal; close(t.date);
        open(t, no);
        cur.credits.push({ date: t.date, amount: -bal, label: 'Money received, no service yet', method: t.method, code: t.code });
        cur.paid = -bal;
      }
    }
    for (const inv of invoices) {
      inv.balance = inv.charged - inv.paid + inv.carried;
      let pool = inv.paid - inv.carried;
      for (const l of inv.lines) {
        const used = Math.min(pool, l.amount); pool -= used;
        l.status = used === l.amount ? 'Paid' : used > 0 ? 'Part paid' : 'Unpaid';
      }
    }
    return { invoices, balance: bal };
  }
  function merge(a, b) {
    const t = new Map();
    for (const x of [...(a.txns || []), ...(b.txns || [])]) { const o = t.get(x.id); if (!o || (x.void && !o.void)) t.set(x.id, x); }
    const newest = key => { const m = new Map(); for (const x of [...(a[key] || []), ...(b[key] || [])]) { const id = x.phone || x.id; if (!m.has(id) || x.updated > m.get(id).updated) m.set(id, x); } return [...m.values()]; };
    return { version: 1, txns: [...t.values()], customers: newest('customers'), services: newest('services') };
  }
  g.Core = { cents, normPhone, ledger, merge, order };
  if (typeof module !== 'undefined') module.exports = g.Core;
})(typeof window !== 'undefined' ? window : globalThis);
