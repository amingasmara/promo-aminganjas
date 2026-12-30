'use strict';
const BODY = document.body;
const S = { csrf: BODY.dataset.csrf, user: null, promos: [], categories: [], memos: [], banners: [], rev: null, lastId: null, unread: 0, charts: [] };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = n => `<i data-lucide="${h(n)}"></i>`;
const icons = () => lucide.createIcons();
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { } } };

const DT = { percent: 'Persentase', amount: 'Potongan harga', cashback: 'Cashback', free_shipping: 'Gratis ongkir', bogo: 'Beli barang gratis barang', min_spend: 'Total belanja gratis barang' };
const ST = { active: 'Aktif', soon: 'Segera berakhir', expired: 'Berakhir', upcoming: 'Akan datang', used: 'Sudah digunakan', off: 'Nonaktif' };

async function api(route, body, query = '') {
  const opt = { headers: {}, credentials: 'same-origin' };
  if (body !== undefined) {
    opt.method = 'POST';
    opt.headers['X-CSRF-Token'] = S.csrf;
    if (body instanceof FormData) opt.body = body;
    else { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  }
  let res, data;
  try { res = await fetch(`api.php?r=${route}${query}`, opt); data = await res.json(); }
  catch { throw new Error('Tidak bisa terhubung ke server'); }
  if (!res.ok) {
    if ((res.status === 401 && route !== 'login') || res.status === 419) setTimeout(() => location.reload(), 1200);
    const e = new Error(data.error || 'Gagal'); e.fields = data.fields || {}; throw e;
  }
  return data;
}

function toast(msg, type = 'success', title = '', link = '') {
  const el = document.createElement('div');
  el.className = 'toast border-0 shadow';
  el.setAttribute('role', 'alert');
  const icon = { success: 'circle-check', danger: 'circle-alert', info: 'bell' }[type];
  el.innerHTML = `<div class="d-flex p-3 gap-2 align-items-start"><span class="text-${type === 'info' ? 'warning' : type}">${ic(icon)}</span>
    <div class="flex-grow-1 min0">${title ? `<strong class="d-block">${h(title)}</strong>` : ''}${h(msg)}${link ? `<a class="d-block fw-bold" href="${h(link)}">Lihat</a>` : ''}</div>
    <button class="btn-close" data-bs-dismiss="toast" aria-label="Tutup"></button></div>`;
  $('#toasts').append(el); icons();
  el.addEventListener('hidden.bs.toast', () => el.remove());
  new bootstrap.Toast(el, { delay: type === 'info' ? 9000 : 3500 }).show();
}
const fail = e => toast(e.message, 'danger');

function beep() {
  try {
    S.audio ||= new (window.AudioContext || window.webkitAudioContext)();
    S.audio.resume();
    [880, 1175].forEach((f, i) => {
      const o = S.audio.createOscillator(), g = S.audio.createGain(), t = S.audio.currentTime + i * .18;
      o.frequency.value = f; g.gain.setValueAtTime(.001, t); g.gain.exponentialRampToValueAtTime(.25, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .3);
      o.connect(g).connect(S.audio.destination); o.start(t); o.stop(t + .32);
    });
  } catch { }
}

/* ---------- Waktu (mengikuti zona waktu pengguna) ---------- */
const tz = () => S.user.timezone;
const fmtCache = {};
function parts(d) {
  const f = fmtCache[tz()] ||= new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const o = Object.fromEntries(f.formatToParts(new Date(d)).map(p => [p.type, p.value]));
  return { date: `${o.year}-${o.month}-${o.day}`, time: `${o.hour}:${o.minute}` };
}
const fmt = (d, withTime = true) => new Intl.DateTimeFormat('id-ID', { timeZone: tz(), day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) }).format(new Date(d));
const today = () => parts(Date.now()).date;
const addDays = (key, n) => new Date(Date.parse(key + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const keyLabel = (key, opt) => new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', ...opt }).format(new Date(key + 'T12:00:00Z'));

function state(p) {
  const now = Date.now();
  if (p.used_at) return 'used';
  if (p.status === 'nonaktif') return 'off';
  if (Date.parse(p.ends_at) <= now) return 'expired';
  if (Date.parse(p.starts_at) > now) return 'upcoming';
  return Date.parse(p.ends_at) - now <= 3 * 864e5 ? 'soon' : 'active';
}
const isLive = p => ['active', 'soon'].includes(state(p));
const stLabel = p => state(p) === 'off' && p.end_reason ? p.end_reason : ST[state(p)];
const pill = p => `<span class="pill st-${state(p)}">${h(stLabel(p))}</span>`;
const canEnd = p => ['active', 'soon', 'upcoming'].includes(state(p));
const place = p => [p.store, p.merchant].filter(Boolean).join(' · ');
const cat = id => S.categories.find(c => +c.id === +id) || { name: 'Tanpa kategori', color: '#6D4AFF', icon: 'tag' };
const rupiah = n => 'Rp' + Number(n).toLocaleString('id-ID');
function itemText(type, r) {
  const bc = k => r[k] ? ` [${r[k]}]` : '', qty = k => r[k + '_qty'] + (r[k + '_unit'] ? ' ' + r[k + '_unit'] : '');
  switch (type) {
    case 'percent': return `${r.name}${bc('barcode')}: diskon ${r.value}%`;
    case 'amount': return `${r.name}${bc('barcode')}: potongan ${rupiah(r.value)}`;
    case 'bogo': return `Beli ${qty('buy')} ${r.buy}${bc('buy_barcode')}, gratis ${qty('free')} ${r.free}${bc('free_barcode')}`;
    default: return `Belanja ${rupiah(r.min)}, gratis ${qty('free')} ${r.free}${bc('free_barcode')}`;
  }
}
function discount(p) {
  const v = +p.discount_value, list = p.items || [], upTo = new Set(list.map(r => r.value)).size > 1 ? 'hingga ' : '';
  // Satu barang: tulis kalimat lengkap dengan nama barang, jumlah, dan satuannya
  if (list.length === 1 && ['percent', 'amount', 'bogo', 'min_spend'].includes(p.discount_type)) return itemText(p.discount_type, { ...list[0], barcode: '', buy_barcode: '', free_barcode: '' });
  switch (p.discount_type) {
    case 'percent': return `Diskon ${upTo}${v}%`;
    case 'amount': return `Potongan ${upTo}${rupiah(v)}`;
    case 'cashback': return `Cashback ${v <= 100 ? v + '%' : rupiah(v)}`;
    case 'free_shipping': return 'Gratis ongkir';
    case 'min_spend': return `Belanja ${list.length > 1 ? 'mulai ' : ''}${rupiah(v)} gratis barang`;
    default: return list.length === 1 ? `Beli ${[list[0].buy_qty, list[0].buy_unit].filter(Boolean).join(' ')} gratis ${[list[0].free_qty, list[0].free_unit].filter(Boolean).join(' ')}` : list.length ? `Beli gratis (${list.length} produk)` : 'Beli 1 gratis 1';
  }
}
function cdParts(ms) { const s = Math.max(0, Math.floor(ms / 1000)); return [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60]; }
function cdText(ms) { const [d, hh, m, s] = cdParts(ms).map((v, i) => i ? String(v).padStart(2, '0') : v); return (d ? d + 'h ' : '') + `${hh}:${m}:${s}`; }
function countdown(p, boxes = false) {
  const st = state(p);
  if (['expired', 'used', 'off'].includes(st)) return `<span class="text-secondary">${st === 'expired' ? 'Berakhir ' + fmt(p.ends_at, false) : h(stLabel(p))}</span>`;
  const target = st === 'upcoming' ? p.starts_at : p.ends_at;
  if (boxes) return `<div class="cd-boxes" data-cd="${h(target)}">${['Hari', 'Jam', 'Menit', 'Detik'].map(l => `<div><b>--</b><small>${l}</small></div>`).join('')}</div>`;
  return `<span class="countdown" data-cd="${h(target)}" data-prefix="${st === 'upcoming' ? 'Mulai ' : ''}">--</span>`;
}
function tick() {
  let crossed = false;
  $$('[data-cd]').forEach(el => {
    const ms = Date.parse(el.dataset.cd) - Date.now();
    if (ms <= 0 && !el.dataset.done) { el.dataset.done = 1; crossed = true; }
    if (el.classList.contains('cd-boxes')) cdParts(ms).forEach((v, i) => el.children[i].firstElementChild.textContent = String(v).padStart(2, '0'));
    else el.textContent = el.dataset.prefix + cdText(ms);
  });
  return crossed;
}

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); }
  catch {
    const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; (($('.modal.show')) || BODY).append(a); a.select();
    const ok = document.execCommand('copy'); a.remove();
    if (!ok) { prompt('Salin manual:', t); return false; }
  }
  return true;
}
function openModal(html) {
  $('#modalContent').innerHTML = html; icons();
  bootstrap.Modal.getOrCreateInstance('#modal').show();
}
const closeModal = () => bootstrap.Modal.getOrCreateInstance('#modal').hide();
/** Dialog konfirmasi bergaya aplikasi, pengganti confirm() bawaan browser. */
function ask(title, text = '', ok = 'Hapus', icon = 'trash-2', tone = 'danger') {
  return new Promise(resolve => {
    const box = document.createElement('div');
    box.className = 'modal fade'; box.id = 'ask'; box.tabIndex = -1; box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-labelledby', 'askTitle');
    box.innerHTML = `<div class="modal-dialog modal-dialog-centered ask-dialog"><div class="modal-content"><div class="modal-body text-center p-4"><div class="ask-ico text-${tone} bg-${tone}-subtle">${ic(icon)}</div><h2 class="h5 fw-bold text-break" id="askTitle">${h(title)}</h2><p class="text-secondary text-break mb-4">${h(text)}</p><div class="d-flex gap-2"><button type="button" class="btn btn-soft btn-lg flex-fill" data-bs-dismiss="modal">Batal</button><button type="button" class="btn btn-${tone} btn-lg flex-fill" data-ok>${h(ok)}</button></div></div></div></div>`;
    document.body.append(box); icons();
    const modal = new bootstrap.Modal(box); let yes = false;
    box.addEventListener('click', e => { if (e.target.closest('[data-ok]')) { yes = true; modal.hide(); } });
    box.addEventListener('shown.bs.modal', () => box.querySelector('[data-bs-dismiss]').focus());
    box.addEventListener('hidden.bs.modal', () => { modal.dispose(); box.remove(); resolve(yes); });
    modal.show();
  });
}
const modalHead = t => `<div class="modal-header"><h2 class="modal-title h5 fw-bold">${h(t)}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Tutup"></button></div>`;
const empty = (icon, title, text, action = '') => `<div class="empty"><div class="ico">${ic(icon)}</div><h3 class="h6 fw-bold text-body">${h(title)}</h3><p class="mb-3">${h(text)}</p>${action}</div>`;
const addBtn = `<button class="btn btn-primary" data-act="new">${ic('plus')}Tambah promo</button>`;
