'use strict';
const V = {};
const F = { q: '', status: '', category: '', type: '', store: '', sort: 'end_asc' };
const CAL = { mode: 'month', cursor: null, selected: null, category: '' };

const logo = p => p.logo_url ? `<img class="logo" src="${h(p.logo_url)}" alt="">` : `<span class="logo">${h((p.merchant || '?')[0].toUpperCase())}</span>`;
const byEnd = (a, b) => Date.parse(a.ends_at) - Date.parse(b.ends_at);

function card(p) {
  const c = cat(p.category_id);
  return `<div class="col-12 col-sm-6 col-xl-4 col-xxl-3"><article class="card promo-card">
    <div class="promo-banner" style="--c:${h(c.color)}">
      ${p.banner_url ? `<img src="${h(p.banner_url)}" alt="" loading="lazy">` : `<span class="px-3">${h(discount(p))}</span>`}
      <a href="#/promo/${p.id}" class="cover" aria-label="${h(p.name)}"></a>
    </div>
    <div class="p-3 d-flex flex-column gap-2 flex-grow-1">
      <div class="d-flex gap-2 align-items-center">${logo(p)}<div class="min0"><a href="#/promo/${p.id}" class="fw-bold d-block text-truncate text-body">${h(p.name)}</a><div class="text-secondary small text-truncate">${h(place(p))} · ${h(c.name)}</div></div></div>
      <div class="d-flex justify-content-between align-items-center gap-2 flex-wrap">${pill(p)}<span class="fw-bold text-break" style="color:var(--accent)">${h(discount(p))}</span></div>
      ${p.items.length > 1 ? `<ul class="small ps-3 m-0 text-break">${p.items.slice(0, 4).map(r => `<li>${h(itemText(p.discount_type, r))}</li>`).join('')}${p.items.length > 4 ? `<li>+${p.items.length - 4} produk lainnya</li>` : ''}</ul>` : ''}
      <div class="small text-secondary d-flex align-items-center gap-1">${ic('calendar')}${fmt(p.starts_at, false)} – ${fmt(p.ends_at, false)}</div>
      <div class="small d-flex align-items-center gap-1">${ic('clock')}${countdown(p)}</div>
      ${canEnd(p) ? `<button class="btn btn-accent btn-sm mt-auto" data-act="end" data-id="${p.id}">${ic('circle-stop')}Akhiri promo</button>` : p.end_reason ? `<button class="btn btn-soft btn-sm mt-auto" data-act="reopen" data-id="${p.id}">${ic('rotate-ccw')}Aktifkan lagi</button>` : ''}
      <div class="d-flex gap-1${canEnd(p) || p.end_reason ? '' : ' mt-auto'} pt-1">
        <button class="btn btn-soft btn-sm flex-grow-1" data-act="edit" data-id="${p.id}">${ic('pencil')}Edit</button>
        <button class="btn btn-soft btn-sm" data-act="dup" data-id="${p.id}" title="Duplikasi">${ic('copy')}</button>
        <button class="btn btn-soft btn-sm" data-act="del" data-id="${p.id}" title="Hapus">${ic('trash-2')}</button>
      </div>
    </div></article></div>`;
}
const grid = (list, emptyHtml) => list.length ? `<div class="row g-3">${list.map(card).join('')}</div>` : `<div class="card">${emptyHtml}</div>`;
const miniRow = p => `<a class="row-item" href="#/promo/${p.id}">${logo(p)}<div class="min0 flex-grow-1"><div class="fw-bold text-truncate">${h(p.name)}</div><div class="small text-secondary text-truncate">${h(place(p))} · ${h(discount(p))}</div></div><div class="small text-end">${countdown(p)}</div></a>`;
const panel = (title, list, msg, href) => `<div class="card p-3 h-100"><div class="d-flex justify-content-between"><h2 class="h6 fw-bold">${title}</h2>${href ? `<a class="small fw-bold" href="${href}">Semua</a>` : ''}</div>${list.length ? list.slice(0, 5).map(miniRow).join('') : `<div class="text-secondary small py-3 text-center">${msg}</div>`}</div>`;

/* ---------- Catatan pengingat ---------- */
const DAY_NAMES = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const memoRepeat = m => {
  const d = (m.remind_days || '').split(',').filter(Boolean);
  if (!d.length) return m.due_date ? `Notifikasi jam ${m.remind_time}` : '';
  return `${d.length === 7 ? 'Setiap hari' : 'Setiap ' + d.map(n => DAY_NAMES[n - 1]).join(', ')} · ${m.remind_time}`;
};
const memoFields = m => `<div class="col-12 col-md-8"><label class="form-label small mb-1 w-100">Judul<input class="form-control mt-1" name="title" maxlength="120" value="${h(m.title || '')}" placeholder="Contoh: Tagih bonus ke sales" autocomplete="off"></label></div>
  <div class="col-12 col-md-4"><label class="form-label small mb-1 w-100">Tanggal tertentu (opsional)<input class="form-control mt-1" type="date" name="due_date" value="${h(m.due_date || '')}"></label></div>
  <div class="col-12 col-md-8"><div class="small mb-1">Ulangi di hari (opsional)</div><div class="d-flex flex-wrap gap-1">${DAY_NAMES.map((d, i) => `<label class="day-pick"><input type="checkbox" name="day" value="${i + 1}" ${(m.remind_days || '').split(',').includes(String(i + 1)) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div></div>
  <div class="col-12 col-md-4"><label class="form-label small mb-1 w-100">Jam notifikasi<input class="form-control mt-1" type="time" name="remind_time" value="${h(m.remind_time || '08:00')}"></label></div>
  <div class="col-12"><label class="form-label small mb-1 w-100">Rincian<textarea class="form-control mt-1" name="body" rows="3" maxlength="2000" placeholder="Nama barang, jumlah, toko, siapa yang dihubungi...">${h(m.body || '')}</textarea></label></div>`;
const memoDue = d => {
  const label = keyLabel(d, { day: 'numeric', month: 'short', year: 'numeric' }), t = today();
  return d === t ? `<span class="pill st-soon">Hari ini</span>` : d < t ? `<span class="pill st-expired">Terlewat ${h(label)}</span>` : `<span class="pill st-upcoming">Ingat ${h(label)}</span>`;
};
function memoEdit(m) {
  openModal(`${modalHead('Edit catatan')}<form id="memoEditForm" class="d-flex flex-column min-vh-0 overflow-hidden" novalidate><div class="modal-body"><div class="row g-2"><input type="hidden" name="id" value="${m.id}">${memoFields(m)}</div></div><div class="modal-footer"><button type="button" class="btn btn-soft" data-bs-dismiss="modal">Batal</button><button class="btn btn-primary">${ic('save')}Simpan</button></div></form>`);
}

/* ---------- Dashboard ---------- */
const daysLeft = (p, t) => {
  const n = Math.round((Date.parse(parts(p.ends_at).date) - Date.parse(t)) / 864e5);
  return n <= 0 ? 'Berakhir hari ini' : n === 1 ? 'Berakhir besok' : `Sisa ${n} hari`;
};
const todayRow = (href, icon, title, detail, tag, cls) => `<a class="row-item" href="${href}"><span class="logo">${ic(icon)}</span><div class="min0 flex-grow-1"><div class="fw-bold text-break">${h(title)}</div><div class="small text-secondary text-break">${h(detail)}</div></div><span class="pill ${cls}">${h(tag)}</span></a>`;
function attention(soon, upcoming, t) {
  const weekday = String(new Date(t + 'T12:00:00Z').getUTCDay() || 7);
  const rows = [
    ...soon.map(p => todayRow('#/promo/' + p.id, 'hourglass', p.name, [p.store, discount(p)].filter(Boolean).join(' · '), daysLeft(p, t), 'st-soon')),
    ...upcoming.filter(p => parts(p.starts_at).date <= addDays(t, 1)).map(p => todayRow('#/promo/' + p.id, 'calendar-clock', p.name, [p.store, discount(p)].filter(Boolean).join(' · '), parts(p.starts_at).date === t ? 'Mulai hari ini' : 'Mulai besok', 'st-upcoming')),
    ...S.memos.filter(m => m.due_date === t || (m.remind_days || '').split(',').includes(weekday)).map(m => todayRow('#/dashboard', 'sticky-note', m.title || 'Catatan', m.body, 'Catatan ' + m.remind_time, 'st-upcoming'))
  ];
  return rows.join('') || '<div class="text-secondary small py-3 text-center">Aman, tidak ada yang mendesak hari ini.</div>';
}
function byStore(live, t) {
  if (!live.length) return '<div class="text-secondary small py-3 text-center">Belum ada promo aktif.</div>';
  return [...new Set(live.map(p => p.store))].sort((a, b) => !a - !b || a.localeCompare(b, 'id')).map(store => {
    const list = live.filter(p => p.store === store);
    return `<h3 class="small fw-bold text-uppercase text-secondary mt-3 mb-0">${h(store || 'Tanpa nama toko')} (${list.length})</h3>${list.map(p => `<a class="row-item align-items-start flex-wrap" href="#/promo/${p.id}"><div class="min0 flex-grow-1"><div class="fw-bold text-break">${h(p.name)}</div>${p.items.length ? p.items.slice(0, 3).map(r => `<div class="small text-break">${h(itemText(p.discount_type, r))}</div>`).join('') + (p.items.length > 3 ? `<div class="small text-secondary">+${p.items.length - 3} produk lainnya</div>` : '') : `<div class="small text-break">${h(discount(p))}</div>`}<div class="small text-secondary">${fmt(p.starts_at, false)} – ${fmt(p.ends_at, false)}</div></div><span class="pill st-${state(p)}">${daysLeft(p, t)}</span></a>`).join('')}`;
  }).join('');
}
V.dashboard = () => {
  const P = S.promos, live = P.filter(isLive).sort(byEnd), soon = P.filter(p => state(p) === 'soon').sort(byEnd);
  const expired = P.filter(p => state(p) === 'expired').sort((a, b) => byEnd(b, a)), upcoming = P.filter(p => state(p) === 'upcoming').sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const t = today();
  const stat = (n, label, icon, filter, hint) => `<div class="col-6 col-lg-3"><a class="card stat" href="${['expired', 'upcoming'].includes(filter) ? '#/history' : '#/promos?status=' + filter}"><span class="ico">${ic(icon)}</span><div><b>${n}</b><span class="small fw-bold d-block">${label}</span><span class="text-secondary small">${hint}</span></div></a></div>`;
  return {
    html: `<h1 class="h4 fw-bold mb-1">Halo, ${h(S.user.name.split(' ')[0])}</h1>
    <p class="text-secondary mb-3">${keyLabel(t, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. ${live.length ? `Ada <b>${live.length} promo aktif</b> di ${new Set(live.map(p => p.store || '-')).size} toko.` : 'Belum ada promo aktif.'}</p>
    ${S.banners.map(b => `<${b.link ? `a href="${h(b.link)}" target="_blank" rel="noopener"` : 'div'} class="card d-flex flex-row align-items-center gap-3 p-3 mb-3 text-body">${b.image_url ? `<img src="${h(b.image_url)}" alt="" style="width:96px;height:56px;object-fit:cover;border-radius:10px">` : `<span class="logo">${ic('megaphone')}</span>`}<div class="min0"><b>${h(b.title)}</b><div class="small text-secondary">${h(b.subtitle || '')}</div></div></${b.link ? 'a' : 'div'}>`).join('')}
    <div class="row g-3 mb-3">${stat(live.length, 'Promo aktif', 'ticket-percent', 'live', 'sedang berjalan')}${stat(soon.length, 'Segera berakhir', 'hourglass', 'soon', 'perlu dicek')}${stat(expired.length, 'Sudah berakhir', 'calendar-x', 'expired', 'lihat di Riwayat')}${stat(upcoming.length, 'Akan datang', 'calendar-clock', 'upcoming', 'belum dimulai')}</div>
    ${P.length ? '' : `<div class="card mb-3">${empty('ticket-percent', 'Belum ada promo', 'Catat promo pertamamu supaya tidak terlewat.', addBtn)}</div>`}
    <a class="card d-flex flex-row align-items-center gap-3 p-3 mb-3 text-body" href="#/pending"><span class="logo">${ic('package')}</span><div class="min0 flex-grow-1"><b>${S.pending.length} barang belum dipromo</b><div class="small text-secondary text-break">${S.pending.length ? h(S.pending.slice(0, 3).map(x => x.name).join(', ') + (S.pending.length > 3 ? ', ...' : '')) : 'Catat barang atau buatkan promonya'}</div></div>${ic('chevron-right')}</a>
    <div class="card p-3 mb-3"><h2 class="h6 fw-bold d-flex align-items-center gap-2">${ic('list-checks')}Yang perlu diperhatikan hari ini</h2>${attention(soon, upcoming, t)}</div>
    <div class="card p-3 mb-3"><div class="d-flex justify-content-between gap-2"><h2 class="h6 fw-bold d-flex align-items-center gap-2">${ic('store')}Promo aktif per toko</h2><a class="small fw-bold" href="#/promos">Semua</a></div>${byStore(live, t)}</div>
    <div class="row g-3">
      <div class="col-lg-8"><div class="card p-3 h-100"><h2 class="h6 fw-bold">Statistik promo bulanan</h2><div style="height:260px"><canvas id="chart" aria-label="Grafik promo per bulan"></canvas></div></div></div>
      <div class="col-lg-4"><div class="card p-3 h-100"><div class="d-flex justify-content-between"><h2 class="h6 fw-bold">Kalender promo</h2><a class="small fw-bold" href="#/calendar">Buka</a></div>${calGrid(t.slice(0, 7), 'month', '', true)}</div></div>
      <div class="col-12"><div class="card p-3"><h2 class="h6 fw-bold d-flex align-items-center gap-2">${ic('sticky-note')}Catatan pengingat</h2>
      <form id="memoForm" class="row g-2" novalidate>${memoFields({})}<div class="col-12 d-flex justify-content-end"><button class="btn btn-primary">${ic('plus')}Simpan catatan</button></div></form>
      ${S.memos.map(m => `<div class="row-item align-items-start flex-wrap"><div class="min0 flex-grow-1">${m.title ? `<div class="fw-bold text-break">${h(m.title)}</div>` : ''}${m.body ? `<div class="text-break" style="white-space:pre-line">${h(m.body)}</div>` : ''}<div class="small text-secondary mt-1">${m.due_date ? memoDue(m.due_date) + ' · ' : ''}${memoRepeat(m) ? `<b>${ic('bell')} ${h(memoRepeat(m))}</b> · ` : ''}Dicatat ${fmt(m.created_at)}</div></div><div class="d-flex gap-1"><button class="btn btn-soft btn-sm" data-act="memo-edit" data-id="${m.id}">${ic('pencil')}Edit</button><button class="btn btn-outline-danger btn-sm" data-act="memo-del" data-id="${m.id}">${ic('trash-2')}Hapus</button></div></div>`).join('')}
    </div></div>
      <div class="col-lg-6">${panel('Akan datang', upcoming, 'Belum ada promo terjadwal.', '#/history')}</div>
      <div class="col-lg-6">${panel('Sudah berakhir', expired, 'Belum ada promo yang berakhir.', '#/history')}</div>
    </div>`,
    after() {
      const months = [...Array(9)].map((_, i) => { const d = new Date(t.slice(0, 7) + '-15T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + i - 5); return d.toISOString().slice(0, 7); });
      const count = k => months.map(m => P.filter(p => parts(p[k]).date.startsWith(m)).length);
      const dark = document.documentElement.dataset.bsTheme === 'dark';
      Chart.defaults.color = dark ? '#A8A3BF' : '#64748B'; Chart.defaults.borderColor = dark ? '#2C2841' : '#E8E6F2'; Chart.defaults.font.family = 'PJS';
      S.charts.push(new Chart($('#chart'), { type: 'bar', data: { labels: months.map(m => keyLabel(m + '-15', { month: 'short', year: '2-digit' })), datasets: [{ label: 'Mulai', data: count('starts_at'), backgroundColor: '#7C5CFF', borderRadius: 6 }, { label: 'Berakhir', data: count('ends_at'), backgroundColor: '#F97316', borderRadius: 6 }] }, options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } }, plugins: { legend: { position: 'bottom' } } } }));
    }
  };
};

/* ---------- Daftar promo ---------- */
function filtered() {
  const q = F.q.trim().toLowerCase();
  const list = S.promos.filter(p => {
    if (!isLive(p)) return false; // tab Promo hanya promo yang sedang aktif
    if (q && ![p.name, p.store, p.merchant, p.code, p.description, p.notes, ...(p.items || []).map(r => itemText(p.discount_type, r)), cat(p.category_id).name].join(' ').toLowerCase().includes(q)) return false;
    if (F.status === 'soon' && state(p) !== 'soon') return false;
    if (F.category && +p.category_id !== +F.category) return false;
    if (F.store && p.store !== F.store) return false;
    return !F.type || p.discount_type === F.type;
  });
  // Terdekat: yang belum berakhir dulu, lalu yang sudah lewat
  const past = p => Date.parse(p.ends_at) <= Date.now();
  const sorters = { end_asc: (a, b) => past(a) - past(b) || byEnd(a, b), end_desc: (a, b) => byEnd(b, a), new: (a, b) => b.id - a.id, name: (a, b) => a.name.localeCompare(b.name, 'id'),
    // Toko A–Z (tanpa nama toko paling bawah), lalu yang paling dekat berakhir
    store: (a, b) => !a.store - !b.store || a.store.localeCompare(b.store, 'id') || past(a) - past(b) || byEnd(a, b) };
  return list.sort(sorters[F.sort]);
}
const opts = (arr, sel) => arr.map(([v, l]) => `<option value="${h(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${h(l)}</option>`).join('');
const resultHtml = () => {
  const list = filtered();
  if (F.sort !== 'store' || !list.length) return grid(list, empty('search-x', S.promos.some(isLive) ? 'Tidak ada yang cocok' : 'Belum ada promo aktif', S.promos.some(isLive) ? 'Ubah kata kunci atau filter.' : 'Promo yang akan datang atau sudah selesai ada di menu Riwayat.', addBtn));
  return [...new Set(list.map(p => p.store))].map(store => {
    const group = list.filter(p => p.store === store);
    return `<h2 class="h6 fw-bold d-flex align-items-center gap-2 mt-3 mb-2 store-head">${ic('store')}${h(store || 'Tanpa nama toko')} <span class="text-secondary fw-normal">(${group.length})</span></h2>${grid(group, '')}`;
  }).join('');
};

V.promos = () => ({
  html: `<div class="d-flex justify-content-between align-items-center mb-3 gap-2"><h1 class="h4 fw-bold m-0">Promo aktif</h1>${addBtn}</div>
  <button class="btn btn-soft mb-3" data-act="live-store">${ic('store')}Promo aktif per toko</button>
  <div class="row g-2 mb-3">
    <div class="col-12 col-lg-4"><input class="form-control" id="fq" type="search" placeholder="Cari nama, toko, barang, kode, catatan" value="${h(F.q)}" data-filter="q"></div>
    <div class="col-6 col-lg-2"><select class="form-select" data-filter="store" aria-label="Toko">${opts([['', 'Semua toko'], ...[...new Set(S.promos.filter(isLive).map(p => p.store).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id')).map(x => [x, x])], F.store)}</select></div>
    <div class="col-6 col-lg-2"><select class="form-select" data-filter="status">${opts([['', 'Semua aktif'], ['soon', 'Segera berakhir']], F.status)}</select></div>
    <div class="col-6 col-lg-2"><select class="form-select" data-filter="category">${opts([['', 'Semua kategori'], ...S.categories.map(c => [c.id, c.name])], F.category)}</select></div>
    <div class="col-6 col-lg-2"><select class="form-select" data-filter="type">${opts([['', 'Semua jenis'], ...Object.entries(DT)], F.type)}</select></div>
    <div class="col-6 col-lg-2"><select class="form-select" data-filter="sort">${opts([['end_asc', 'Berakhir terdekat'], ['end_desc', 'Berakhir terjauh'], ['new', 'Terbaru'], ['name', 'Nama A–Z'], ['store', 'Nama toko A–Z']], F.sort)}</select></div>
  </div><div id="results">${resultHtml()}</div>`
});
V.history = () => {
  const list = S.promos.filter(p => ['expired', 'off', 'used'].includes(state(p))).sort((a, b) => byEnd(b, a));
  const next = S.promos.filter(p => state(p) === 'upcoming').sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return { html: `${next.length ? `<h2 class="h4 fw-bold mb-3">Akan datang</h2><div class="mb-4">${grid(next, '')}</div>` : ''}<h1 class="h4 fw-bold mb-3">Riwayat promo</h1>${grid(list, empty('history', 'Riwayat masih kosong', 'Promo yang sudah berakhir atau nonaktif akan muncul di sini.'))}` };
};

/* ---------- Kalender ---------- */
function calDays(cursor, mode) {
  const base = mode === 'week' ? cursor : cursor.slice(0, 7) + '-01';
  const start = addDays(base, -((new Date(base + 'T12:00:00Z').getUTCDay() + 6) % 7));
  return [...Array(mode === 'week' ? 7 : 42)].map((_, i) => addDays(start, i));
}
const calPromos = category => S.promos.filter(p => p.status === 'aktif' && (!category || +p.category_id === +category)).map(p => ({ p, s: parts(p.starts_at).date, e: parts(p.ends_at).date }));
function calGrid(month, mode, category, mini = false) {
  const list = calPromos(category), t = today(), cursor = mode === 'week' ? CAL.cursor : month + '-01';
  return `<div class="cal ${mode === 'week' ? 'week' : ''} ${mini ? 'mini' : ''}">${['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map(d => `<div class="cal-head">${d}</div>`).join('')}${calDays(cursor, mode).map(k => {
    const ev = [...list.filter(x => x.e === k).map(x => ({ ...x, end: true })), ...list.filter(x => x.s === k).map(x => ({ ...x, end: false }))];
    const max = mode === 'week' ? 6 : 3;
    return `<button type="button" class="day ${mode === 'month' && !k.startsWith(month) ? 'out' : ''} ${k === t ? 'today' : ''} ${!mini && k === CAL.selected ? 'sel' : ''}" data-act="day" data-date="${k}" aria-label="${keyLabel(k, { dateStyle: 'long' })}, ${ev.length} agenda promo">
      <span class="small fw-bold">${+k.slice(8)}</span>
      ${mini ? '' : ev.slice(0, max).map(x => `<span class="ev ${x.end ? 'end' : ''}" style="--c:${h(cat(x.p.category_id).color)}">${x.end ? '■' : '▶'} ${h(x.p.name)}</span>`).join('') + (ev.length > max ? `<span class="more small text-secondary">+${ev.length - max}</span>` : '')}
      <span class="dots">${ev.slice(0, 4).map(x => `<i class="${x.end ? 'end' : ''}" style="--c:${h(cat(x.p.category_id).color)}"></i>`).join('')}</span></button>`;
  }).join('')}</div>`;
}
V.calendar = () => {
  CAL.cursor ||= today(); CAL.selected ||= today();
  const k = CAL.selected;
  const onDay = calPromos(CAL.category).filter(x => x.s <= k && x.e >= k).sort((a, b) => byEnd(a.p, b.p));
  const title = CAL.mode === 'month' ? keyLabel(CAL.cursor, { month: 'long', year: 'numeric' })
    : (() => { const d = calDays(CAL.cursor, 'week'); return `${keyLabel(d[0], { day: 'numeric', month: 'short' })} – ${keyLabel(d[6], { day: 'numeric', month: 'short', year: 'numeric' })}`; })();
  return {
    html: `<h1 class="h4 fw-bold mb-3">Kalender promo</h1><div class="row g-3"><div class="col-xl-9"><div class="card p-2 p-md-3">
    <div class="d-flex flex-wrap gap-2 mb-3 align-items-center">
      <button class="btn btn-soft btn-icon" data-act="cal-nav" data-dir="-1" aria-label="Sebelumnya">${ic('chevron-left')}</button>
      <button class="btn btn-soft btn-icon" data-act="cal-nav" data-dir="1" aria-label="Berikutnya">${ic('chevron-right')}</button>
      <b class="me-auto">${title}</b>
      <button class="btn btn-soft btn-sm" data-act="cal-nav" data-dir="0">Hari ini</button>
      <div class="btn-group"><button class="btn btn-soft btn-sm ${CAL.mode === 'month' ? 'active' : ''}" data-act="cal-mode" data-mode="month">Bulanan</button><button class="btn btn-soft btn-sm ${CAL.mode === 'week' ? 'active' : ''}" data-act="cal-mode" data-mode="week">Mingguan</button></div>
      <select class="form-select form-select-sm w-auto" data-calcat aria-label="Filter kategori">${opts([['', 'Semua kategori'], ...S.categories.map(c => [c.id, c.name])], CAL.category)}</select>
    </div>${calGrid(CAL.cursor.slice(0, 7), CAL.mode, CAL.category)}
    <div class="small text-secondary mt-2">▶ / bulat = mulai &nbsp; ■ / kotak = berakhir. Warna mengikuti kategori.</div></div></div>
    <div class="col-xl-3"><div class="card p-3"><h2 class="h6 fw-bold">${keyLabel(k, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
    ${onDay.length ? onDay.map(({ p, s, e }) => `<a class="row-item" href="#/promo/${p.id}">${logo(p)}<div class="min0"><div class="fw-bold text-truncate">${h(p.name)}</div><div class="small text-secondary">${e === k ? '<span class="pill st-soon">Berakhir ' + parts(p.ends_at).time + '</span>' : s === k ? '<span class="pill st-upcoming">Mulai</span>' : 'Sedang berlangsung'}</div></div></a>`).join('') : '<div class="text-secondary small py-3">Tidak ada promo pada tanggal ini.</div>'}</div></div></div>`
  };
};

/* ---------- Detail ---------- */
const RT = { start: 'Promo dimulai', d7: '7 hari sebelum', d3: '3 hari sebelum', d1: '1 hari sebelum', h1: '1 jam sebelum', custom: 'Jadwal sendiri', low_quota: 'Kuota hampir habis', expired: 'Promo berakhir' };
V.promo = id => {
  const p = S.promos.find(x => x.id === +id);
  if (!p) return { html: `<div class="card">${empty('search-x', 'Promo tidak ditemukan', 'Mungkin sudah dihapus.', '<a class="btn btn-soft" href="#/promos">Kembali</a>')}</div>` };
  const c = cat(p.category_id), st = state(p);
  const similar = S.promos.filter(x => x.id !== p.id && ['active', 'soon', 'upcoming'].includes(state(x)) && (x.category_id === p.category_id || x.merchant.toLowerCase() === p.merchant.toLowerCase())).sort(byEnd).slice(0, 4);
  return {
    html: `<a href="#/promos" class="d-inline-flex gap-1 align-items-center mb-2 fw-bold">${ic('arrow-left')}Kembali</a>
    <div class="row g-3"><div class="col-lg-8">
      <div class="card overflow-hidden mb-3">${p.banner_url ? `<a href="${h(p.banner_url)}" target="_blank" rel="noopener" style="background:${h(c.color)}14"><img class="promo-full" src="${h(p.banner_url)}" alt="Banner ${h(p.name)}"></a>` : `<div class="promo-banner" style="--c:${h(c.color)};aspect-ratio:16/6">${h(discount(p))}</div>`}
        <div class="p-3 p-md-4"><div class="d-flex gap-3 align-items-center mb-3">${logo(p)}<div class="min0"><h1 class="h4 fw-bold m-0">${h(p.name)}</h1><div class="text-secondary">${h(place(p))} · ${h(c.name)}</div></div></div>
        <div class="d-flex flex-wrap gap-2 mb-3 align-items-center">${pill(p)}<span class="h5 fw-bold m-0" style="color:var(--accent)">${h(discount(p))}</span></div>
        <div class="small text-secondary mb-3">${fmt(p.starts_at, false)} – ${fmt(p.ends_at)}${p.quota ? ` · Kuota ${p.quota_left}/${p.quota}` : ''}</div>
        <div class="cd-plain mb-3">${countdown(p, ['active', 'soon', 'upcoming'].includes(st))}</div>
        ${p.code ? `<div class="voucher mb-3"><div class="min0"><div class="small text-secondary">Kode promo</div><code>${h(p.code)}</code></div></div>` : ''}
        ${p.items.length ? `<h2 class="h6 fw-bold">Rincian barang</h2><ul class="ps-3">${p.items.map(r => `<li>${h(itemText(p.discount_type, r))}</li>`).join('')}</ul>` : ''}
        ${p.description ? `<p style="white-space:pre-line">${h(p.description)}</p>` : ''}
        <h2 class="h6 fw-bold mt-3">Syarat dan ketentuan</h2><p style="white-space:pre-line" class="text-secondary">${h(p.terms || 'Tidak ada catatan syarat.')}</p>
        <div class="d-flex flex-wrap gap-2">
          ${p.url ? `<a class="btn btn-accent" href="${h(p.url)}" target="_blank" rel="noopener noreferrer">${ic('external-link')}Buka promo</a>` : ''}
          ${canEnd(p) ? `<button class="btn btn-accent" data-act="end" data-id="${p.id}">${ic('circle-stop')}Akhiri promo</button>` : p.end_reason ? `<button class="btn btn-soft" data-act="reopen" data-id="${p.id}">${ic('rotate-ccw')}Aktifkan lagi</button>` : ''}
          <button class="btn btn-soft" data-act="edit" data-id="${p.id}">${ic('pencil')}Edit</button>
          <button class="btn btn-soft" data-act="dup" data-id="${p.id}">${ic('copy')}Duplikasi</button>
          <button class="btn btn-outline-danger" data-act="del" data-id="${p.id}">${ic('trash-2')}Hapus</button>
        </div></div></div>
    </div><div class="col-lg-4">
      <div class="card p-3 mb-3"><h2 class="h6 fw-bold">Jadwal pengingat</h2><div id="reminders"><div class="skeleton" style="height:90px"></div></div>
        <form id="reminderForm" class="row g-2 mt-1" data-id="${p.id}"><div class="col-7"><input class="form-control" type="date" name="date" required min="${today()}" aria-label="Tanggal pengingat"></div><div class="col-5"><input class="form-control" type="time" name="time" required aria-label="Jam pengingat"></div><div class="col-12"><input class="form-control" name="note" maxlength="200" placeholder="Pesan pengingat (opsional)"></div><div class="col-12"><button class="btn btn-soft w-100">${ic('alarm-clock-plus')}Tambah pengingat</button></div></form></div>
      <div class="card p-3 mb-3"><h2 class="h6 fw-bold">Catatan pribadi</h2><form id="noteForm" data-id="${p.id}"><textarea class="form-control mb-2" name="notes" rows="4" maxlength="5000" placeholder="Hanya kamu yang bisa melihat ini">${h(p.notes || '')}</textarea><button class="btn btn-soft w-100">${ic('save')}Simpan catatan</button></form></div>
      <div class="card p-3"><h2 class="h6 fw-bold">Promo serupa</h2>${similar.length ? similar.map(miniRow).join('') : '<div class="small text-secondary py-2">Belum ada promo serupa.</div>'}</div>
    </div></div>`,
    async after() {
      try {
        const { reminders } = await api('reminders', undefined, '&id=' + p.id);
        const box = $('#reminders'); if (!box) return;
        box.innerHTML = reminders.length ? reminders.map(r => `<div class="row-item py-2"><span class="text-${r.sent_at ? 'secondary' : 'warning'}">${ic(r.skipped ? 'bell-off' : r.sent_at ? 'check' : 'bell')}</span><div class="flex-grow-1 min0"><div class="fw-bold small">${RT[r.type]}</div><div class="small text-secondary">${fmt(r.remind_at)} · ${r.skipped ? 'dilewati' : r.sent_at ? 'terkirim' : 'menunggu'}</div>${r.note ? `<div class="small">${h(r.note)}</div>` : ''}</div>${r.type === 'custom' ? `<button class="btn btn-sm btn-outline-danger" data-act="rm-del" data-id="${r.id}" aria-label="Hapus pengingat">${ic('x')}</button>` : ''}</div>`).join('') : '<div class="small text-secondary">Tidak ada jadwal. Aktifkan jenis pengingat di Pengaturan.</div>';
        icons();
      } catch (e) { fail(e); }
    }
  };
};

/* ---------- Kategori ---------- */
const CAT_ICONS = ['tag', 'utensils', 'coffee', 'shopping-cart', 'shopping-bag', 'shirt', 'smartphone', 'gamepad-2', 'store', 'car', 'plane', 'sparkles', 'gift', 'book', 'heart-pulse', 'house'];
const catForm = (c, admin) => `${modalHead(c ? 'Edit kategori' : 'Kategori baru')}<form id="catForm" data-admin="${admin ? 1 : ''}"><div class="modal-body row g-3"><input type="hidden" name="id" value="${c?.id || 0}">
  <div class="col-12"><label class="form-label">Nama</label><input class="form-control" name="name" maxlength="80" required value="${h(c?.name || '')}"></div>
  <div class="col-4"><label class="form-label">Warna</label><input type="color" class="form-control form-control-color w-100" name="color" value="${h(c?.color || '#6D4AFF')}"></div>
  <div class="col-8"><label class="form-label">Ikon</label><select class="form-select" name="icon">${opts(CAT_ICONS.map(i => [i, i]), c?.icon || 'tag')}</select></div></div>
  <div class="modal-footer"><button class="btn btn-primary">Simpan</button></div></form>`;
V.categories = () => ({
  html: `<div class="d-flex justify-content-between align-items-center mb-3"><h1 class="h4 fw-bold m-0">Kategori</h1><button class="btn btn-primary" data-act="cat-new">${ic('plus')}Kategori baru</button></div>
  <div class="row g-3">${S.categories.map(c => `<div class="col-6 col-md-4 col-xl-3"><div class="card p-3 h-100"><div class="d-flex justify-content-between"><span class="logo" style="background:${h(c.color)}22;color:${h(c.color)}">${ic(c.icon)}</span>${c.user_id ? `<div><button class="btn btn-sm btn-soft" data-act="cat-edit" data-id="${c.id}" aria-label="Edit">${ic('pencil')}</button> <button class="btn btn-sm btn-soft" data-act="cat-del" data-id="${c.id}" aria-label="Hapus">${ic('trash-2')}</button></div>` : ''}</div><a class="fw-bold mt-2 text-body" href="#/promos?category=${c.id}">${h(c.name)}</a><div class="small text-secondary">${S.promos.filter(p => p.category_id === +c.id).length} promo${c.user_id ? ' · buatanmu' : ''}</div></div></div>`).join('')}</div>`
});

/* ---------- Notifikasi ---------- */
V.notifications = () => ({
  html: `<div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2"><h1 class="h4 fw-bold m-0">Notifikasi</h1><div class="d-flex gap-2"><button class="btn btn-soft" data-act="read-all">${ic('check-check')}Tandai dibaca</button><button class="btn btn-soft" data-act="clear-notif">${ic('trash-2')}Bersihkan</button></div></div><div class="card px-3" id="nlist"><div class="skeleton my-3" style="height:140px"></div></div>`,
  async after() {
    try {
      const { notifications: n } = await api('notifications');
      const box = $('#nlist'); if (!box) return;
      box.innerHTML = n.length ? n.map(x => `<a class="row-item" href="${x.promo_id ? '#/promo/' + x.promo_id : '#/notifications'}" data-act="read" data-id="${x.id}"><span class="logo">${ic(x.read_at ? 'mail-open' : 'bell-ring')}</span><div class="min0"><div class="${x.read_at ? '' : 'fw-bold'}">${h(x.title)}</div><div class="small text-secondary">${h(x.body)}</div><div class="small text-secondary">${fmt(x.created_at)} · ${h(x.channels)}</div></div></a>`).join('') : empty('bell-off', 'Belum ada notifikasi', 'Pengingat promo akan muncul di sini.');
      icons();
    } catch (e) { fail(e); }
  }
});

/* ---------- Pengaturan ---------- */
const sw = (key, label, on) => `<div class="form-check form-switch d-flex justify-content-between ps-0 py-1"><label class="form-check-label" for="p_${key}">${label}</label><input class="form-check-input ms-2" type="checkbox" role="switch" id="p_${key}" data-pref="${key}" ${on ? 'checked' : ''}></div>`;
V.settings = () => {
  const u = S.user, p = u.prefs;
  const zones = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [u.timezone, 'Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'UTC'];
  if (!zones.includes(u.timezone)) zones.unshift(u.timezone);
  return {
    html: `<h1 class="h4 fw-bold mb-3">Pengaturan</h1><div class="row g-3">
  <div class="col-lg-6">
    <div class="card p-3 mb-3"><h2 class="h6 fw-bold">Profil</h2><form id="profileForm" class="row g-2">
      <div class="col-12"><label class="form-label">Nama</label><input class="form-control" name="name" value="${h(u.name)}" required maxlength="100"></div>
      <div class="col-12"><label class="form-label">Email</label><input class="form-control" type="email" name="email" value="${h(u.email)}" required></div>
      <div class="col-12"><label class="form-label">Password saat ini (hanya bila ganti email)</label><input class="form-control" type="password" name="current_password" autocomplete="current-password"></div>
      <div class="col-12"><label class="form-label">Foto profil</label><input class="form-control" type="file" name="avatar" accept="image/*"></div>
      <div class="col-12"><button class="btn btn-primary">Simpan profil</button></div></form></div>
    <div class="card p-3 mb-3"><h2 class="h6 fw-bold">Ganti password</h2><form id="passForm" class="row g-2">
      <div class="col-12"><input class="form-control" type="password" name="current_password" placeholder="Password saat ini" required autocomplete="current-password"></div>
      <div class="col-12"><input class="form-control" type="password" name="password" placeholder="Password baru" required minlength="8" autocomplete="new-password"></div>
      <div class="col-12"><button class="btn btn-soft">Ubah password</button></div></form></div>
    <div class="card p-3"><h2 class="h6 fw-bold">Zona waktu</h2>
      <div class="form-check form-switch d-flex justify-content-between ps-0 mb-2"><label class="form-check-label" for="tzauto">Otomatis dari perangkat</label><input class="form-check-input" type="checkbox" role="switch" id="tzauto" data-tzauto ${u.tz_auto ? 'checked' : ''}></div>
      <select class="form-select" data-tz ${u.tz_auto ? 'disabled' : ''} aria-label="Zona waktu">${opts(zones.map(z => [z, z]), u.timezone)}</select></div>
  </div>
  <div class="col-lg-6">
    <div class="card p-3 mb-3"><h2 class="h6 fw-bold">Cara diberi tahu</h2>
      ${sw('inapp', 'Pop-up di dalam website', p.inapp)}${sw('sound', 'Suara notifikasi', p.sound)}${sw('push', 'Browser push notification', p.push)}
      ${sw('email', 'Email' + (S.emailEnabled ? '' : ' <small class="text-secondary">(belum diaktifkan admin)</small>'), p.email)}
      <div id="pushState" class="small text-secondary my-2"></div>
      <div class="d-flex flex-wrap gap-2"><button class="btn btn-primary" data-act="push-on">${ic('bell-plus')}Aktifkan push di perangkat ini</button><button class="btn btn-soft" data-act="push-off">Matikan di perangkat ini</button><button class="btn btn-soft" data-act="test">${ic('send')}Kirim tes</button></div></div>
    <div class="card p-3 mb-3"><h2 class="h6 fw-bold">Pengingat otomatis</h2>${[['start', 'Saat promo dimulai'], ['d7', '7 hari sebelum berakhir'], ['d3', '3 hari sebelum berakhir'], ['d1', '1 hari sebelum berakhir'], ['h1', '1 jam sebelum berakhir'], ['low_quota', 'Kuota hampir habis (sisa 20%)'], ['expired', 'Saat promo berakhir']].map(([k, l]) => sw(k, l, p[k])).join('')}</div>
    <div class="card p-3 mb-3"><h2 class="h6 fw-bold">Data</h2>
      <div class="d-flex flex-wrap gap-2 mb-3"><a class="btn btn-soft" href="api.php?r=export.csv">${ic('file-down')}Export CSV</a><a class="btn btn-soft" href="api.php?r=export.xlsx">${ic('sheet')}Export Excel</a><a class="btn btn-soft" href="api.php?r=backup">${ic('database-backup')}Backup</a></div>
      <form id="importForm" class="mb-3"><label class="form-label">Import CSV / Excel (kolom sama seperti hasil export)</label><div class="input-group"><input class="form-control" type="file" name="file" accept=".csv,.xlsx" required><button class="btn btn-soft">Import</button></div></form>
      <form id="restoreForm"><label class="form-label">Restore dari file backup (.json)</label><div class="input-group"><input class="form-control" type="file" name="file" accept=".json" required><button class="btn btn-soft">Restore</button></div>
      <div class="form-check mt-2"><input class="form-check-input" type="checkbox" name="replace" value="1" id="rep"><label class="form-check-label" for="rep">Ganti semua promo saya (bukan digabung)</label></div></form></div>
    <div class="card p-3"><h2 class="h6 fw-bold">Aplikasi</h2><p class="small text-secondary">Pasang di HP: buka menu browser, pilih "Tambahkan ke layar utama". Data tersinkron otomatis di semua perangkat yang login dengan akun ini.</p><div class="d-flex gap-2 flex-wrap"><button class="btn btn-soft d-none" data-act="install" id="installBtn">${ic('download')}Pasang aplikasi</button><button class="btn btn-outline-danger" data-act="logout">${ic('log-out')}Keluar</button></div></div>
  </div></div>`,
    after() { pushStatus(); if (S.installEvent) $('#installBtn').classList.remove('d-none'); }
  };
};

/* ---------- Form promo (modal) ---------- */
function promoForm(p) {
  const s = p ? parts(p.starts_at) : { date: today() }, e = p ? parts(p.ends_at) : { date: addDays(today(), 7), time: '23:59' };
  const inp = (name, label, val, attr = '', col = 'col-md-6') => `<div class="${col}"><label class="form-label" for="f_${name}">${label}</label><input class="form-control" id="f_${name}" name="${name}" value="${h(val ?? '')}" ${attr}><div class="invalid-feedback"></div></div>`;
  const area = (name, label, val) => `<div class="col-12"><label class="form-label" for="f_${name}">${label}</label><textarea class="form-control" id="f_${name}" name="${name}" rows="3" maxlength="5000">${h(val || '')}</textarea><div class="invalid-feedback"></div></div>`;
  const file = (name, label, url) => `<div class="col-md-6"><label class="form-label" for="f_${name}">${label}</label><input class="form-control" id="f_${name}" type="file" name="${name}" accept="image/jpeg,image/png,image/webp,image/gif"><div class="invalid-feedback"></div><img data-preview="${name}" src="${h(url || '')}" alt="" class="mt-2 rounded ${url ? '' : 'd-none'}" style="max-height:80px;max-width:100%">${url ? `<div class="form-check"><input class="form-check-input" type="checkbox" name="remove_${name}" value="1" id="rm_${name}"><label class="form-check-label small" for="rm_${name}">Hapus gambar</label></div>` : ''}</div>`;
  openModal(`${modalHead(p ? 'Edit promo' : 'Tambah promo')}<form id="promoForm" class="d-flex flex-column min-vh-0 overflow-hidden" novalidate>
  <div class="modal-body"><div class="row g-3">${p ? `<input type="hidden" name="id" value="${p.id}">` : ''}
    ${inp('name', 'Nama promo *', p?.name, 'required maxlength="160"')}${inp('store', 'Nama toko *', p ? p.store : [...S.promos].sort((a, b) => b.id - a.id).find(x => x.store)?.store, 'required maxlength="120" list="tokoList" autocomplete="off"')}
    <datalist id="tokoList">${[...new Set(S.promos.map(x => x.store).filter(Boolean))].map(m => `<option value="${h(m)}">`).join('')}</datalist>${inp('merchant', 'Dibuat di sistem *', p?.merchant, 'required maxlength="120" list="sistemList" placeholder="Nama kasir, marketplace, dll."')}
    <datalist id="sistemList">${[...new Set(S.promos.map(x => x.merchant))].map(m => `<option value="${h(m)}">`).join('')}</datalist>
    <div class="col-md-6"><label class="form-label" for="f_discount_type">Jenis diskon *</label><select class="form-select" id="f_discount_type" name="discount_type">${opts(Object.entries(DT), p?.discount_type || 'percent')}</select><div class="invalid-feedback"></div></div>
    <div class="col-md-6" id="valueBox">${inp('discount_value', 'Nilai cashback (% atau Rp)', p ? +p.discount_value : '', 'type="number" min="0" step="any"', 'w-100')}</div>
    <div class="col-12" id="itemBox"><label class="form-label" id="itemTitle"></label><div id="itemRows" class="d-grid gap-2"></div>
      <div class="text-danger small mt-1" id="itemErr"></div><button type="button" class="btn btn-soft w-100 mt-2" data-act="item-add">${ic('plus')}Tambah produk</button></div>
    ${inp('start_date', 'Tanggal mulai *', s.date, 'type="date" required', 'col-md-4')}${inp('end_date', 'Tanggal berakhir *', e.date, 'type="date" required', 'col-md-4')}${inp('end_time', 'Jam berakhir *', e.time, 'type="time" required', 'col-md-4')}
    ${p ? '' : area('notes', 'Catatan', '')}
    <div class="col-12"><button type="button" class="btn btn-soft w-100" data-bs-toggle="collapse" data-bs-target="#moreFields" aria-expanded="false">${ic('chevron-down')}Detail lainnya</button></div>
    <div class="col-12 collapse" id="moreFields"><div class="row g-3">
    ${inp('code', 'Kode promo', p?.code, 'maxlength="80"')}
    <div class="col-md-6"><label class="form-label" for="f_category_id">Kategori</label><select class="form-select" id="f_category_id" name="category_id">${opts([['', 'Pilih kategori'], ...S.categories.map(c => [c.id, c.name])], p?.category_id || '')}</select></div>
    ${file('logo', 'Logo', p?.logo_url)}${file('banner', 'Banner promo', p?.banner_url)}
    ${area('description', 'Deskripsi', p?.description)}${area('terms', 'Syarat dan ketentuan', p?.terms)}
    ${inp('url', 'Link promo di sistem asal', p?.url, 'inputmode="url" placeholder="https://"', 'col-12')}
    ${inp('quota', 'Total kuota (opsional)', p?.quota, 'type="number" min="0"', 'col-6 col-md-4')}${inp('quota_left', 'Sisa kuota', p?.quota_left, 'type="number" min="0"', 'col-6 col-md-4')}
    <div class="col-md-4"><label class="form-label" for="f_status">Status</label><select class="form-select" id="f_status" name="status">${opts([['aktif', 'Aktif'], ['nonaktif', 'Nonaktif']], p?.status || 'aktif')}</select></div>
    </div></div>
  </div></div>
  <div class="modal-footer"><button type="button" class="btn btn-soft" data-bs-dismiss="modal">Batal</button><button class="btn btn-primary">${ic('save')}Simpan</button></div></form>`);
  S.items = p?.items.length ? { [p.discount_type]: p.items.map(r => ({ ...r })) } : {};
  S.itemType = null;
  showItems();
}

/* ---------- Baris barang pada form promo ---------- */
const UNITS = ['pcs', 'krt', 'dus', 'pak', 'lusin', 'renceng', 'sachet', 'btl', 'kg', 'liter'];
const unitOptions = v => UNITS.map(u => `<option${u === v ? ' selected' : ''}>${u}</option>`).join('');
const ITEM_COLS = {
  percent: ['Barang yang didiskon', [['name', 'Nama barang', 'col-12'], ['barcode', 'Barcode (opsional)', 'col-8'], ['value', 'Diskon %', 'col-4', 'min="0.01" max="100" step="any"']]],
  amount: ['Barang yang didiskon', [['name', 'Nama barang', 'col-12'], ['barcode', 'Barcode (opsional)', 'col-7'], ['value', 'Potongan Rp', 'col-5', 'min="1" step="any"']]],
  bogo: ['Beli apa, gratis apa', [['buy', 'Beli barang', 'col-12'], ['buy_barcode', 'Barcode barang dibeli (opsional)', 'col-12'], ['buy_qty', 'Jumlah', 'col-6', 'min="1" step="1"'], ['buy_unit', 'Satuan', 'col-6'], ['free', 'Gratis barang', 'col-12'], ['free_barcode', 'Barcode barang gratis (opsional)', 'col-12'], ['free_qty', 'Jumlah', 'col-6', 'min="1" step="1"'], ['free_unit', 'Satuan', 'col-6']]],
  min_spend: ['Total belanja, gratis apa', [['min', 'Minimal total belanja (Rp)', 'col-12', 'min="1" step="any"'], ['free', 'Gratis barang', 'col-12'], ['free_barcode', 'Barcode barang gratis (opsional)', 'col-12'], ['free_qty', 'Jumlah', 'col-6', 'min="1" step="1"'], ['free_unit', 'Satuan', 'col-6']]],
};
const NUM_COLS = ['value', 'buy_qty', 'free_qty', 'min'];
const readItems = () => $$('#itemRows [data-row]').map(row => Object.fromEntries($$('[data-k]', row).map(i => [i.dataset.k, i.value.trim()])));
function showItems() {
  const type = $('#f_discount_type').value, def = ITEM_COLS[type];
  if (S.itemType && ITEM_COLS[S.itemType]) S.items[S.itemType] = readItems();
  S.itemType = type;
  $('#itemBox').classList.toggle('d-none', !def);
  $('#valueBox').classList.toggle('d-none', type !== 'cashback');
  $('#itemRows').innerHTML = ''; $('#itemErr').textContent = '';
  if (!def) return;
  $('#itemTitle').textContent = def[0] + ' *';
  (S.items[type]?.length ? S.items[type] : [{}]).forEach(addItem);
}
function addItem(data = {}) {
  const cols = ITEM_COLS[S.itemType][1], row = document.createElement('div');
  row.className = 'border rounded-3 p-2'; row.dataset.row = '';
  row.innerHTML = `<div class="row g-2">${cols.map(([k, label, col, custom]) => { if (k.endsWith('_unit')) return `<div class="${col}"><select class="form-select" data-k="${k}" aria-label="${label}">${unitOptions(data[k])}</select></div>`; const bar = k.endsWith('barcode'), attr = custom || (bar ? 'maxlength="64" autocomplete="off"' : 'maxlength="120"'); return `<div class="${col}"><input class="form-control" data-k="${k}" type="${NUM_COLS.includes(k) ? 'number' : 'text'}" ${attr} ${bar ? '' : 'required'} placeholder="${label}" aria-label="${label}" value="${h(data[k] ?? (k.endsWith('_qty') ? 1 : ''))}"></div>`; }).join('')}</div>
    <button type="button" class="btn btn-link btn-sm text-danger p-0 mt-1" data-act="item-del">Hapus baris</button>`;
  $('#itemRows').append(row);
}

/* ---------- Barang yang belum dibuatkan promo ---------- */
V.pending = () => ({
  html: `<h1 class="h4 fw-bold mb-3">Barang belum dipromo</h1>
  <form id="pendingForm" class="card p-3 mb-3" novalidate><div id="pendRows" class="d-grid gap-2">${pendingRow()}</div>
    <div class="d-flex gap-2 mt-2 flex-wrap"><button type="button" class="btn btn-soft" data-act="pend-row">${ic('plus')}Tambah produk</button><button class="btn btn-primary ms-auto">${ic('save')}Catat</button></div></form>
  ${S.pending.length ? `<div class="d-flex justify-content-between align-items-center gap-2 mb-2"><div class="form-check"><input class="form-check-input" type="checkbox" id="pendAll"><label class="form-check-label" for="pendAll">Pilih semua (${S.pending.length})</label></div><button class="btn btn-accent" data-act="pend-promo">${ic('ticket-percent')}Buat promo</button></div>
  <div class="card px-3">${S.pending.map(x => `<div class="row-item"><input class="form-check-input flex-shrink-0" type="checkbox" data-pick value="${x.id}" aria-label="Pilih ${h(x.name)}">${x.photo_url ? `<a href="${h(x.photo_url)}" target="_blank" rel="noopener"><img class="logo" src="${h(x.photo_url)}" alt="Foto ${h(x.name)}" loading="lazy" style="object-fit:cover"></a>` : `<span class="logo">${ic('package')}</span>`}<div class="min0 flex-grow-1"><div class="fw-bold text-break">${h(x.name)}</div><div class="small">${[x.date_in && 'Masuk ' + keyLabel(x.date_in, { day: 'numeric', month: 'short', year: 'numeric' }), stockText(x)].filter(Boolean).map(h).join(' · ')}</div><div class="small text-secondary text-break">${[x.barcode, x.note].filter(Boolean).map(h).join(' · ')}</div></div><div class="d-flex flex-column flex-sm-row gap-1"><button class="btn btn-soft btn-sm" data-act="pend-promo" data-id="${x.id}">Promo</button><button class="btn btn-soft btn-sm" data-act="pend-edit" data-id="${x.id}" aria-label="Edit">${ic('pencil')}</button><button class="btn btn-soft btn-sm" data-act="pend-del" data-id="${x.id}" aria-label="Hapus">${ic('trash-2')}</button></div></div>`).join('')}</div>`
      : `<div class="card">${empty('package', 'Belum ada barang', 'Catat barang yang belum dibuatkan promo di form atas.')}</div>`}`
});
function stockText(x) {
  const parts = [[x.qty_left, x.unit], [x.qty_left2, x.unit2]].filter(([n]) => n !== null).map(a => a.join(' '));
  return parts.length ? 'Sisa ' + parts.join(' dan ') : '';
}
function pendingFields(x, attr) {
  const f = (k, label, col, more, val) => `<div class="${col}"><label class="form-label small mb-1 w-100">${label}<input class="form-control mt-1" ${attr(k)} value="${h(val ?? '')}" autocomplete="off" ${more}></label></div>`;
  const sel = (k, label, val) => `<div class="col-5 col-md-2"><label class="form-label small mb-1 w-100">${label}<select class="form-select mt-1" ${attr(k)}>${unitOptions(val)}</select></label></div>`;
  return f('name', 'Nama barang *', 'col-12 col-md-5', 'maxlength="120"', x.name) + f('barcode', 'Barcode', 'col-12 col-md-3', 'maxlength="64"', x.barcode) + f('note', 'Catatan', 'col-12 col-md-4', 'maxlength="200"', x.note)
    + f('date_in', 'Tanggal masuk', 'col-7 col-md-4', 'type="date"', x.date_in) + f('qty_left', 'Sisa', 'col-7 col-md-2', 'type="number" min="0" step="1" inputmode="numeric"', x.qty_left) + sel('unit', 'Satuan', x.unit)
    + f('qty_left2', 'Sisa tambahan (opsional)', 'col-7 col-md-2', 'type="number" min="0" step="1" inputmode="numeric"', x.qty_left2) + sel('unit2', 'Satuan', x.unit2);
}
const photoInput = attr => `<div class="col-12 col-md-5"><label class="form-label small mb-1 w-100">Foto barang<input class="form-control mt-1" type="file" accept="image/jpeg,image/png,image/webp,image/gif" ${attr}></label></div>`;
function pendingRow() {
  return `<div class="row g-2 border-bottom pb-2">${pendingFields({ date_in: today() }, k => `data-p="${k}"`)}${photoInput('')}</div>`;
}
function pendingEdit(x) {
  openModal(`${modalHead('Edit barang')}<form id="pendEditForm" class="d-flex flex-column min-vh-0 overflow-hidden"><div class="modal-body"><div class="row g-2"><input type="hidden" name="id" value="${x.id}">
    ${pendingFields(x, k => `name="${k}"${k === 'name' ? ' required' : ''}`)}${photoInput('name="photo"')}
    ${x.photo_url ? `<div class="col-12"><img src="${h(x.photo_url)}" alt="" class="rounded" style="max-height:120px;max-width:100%"><div class="form-check"><input class="form-check-input" type="checkbox" name="remove_photo" value="1" id="rmPhoto"><label class="form-check-label small" for="rmPhoto">Hapus foto</label></div></div>` : ''}
  </div></div><div class="modal-footer"><button type="button" class="btn btn-soft" data-bs-dismiss="modal">Batal</button><button class="btn btn-primary">${ic('save')}Simpan</button></div></form>`);
}
const addPendingRow = () => { if ($$('#pendRows > div').length < 100) $('#pendRows').insertAdjacentHTML('beforeend', pendingRow()); };
function promoFromPending(list) {
  promoForm(null);
  const rows = list.map(x => ({ name: x.name, barcode: x.barcode }));
  S.items = { percent: rows, amount: rows.map(r => ({ ...r })), bogo: list.map(x => ({ buy: x.name, buy_barcode: x.barcode })), min_spend: list.map(x => ({ free: x.name, free_barcode: x.barcode })) };
  S.itemType = null; showItems();
  $('#promoForm').insertAdjacentHTML('afterbegin', `<input type="hidden" name="pending_ids" value="${list.map(x => x.id).join(',')}">`);
}
