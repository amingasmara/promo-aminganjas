'use strict';
const theme = t => { document.documentElement.dataset.bsTheme = t; store.set('theme', t); };
theme(store.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.installEvent = e; $('#installBtn')?.classList.remove('d-none'); });

/* ---------- Login / daftar ---------- */
function authView(mode = 'login') {
  const reg = mode === 'register';
  BODY.classList.add('auth-bg');
  $('#root').innerHTML = `<main class="container d-grid align-items-center py-4" style="min-height:100vh;max-width:440px"><div class="card p-4 shadow-sm">
    <div class="brand p-0 mb-3"><img src="assets/icons/icon-192.png" alt="">${h(BODY.dataset.site)}</div>
    <h1 class="h4 fw-bold">${reg ? 'Buat akun' : 'Masuk'}</h1><p class="text-secondary">Catat promo dan diingatkan sebelum berakhir.</p>
    <form id="authForm" data-mode="${mode}" class="d-grid gap-3">
      ${reg ? '<div><label class="form-label" for="an">Nama</label><input class="form-control" id="an" name="name" required maxlength="100" autocomplete="name"></div>' : ''}
      <div><label class="form-label" for="ae">Email</label><input class="form-control" id="ae" type="email" name="email" required autocomplete="email"></div>
      <div><label class="form-label" for="ap">Password</label><input class="form-control" id="ap" type="password" name="password" required ${reg ? 'minlength="8" autocomplete="new-password"' : 'autocomplete="current-password"'}>${reg ? '<div class="form-text">Minimal 8 karakter, huruf dan angka.</div>' : ''}</div>
      <div class="alert alert-danger py-2 m-0 d-none" id="authErr"></div>
      <button class="btn btn-primary py-2">${reg ? 'Daftar' : 'Masuk'}</button>
    </form>
    ${BODY.dataset.register === '1' || reg ? `<p class="text-center mt-3 mb-0">${reg ? 'Sudah punya akun?' : 'Belum punya akun?'} <button class="btn btn-link p-0" data-act="auth" data-mode="${reg ? 'login' : 'register'}">${reg ? 'Masuk' : 'Daftar'}</button></p>` : ''}
  </div></main>`;
}

/* ---------- Kerangka aplikasi ---------- */
const NAV = [['dashboard', 'layout-dashboard', 'Dashboard'], ['promos', 'ticket-percent', 'Promo'], ['calendar', 'calendar-days', 'Kalender'], ['pending', 'package', 'Belum Promo'], ['history', 'history', 'Riwayat'], ['categories', 'shapes', 'Kategori'], ['notifications', 'bell', 'Notifikasi'], ['settings', 'settings', 'Pengaturan']];
function shell() {
  const u = S.user;
  $('#root').innerHTML = `<aside class="sidebar"><div class="brand"><img src="assets/icons/icon-192.png" alt="">${h(S.site)}</div><nav aria-label="Menu utama">
      ${NAV.map(([r, i, l]) => `<a class="navlink" href="#/${r}" data-nav="${r}">${ic(i)}${l}</a>`).join('')}
      ${u.role === 'admin' ? `<div class="navhead">ADMIN</div><a class="navlink" href="#/admin" data-nav="admin">${ic('shield')}Admin dashboard</a>` : ''}
    </nav></aside><div class="backdrop" data-act="menu"></div>
    <div class="main"><header class="topbar">
      <button class="btn btn-soft btn-icon d-lg-none" data-act="menu" aria-label="Menu">${ic('menu')}</button>
      <form id="searchForm" class="flex-grow-1" role="search" style="max-width:480px"><input class="form-control" type="search" name="q" placeholder="Cari promo..." aria-label="Pencarian global"></form>
      <button class="btn btn-primary ms-auto d-none d-lg-inline-flex" data-act="new">${ic('plus')}Tambah promo</button>
      <button class="btn btn-soft btn-icon ms-auto ms-lg-0" data-act="theme" aria-label="Ganti tema">${ic('sun-moon')}</button>
      <a class="btn btn-soft btn-icon position-relative" href="#/notifications" aria-label="Notifikasi">${ic('bell')}<span class="badge-dot d-none" id="unread"></span></a>
      <a href="#/settings" class="d-none d-sm-block" aria-label="Profil">${u.avatar_url ? `<img class="avatar" src="${h(u.avatar_url)}" alt="">` : `<span class="avatar">${h(u.name[0].toUpperCase())}</span>`}</a>
    </header><main class="content" id="view"></main></div>
    <nav class="bottomnav" aria-label="Menu bawah"><a href="#/dashboard" data-nav="dashboard">${ic('layout-dashboard')}Beranda</a><a href="#/promos" data-nav="promos">${ic('ticket-percent')}Promo</a><button class="add" data-act="new" aria-label="Tambah promo"><span>${ic('plus')}</span></button><a href="#/calendar" data-nav="calendar">${ic('calendar-days')}Kalender</a><a href="#/settings" data-nav="settings">${ic('settings')}Atur</a></nav>`;
  icons(); badge();
}
function badge() { const b = $('#unread'); if (b) { b.textContent = S.unread > 99 ? '99+' : S.unread; b.classList.toggle('d-none', !S.unread); } }

function render(keepScroll = false) {
  if (!S.user || !$('#view')) return;
  const [path, query] = location.hash.replace(/^#\//, '').split('?');
  let [route, arg] = path.split('/');
  if (!V[route]) route = 'dashboard';
  if (query) {
    const p = new URLSearchParams(query);
    Object.assign(F, { q: '', status: '', category: '', type: '', store: '' });
    for (const k of ['q', 'status', 'category']) if (p.has(k)) F[k] = p.get(k);
    history.replaceState(null, '', '#/' + path);
  }
  S.charts.splice(0).forEach(c => c.destroy());
  const y = scrollY, out = V[route](arg);
  const view = $('#view');
  view.style.animation = keepScroll ? 'none' : '';
  view.innerHTML = out.html;
  $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === (route === 'promo' ? 'promos' : route)));
  BODY.classList.remove('nav-open');
  icons(); out.after?.(); tick();
  scrollTo(0, keepScroll ? y : 0);
}

async function load() {
  const d = await api('data');
  Object.assign(S, { user: d.user, promos: d.promos, categories: d.categories, banners: d.banners, pending: d.pending, memos: d.memos, vapid: d.vapid, site: d.site_name, emailEnabled: d.email_enabled });
}
const refresh = async () => { await load(); render(true); };

async function poll() {
  try {
    const first = S.lastId === null;
    const d = await api('poll', undefined, first ? '' : '&after=' + S.lastId);
    if (!first && d.items.length && S.user.prefs.inapp) {
      d.items.slice(-3).forEach(n => toast(n.body, 'info', n.title, n.promo_id ? '#/promo/' + n.promo_id : '#/notifications'));
      if (S.user.prefs.sound) beep();
    }
    const changed = S.rev !== null && S.rev !== d.rev;
    const newItems = d.items.length > 0;
    S.lastId = d.last_id; S.rev = d.rev; S.unread = d.unread; badge();
    // Sinkron antar perangkat, tanpa mengganggu yang sedang mengetik
    const typing = document.activeElement?.matches('input,textarea,select') || $('.modal.show');
    if (!typing && (changed || (newItems && location.hash.startsWith('#/notifications')))) await refresh();
  } catch { }
}

/* ---------- Push ---------- */
async function pushSub() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}
async function pushStatus() {
  const el = $('#pushState'); if (!el) return;
  if (!isSecureContext) el.textContent = 'Push butuh HTTPS (atau localhost).';
  else if (!('PushManager' in window)) el.textContent = 'Browser ini belum mendukung push. Di iPhone, pasang dulu ke layar utama.';
  else el.textContent = (await pushSub()) ? 'Push aktif di perangkat ini.' : 'Push belum aktif di perangkat ini.';
}
async function pushOn() {
  if (!isSecureContext || !('PushManager' in window)) throw new Error('Push tidak didukung. Gunakan HTTPS; di iPhone pasang ke layar utama dulu.');
  if (await Notification.requestPermission() !== 'granted') throw new Error('Izin notifikasi ditolak. Ubah di pengaturan browser.');
  const reg = await navigator.serviceWorker.ready;
  const raw = atob(S.vapid.replace(/-/g, '+').replace(/_/g, '/'));
  let sub = await reg.pushManager.getSubscription();
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
  const j = sub.toJSON();
  await api('push.subscribe', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
  await api('settings.save', { push: true }); await refresh();
  toast('Push notification aktif di perangkat ini');
}
async function saveSettings(data) { await api('settings.save', data); await refresh(); toast('Pengaturan disimpan'); }

/* ---------- Aksi klik ---------- */
const promoById = id => S.promos.find(p => p.id === +id);
const catById = id => S.categories.find(c => +c.id === +id);
async function done(msg) { await refresh(); toast(msg); }
const ACT = {
  auth: el => authView(el.dataset.mode),
  menu: () => BODY.classList.toggle('nav-open'),
  theme: () => { theme(document.documentElement.dataset.bsTheme === 'dark' ? 'light' : 'dark'); render(true); },
  new: () => promoForm(null),
  edit: el => promoForm(promoById(el.dataset.id)),
  async del(el) {
    const p = promoById(el.dataset.id);
    if (!await ask('Hapus promo?', `"${p.name}" akan dihapus permanen.`)) return;
    await api('promo.delete', { id: p.id });
    if (location.hash.startsWith('#/promo/')) location.hash = '#/promos';
    await done('Promo dihapus');
  },
  async dup(el) { const r = await api('promo.duplicate', { id: el.dataset.id }); await done('Promo diduplikasi'); if (location.hash.startsWith('#/promo/')) location.hash = '#/promo/' + r.id; },
  async fav(el) { const p = promoById(el.dataset.id); await api('promo.favorite', { id: p.id, value: p.is_favorite ? '0' : '1' }); await done(p.is_favorite ? 'Dihapus dari favorit' : 'Ditambahkan ke favorit'); },
  async used(el) { const p = promoById(el.dataset.id); await api('promo.used', { id: p.id, value: p.used_at ? '0' : '1' }); await done(p.used_at ? 'Status digunakan dibatalkan' : 'Ditandai sudah digunakan'); },
  async copy(el) { if (await copyText(el.dataset.text)) toast('Kode disalin'); },
  async share(el) {
    const p = promoById(el.dataset.id);
    const { path } = await api('promo.share', { id: p.id });
    const url = new URL(path, location.href.split('#')[0]).href;
    const text = `${p.name} di ${p.merchant}: ${discount(p)}, sampai ${fmt(p.ends_at)}.${p.code ? ' Kode: ' + p.code : ''}`;
    openModal(`${modalHead('Bagikan promo')}<div class="modal-body"><p>${h(text)}</p><input class="form-control mb-3" readonly value="${h(url)}" aria-label="Tautan"><div class="d-flex gap-2 flex-wrap">
      <button class="btn btn-primary" data-act="copy-link" data-text="${h(text + ' ' + url)}">${ic('link')}Salin</button>
      <a class="btn btn-success" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}">${ic('message-circle')}WhatsApp</a>
      <a class="btn btn-info" target="_blank" rel="noopener" href="https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}">${ic('send')}Telegram</a>
      ${navigator.share ? `<button class="btn btn-soft" data-act="native-share" data-text="${h(text)}" data-url="${h(url)}">${ic('share-2')}Lainnya</button>` : ''}</div></div>`);
  },
  async 'copy-link'(el) { if (await copyText(el.dataset.text)) toast('Tautan disalin'); },
  'native-share': el => navigator.share({ text: el.dataset.text, url: el.dataset.url }).catch(() => { }),
  day(el) { CAL.selected = el.dataset.date; CAL.cursor = el.dataset.date; if (location.hash.startsWith('#/calendar')) render(true); else location.hash = '#/calendar'; },
  'cal-nav'(el) {
    const dir = +el.dataset.dir;
    if (!dir) CAL.cursor = CAL.selected = today();
    else if (CAL.mode === 'week') CAL.cursor = CAL.selected = addDays(CAL.cursor, 7 * dir);
    else { const d = new Date(CAL.cursor.slice(0, 7) + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + dir); CAL.cursor = CAL.selected = d.toISOString().slice(0, 10); }
    render(true);
  },
  'cal-mode'(el) { CAL.mode = el.dataset.mode; CAL.cursor = CAL.selected; render(true); },
  'cat-new': el => openModal(catForm(null, el.dataset.admin)),
  'cat-edit': el => openModal(catForm(catById(el.dataset.id), el.dataset.admin)),
  async 'cat-del'(el) { if (!await ask('Hapus kategori?', 'Promo di dalamnya menjadi tanpa kategori.')) return; await api(el.dataset.admin ? 'admin.category.delete' : 'category.delete', { id: el.dataset.id }); await done('Kategori dihapus'); },
  async 'rm-del'(el) { await api('reminder.delete', { id: el.dataset.id }); await done('Pengingat dihapus'); },
  async read(el) { await api('notifications.read', { id: el.dataset.id }); await poll(); render(true); },
  async 'read-all'() { await api('notifications.read', {}); await poll(); render(true); },
  async 'clear-notif'() { if (!await ask('Hapus semua notifikasi?', 'Notifikasi yang dihapus tidak bisa dikembalikan.')) return; await api('notifications.clear', {}); await poll(); render(true); },
  'push-on': () => pushOn(),
  async 'push-off'() { const s = await pushSub(); if (s) { await api('push.unsubscribe', { endpoint: s.endpoint }); await s.unsubscribe(); } pushStatus(); toast('Push dimatikan di perangkat ini'); },
  async test() { if (S.user.prefs.sound) beep(); const r = await api('notify.test', {}); toast('Tes dikirim lewat: ' + r.channels); await poll(); },
  async install() { S.installEvent?.prompt(); S.installEvent = null; $('#installBtn').classList.add('d-none'); },
  async logout() { const s = await pushSub().catch(() => null); await api('logout', { endpoint: s?.endpoint || '' }); await s?.unsubscribe(); location.href = './'; },
  'user-edit': el => userForm(A.users.find(u => +u.id === +el.dataset.id)),
  async 'user-del'(el) { if (!await ask('Hapus pengguna?', 'Seluruh datanya ikut terhapus permanen.')) return; await api('admin.user.delete', { id: el.dataset.id }); render(true); toast('Pengguna dihapus'); },
  'banner-edit': el => bannerForm(A.banners.find(b => +b.id === +el.dataset.id)),
  async 'banner-del'(el) { if (!await ask('Hapus banner?', 'Banner tidak lagi tampil di dashboard.')) return; await api('admin.banner.delete', { id: el.dataset.id }); await done('Banner dihapus'); },
  async 'email-test'() { await api('admin.email.test', {}); toast('Email tes terkirim'); },
};
Object.assign(ACT, {
  'item-add': () => { if ($$('#itemRows [data-row]').length < 100) { addItem(); $('#itemRows [data-row]:last-child input').focus(); } },
  'item-del': el => { if ($$('#itemRows [data-row]').length > 1) el.closest('[data-row]').remove(); else el.closest('[data-row]').querySelectorAll('input').forEach(i => i.value = i.dataset.k.endsWith('_qty') ? 1 : ''); },
});
// Scanner barcode mengirim Enter: pindah ke isian berikutnya, jangan simpan form
document.addEventListener('keydown', e => {
  const d = e.target.dataset || {};
  if (e.key !== 'Enter' || !(d.k?.endsWith('barcode') || d.p === 'barcode')) return;
  e.preventDefault();
  const all = $$(d.p ? '#pendRows input' : '#itemRows input'); (all[all.indexOf(e.target) + 1] || e.target).focus();
});
Object.assign(ACT, {
  'memo-edit': el => memoEdit(S.memos.find(x => x.id === +el.dataset.id)),
  async 'memo-del'(el) { if (!await ask('Hapus catatan?', `"${S.memos.find(m => m.id === +el.dataset.id)?.title || 'Catatan ini'}" akan dihapus permanen.`)) return; await api('memo.delete', { id: el.dataset.id }); await done('Catatan dihapus'); },
  'pend-row': () => { addPendingRow(); $('#pendRows > :last-child input').focus(); },
  async 'pend-del'(el) { if (!await ask('Hapus barang?', 'Barang dikeluarkan dari daftar Belum Promo.')) return; await api('pending.delete', { id: el.dataset.id }); await done('Barang dihapus'); },
  end: el => {
    const p = S.promos.find(x => x.id === +el.dataset.id);
    const btn = (reason, icon, label) => `<button class="btn btn-soft btn-lg text-start" data-act="end-do" data-id="${p.id}" data-reason="${reason}">${ic(icon)}${label}</button>`;
    openModal(`${modalHead('Akhiri promo')}<div class="modal-body"><p class="fw-bold mb-3">${h(p.name)}${p.store ? ` <span class="text-secondary fw-normal">· ${h(p.store)}</span>` : ''}</p><div class="d-grid gap-2">${btn('stock', 'package-x', 'Barang promo habis')}${btn('bonus', 'gift', 'Bonus habis')}${btn('manual', 'circle-stop', 'Akhiri saja')}</div></div>`);
  },
  async 'end-do'(el) { await api('promo.end', { id: el.dataset.id, reason: el.dataset.reason }); closeModal(); await done('Promo diakhiri'); },
  async reopen(el) { await api('promo.end', { id: el.dataset.id, reason: '' }); await done('Promo diaktifkan lagi'); },
  'live-store': () => { Object.assign(F, { q: '', status: '', category: '', type: '', store: '', sort: 'store' }); render(true); },
  'pend-edit': el => pendingEdit(S.pending.find(x => x.id === +el.dataset.id)),
  'pend-promo': el => {
    const ids = el.dataset.id ? [+el.dataset.id] : $$('[data-pick]:checked').map(i => +i.value);
    if (!ids.length) return toast('Centang barang yang mau dipromokan', 'danger');
    if (ids.length > 100) return toast('Maksimal 100 barang per promo', 'danger');
    promoFromPending(S.pending.filter(x => ids.includes(x.id)));
  },
});
document.addEventListener('change', e => { if (e.target.id === 'pendAll') $$('[data-pick]').forEach(i => i.checked = e.target.checked); });
document.addEventListener('change', e => { if (e.target.id === 'f_discount_type') showItems(); });
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act;
  if (el.tagName === 'A' && act !== 'read') e.preventDefault();
  if (el.tagName === 'BUTTON') e.preventDefault();
  try { await ACT[act]?.(el); } catch (err) { fail(err); }
});

/* ---------- Form ---------- */
/* Perkecil gambar di browser sebelum diunggah (maks sisi 1280 px) */
/** Kompres foto di perangkat sebelum diunggah: sisi terpanjang maks 1280 px, target sekitar 150 KB. */
async function shrink(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.size < 60 * 1024) return file;
  const bmp = await createImageBitmap(file);
  let side = Math.min(1280, Math.max(bmp.width, bmp.height)), blob = null;
  for (const q of [.82, .72, .62, .62]) {
    const k = side / Math.max(bmp.width, bmp.height), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const enc = type => new Promise(r => c.toBlob(r, type, q));
    blob = await enc('image/webp');
    if (blob?.type !== 'image/webp') blob = await enc('image/jpeg'); // peramban tanpa dukungan WebP
    if (blob && blob.size <= 150 * 1024) break;
    if (q === .62) side = Math.round(side * .8);
  }
  bmp.close();
  return blob && blob.size < file.size ? new File([blob], blob.type === 'image/webp' ? 'gambar.webp' : 'gambar.jpg', { type: blob.type }) : file;
}
async function fd(f) {
  const data = new FormData(f);
  for (const [k, v] of [...data]) if (v instanceof File && v.size && (['logo', 'banner', 'avatar', 'image'].includes(k) || k.startsWith('photo'))) data.set(k, await shrink(v));
  return data;
}
const obj = f => Object.fromEntries(new FormData(f));
const memoData = f => ({ ...obj(f), days: $$('[name=day]:checked', f).map(i => i.value).join(',') });
const FORMS = {
  async authForm(f) {
    try { await api(f.dataset.mode, { ...obj(f), timezone: deviceTz }); location.hash = '#/dashboard'; location.reload(); }
    catch (e) { const a = $('#authErr'); a.textContent = e.message; a.classList.remove('d-none'); }
  },
  searchForm(f) { F.q = f.q.value; Object.assign(F, { status: '', category: '', type: '', store: '' }); if (location.hash === '#/promos') render(); else location.hash = '#/promos'; },
  async promoForm(f) {
    $$('.is-invalid', f).forEach(x => x.classList.remove('is-invalid'));
    const invalid = (name, msg) => { const i = f.elements[name]; if (!i) return; i.classList.add('is-invalid'); i.closest('.collapse')?.classList.add('show'); const fb = i.parentElement.querySelector('.invalid-feedback'); if (fb) fb.textContent = msg; };
    for (const i of f.elements) if (i.name && !i.checkValidity()) invalid(i.name, i.validity.valueMissing ? 'Wajib diisi' : 'Isian tidak valid');
    for (const k of ['logo', 'banner']) if (f.elements[k].files[0]?.size > 12 * 1048576) invalid(k, 'Maksimal 12 MB');
    if (f.end_date.value && f.end_date.value < f.start_date.value) invalid('end_date', 'Harus setelah tanggal mulai');
    const hasItems = !!ITEM_COLS[f.discount_type.value];
    if (hasItems) $$('#itemRows [data-k]', f).forEach(i => { if (!i.checkValidity() || (i.required && !i.value.trim())) i.classList.add('is-invalid'); });
    $('#itemErr').textContent = $('#itemRows .is-invalid') ? 'Lengkapi nama barang, jumlah, dan nilainya.' : '';
    if ($('.is-invalid', f)) { $('.is-invalid', f).focus(); return; }
    try { const data = await fd(f); data.set('items', JSON.stringify(hasItems ? readItems() : [])); if (f.discount_type.value !== 'cashback') data.set('discount_value', ''); await api('promo.save', data); closeModal(); await done('Promo disimpan'); }
    catch (e) { Object.entries(e.fields || {}).forEach(([k, m]) => k === 'items' ? $('#itemErr').textContent = m : invalid(k, m)); throw e; }
  },
  async memoForm(f) {
    if (!f.elements.title.value.trim()) return toast('Isi judul catatan', 'danger');
    await api('memo.add', memoData(f)); f.reset(); document.activeElement.blur(); await done('Catatan disimpan');
  },
  async memoEditForm(f) { await api('memo.update', memoData(f)); closeModal(); await done('Catatan diperbarui'); },
  async pendingForm(f) {
    const data = new FormData(), items = [];
    for (const row of $$('#pendRows > div', f)) {
      const item = Object.fromEntries($$('[data-p]', row).map(i => [i.dataset.p, i.value.trim()])), photo = $('[type=file]', row).files[0];
      if (!item.name && !item.barcode && !item.note && !item.qty_left && !item.qty_left2 && !photo) continue;
      if (!item.name) return toast('Nama barang wajib diisi', 'danger');
      if (photo) data.set('photo_' + items.length, await shrink(photo));
      items.push(item);
    }
    if (!items.length) return toast('Nama barang wajib diisi', 'danger');
    if ([...data.values()].reduce((n, x) => n + x.size, 0) > 4 * 1048576) return toast('Total foto terlalu besar. Catat sebagian dulu.', 'danger');
    data.set('items', JSON.stringify(items));
    const r = await api('pending.add', data);
    document.activeElement.blur(); await done(r.added ? `${r.added} barang dicatat` : 'Barang sudah ada di daftar');
  },
  async pendEditForm(f) { await api('pending.update', await fd(f)); closeModal(); await done('Barang disimpan'); },
  async catForm(f) { await api(f.dataset.admin ? 'admin.category.save' : 'category.save', obj(f)); closeModal(); await done('Kategori disimpan'); },
  async reminderForm(f) { await api('reminder.add', { ...obj(f), id: f.dataset.id }); await done('Pengingat ditambahkan'); },
  async noteForm(f) { await api('promo.notes', { ...obj(f), id: f.dataset.id }); document.activeElement.blur(); await done('Catatan disimpan'); },
  async profileForm(f) { await api('profile.save', await fd(f)); await load(); shell(); render(true); toast('Profil disimpan'); },
  async passForm(f) { await api('password.change', obj(f)); f.reset(); toast('Password diubah. Perangkat lain otomatis keluar.'); },
  async importForm(f) {
    const r = await api('import', new FormData(f)); await refresh();
    toast(`${r.imported} promo diimport, ${r.skipped} duplikat dilewati`, r.errors.length && !r.imported ? 'danger' : 'success');
    if (r.errors.length) openModal(`${modalHead('Baris yang gagal diimport')}<div class="modal-body">${r.errors.map(x => `<div>${h(x)}</div>`).join('')}</div>`);
  },
  async restoreForm(f) {
    if (f.replace.checked && !await ask('Ganti semua promo?', 'Semua promo yang ada akan diganti isi backup.', 'Lanjutkan', 'triangle-alert', 'warning')) return;
    const r = await api('restore', new FormData(f)); await done(`${r.restored} promo dipulihkan, ${r.skipped} dilewati`);
  },
  async userForm(f) { await api('admin.user.save', obj(f)); closeModal(); render(true); toast('Pengguna disimpan'); },
  async bannerForm(f) { await api('admin.banner.save', await fd(f)); closeModal(); await done('Banner disimpan'); },
  async broadcastForm(f) { const r = await api('admin.broadcast', obj(f)); f.reset(); toast(`Terkirim ke ${r.sent} pengguna`); render(true); },
  async siteForm(f) { await api('admin.settings.save', obj(f)); await load(); shell(); render(true); toast('Pengaturan website disimpan'); },
};
document.addEventListener('submit', async e => {
  const f = e.target, run = FORMS[f.getAttribute('id')]; if (!run) return;
  e.preventDefault();
  if (f.dataset.busy) return;
  const btn = f.querySelector('button:not([type=button])');
  f.dataset.busy = 1; if (btn) btn.disabled = true;
  try { await run(f); } catch (err) { fail(err); }
  finally { delete f.dataset.busy; if (btn) btn.disabled = false; }
});
document.addEventListener('input', e => {
  const k = e.target.dataset.filter;
  if (k) { F[k] = e.target.value; $('#results').innerHTML = resultHtml(); icons(); tick(); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  try {
    if (t.dataset.pref) {
      if (t.dataset.pref === 'push' && t.checked && !(await pushSub())) return await pushOn();
      await saveSettings({ [t.dataset.pref]: t.checked });
    } else if (t.matches('[data-tzauto]')) await saveSettings(t.checked ? { tz_auto: true, timezone: deviceTz } : { tz_auto: false });
    else if (t.matches('[data-tz]')) await saveSettings({ timezone: t.value });
    else if (t.matches('[data-calcat]')) { CAL.category = t.value; t.blur(); render(true); }
    else if (t.type === 'file') {
      const img = $(`[data-preview="${t.name}"]`);
      if (img && t.files[0]) { img.src = URL.createObjectURL(t.files[0]); img.classList.remove('d-none'); }
    }
  } catch (err) { fail(err); render(true); }
});

(async function start() {
  if (BODY.dataset.auth !== '1') return authView();
  $('#root').innerHTML = `<div class="container py-4"><div class="skeleton mb-3" style="height:56px"></div><div class="row g-3">${'<div class="col-6 col-lg-3"><div class="skeleton" style="height:90px"></div></div>'.repeat(4)}</div><div class="skeleton mt-3" style="height:320px"></div></div>`;
  try {
    await load();
    if (S.user.tz_auto && S.user.timezone !== deviceTz) { await api('settings.save', { timezone: deviceTz }).catch(() => { }); await load(); }
  } catch (e) {
    $('#root').innerHTML = `<div class="container py-5">${empty('wifi-off', 'Gagal memuat data', e.message, '<a class="btn btn-primary" href="./">Coba lagi</a>')}</div>`; icons(); return;
  }
  shell(); render(); await poll();
  setInterval(() => { if (tick() && !$('.modal.show') && !document.activeElement?.matches('input,textarea,select')) { render(true); poll(); } }, 1000);
  setInterval(() => { if (!document.hidden) poll(); }, 20000);
  addEventListener('hashchange', () => { closeModal(); render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
})();
