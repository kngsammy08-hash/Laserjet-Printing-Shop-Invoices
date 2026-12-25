/* Excel, PDF and PNG invoice output */
const Out = (() => {
  const fmt = c => (c / 100).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  async function deliver(blob, name) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  /* report = {title, sub, head:[], rows:[[]], money:[column indexes, values in cents]} */
  function totals(r) { return r.head.map((h, i) => r.money.includes(i) ? r.rows.reduce((s, x) => s + (x[i] || 0), 0) : i === 0 ? 'TOTAL' : ''); }
  async function excel(r, name) {
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Report');
    ws.addRow(['LASERJET PRINTING SHOP']).font = { bold: true, size: 14 }; ws.addRow([r.title]).font = { bold: true }; ws.addRow([r.sub]); ws.addRow(r.head).font = { bold: true };
    const first = 5;
    for (const row of r.rows) ws.addRow(row.map((v, i) => r.money.includes(i) && v !== '' ? v / 100 : v));
    const last = first + r.rows.length - 1, t = totals(r);
    ws.addRow(t.map((v, i) => { if (!r.money.includes(i)) return v; const L = ws.getColumn(i + 1).letter; return r.rows.length ? { formula: `SUM(${L}${first}:${L}${last})`, result: v / 100 } : 0; })).font = { bold: true };
    r.head.forEach((h, i) => { const c = ws.getColumn(i + 1); c.width = Math.max(14, h.length + 4); if (r.money.includes(i)) c.numFmt = '#,##0.00'; });
    await deliver(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name + '.xlsx');
  }
  async function pdf(r, name) {
    const doc = new jspdf.jsPDF({ orientation: r.head.length > 5 ? 'landscape' : 'portrait' });
    doc.setFontSize(14); doc.text('LASERJET PRINTING SHOP', 14, 14); doc.setFontSize(11); doc.text(r.title, 14, 21); doc.setFontSize(9); doc.text(r.sub, 14, 27);
    const show = row => row.map((v, i) => r.money.includes(i) && v !== '' ? fmt(v) : String(v));
    doc.autoTable({ startY: 31, head: [r.head], body: r.rows.map(show), foot: [show(totals(r))], showFoot: 'lastPage', headStyles: { fillColor: [44, 15, 99] }, footStyles: { fillColor: [10, 125, 128] }, styles: { fontSize: 8 } });
    await deliver(doc.output('blob'), name + '.pdf');
  }
  const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const longDate = d => new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const short = d => d.split('-').reverse().join('/');
  /* One canvas per page, 8 task lines a page */
  async function invoice(inv, customer) {
    const [head, foot] = await Promise.all([load('assets/header.png'), load('assets/footer.png')]);
    const pages = Math.max(1, Math.ceil(inv.lines.length / 8)), out = [];
    for (let p = 0; p < pages; p++) {
      const cv = document.createElement('canvas'); cv.width = 1536; cv.height = 1024; const x = cv.getContext('2d');
      const box = (l, t, w, h, fill, r = 0) => { x.fillStyle = fill; x.beginPath(); x.roundRect(l, t, w, h, r); x.fill(); };
      const text = (s, l, t, size, color = '#140b3c', align = 'left', bold = true, max) => {
        x.font = `${bold ? 700 : 500} ${size}px Arial, sans-serif`; x.fillStyle = color; x.textAlign = align; x.textBaseline = 'middle'; s = String(s);
        if (max && x.measureText(s).width > max) { while (s && x.measureText(s + '…').width > max) s = s.slice(0, -1); s += '…'; }
        x.fillText(s, l, t);
      };
      box(0, 0, 1536, 1024, '#fff'); x.drawImage(head, 0, 0); x.drawImage(foot, 0, 928);
      box(553, 234, 425, 76, '#14398f', 26); text(inv.status === 'cleared' ? 'INVOICE (CLEARED)' : 'INVOICE', 765, 273, inv.status === 'cleared' ? 36 : 54, '#fff', 'center');
      box(30, 292, 500, 82, '#e3e3f6', 16); text('CUSTOMER:', 52, 315, 20, '#3b1680'); text(customer.name, 52, 342, 26, undefined, 'left', true, 460); text(customer.phone, 52, 364, 18);
      box(1010, 292, 496, 52, '#d9eafc', 16); text(longDate(inv.date), 1258, 318, 25, undefined, 'center');
      text(inv.no + (pages > 1 ? `   Page ${p + 1} of ${pages}` : ''), 1500, 364, 18, '#444', 'right');
      const cols = [18, 176, 732, 892, 1042, 1284, 1517], names = [['DATE'], ['DESCRIPTION OF TASK'], ['UNIT COST', '(Ksh)'], ['TASK', 'VOLUME'], ['TOTAL DUE', '(Ksh)'], ['STATUS']];
      box(18, 386, 1499, 70, '#0a7d80'); box(18, 386, 714, 70, '#361270');
      names.forEach((n, i) => n.forEach((s, j) => text(s, (cols[i] + cols[i + 1]) / 2, 421 + (j - (n.length - 1) / 2) * 28, 22, '#fff', 'center')));
      x.strokeStyle = '#361270'; x.lineWidth = 2;
      for (let r = 0; r < 8; r++) {
        const y = 456 + r * 41; cols.slice(0, -1).forEach((c, i) => x.strokeRect(c, y, cols[i + 1] - c, 41));
        const l = inv.lines[p * 8 + r], m = y + 22;
        if (!l) { if (r === 0 && p === 0) text('Money received, no service offered yet', 188, m, 21); continue; }
        text(short(l.date), 97, m, 20, undefined, 'center');
        text(l.type === 'Opening' || l.type === 'Refund' ? l.desc : `${l.type}: ${l.desc}`, 188, m, 21, undefined, 'left', true, 532);
        const hasUnit = l.unit != null;
        text(hasUnit ? fmt(l.unit) : '-', 812, m, 21, undefined, 'center'); text(hasUnit ? l.vol : '-', 967, m, 21, undefined, 'center');
        text(fmt(l.amount), 1268, m, 23, undefined, 'right'); text(l.status, 1400, m, 20, l.status === 'Paid' ? '#08722c' : '#b00d23', 'center');
      }
      if (p === pages - 1) {
        const bal = inv.balance;
        const rows = [['SUBTOTAL', 'Ksh ' + fmt(inv.charged), '#b00d23'], ['PAYMENTS RECEIVED', 'Ksh ' + fmt(inv.paid), '#08722c'],
          inv.carried ? ['CREDIT CARRIED FORWARD', 'Ksh ' + fmt(inv.carried), '#08722c'] : [bal < 0 ? 'CUSTOMER CREDIT BALANCE' : 'BALANCE DUE', 'Ksh ' + fmt(Math.abs(bal)), bal > 0 ? '#b00d23' : '#08722c']];
        rows.forEach((r, i) => { const y = 788 + i * 45; box(622, y, 420, 43, '#361270'); box(1042, y, 242, 43, r[2]); text(r[0], 650, y + 23, 22, '#fff'); text(r[1], 1270, y + 23, 25, '#fff', 'right', true, 222); });
        const pay = inv.credits.map(c => `${short(c.date)}  Ksh ${fmt(c.amount)}  ${c.label && c.label.startsWith('Opening') ? c.label : c.method || ''} ${c.code || ''}`);
        const shown = pay.length > 4 ? [`${pay.length - 3} earlier: Ksh ${fmt(inv.credits.slice(0, -3).reduce((s, c) => s + c.amount, 0))}`, ...pay.slice(-3)] : pay;
        shown.forEach((s, i) => text(s, 30, 804 + i * 32, 19, undefined, 'left', false, 575));
      }
      out.push(cv);
    }
    return out;
  }
  return { fmt, deliver, excel, pdf, invoice, short };
})();
