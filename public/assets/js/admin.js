'use strict';
const table = (head, rows) => `<div class="card table-responsive"><table class="table align-middle mb-0"><thead><tr>${head.map(x => `<th class="small text-secondary">${x}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${head.length}" class="text-center text-secondary py-4">Belum ada data</td></tr>`}</tbody></table></div>`;
const utc = s => s ? fmt(s.replace(' ', 'T') + (s.endsWith('Z') ? '' : 'Z')) : '-';
const ADMIN_TABS = [['stats', 'Statistik'], ['users', 'Pengguna'], ['categories', 'Kategori'], ['banners', 'Banner'], ['notifications', 'Notifikasi'], ['activity', 'Aktivitas'], ['settings', 'Pengaturan']];
const A = { users: [], banners: [] };

V.admin = (tab = 'stats') => {
  if (S.user.role !== 'admin') return { html: `<div class="card">${empty('lock', 'Khusus admin', 'Akunmu tidak punya akses.')}</div>` };
  if (!ADMIN_TABS.some(t => t[0] === tab)) tab = 'stats';
  return {
    html: `<h1 class="h4 fw-bold mb-3">Admin</h1><div class="d-flex gap-2 overflow-auto pb-2 mb-3">${ADMIN_TABS.map(([k, l]) => `<a class="btn btn-soft btn-sm text-nowrap ${k === tab ? 'active' : ''}" href="#/admin/${k}">${l}</a>`).join('')}</div><div id="adm"><div class="skeleton" style="height:220px"></div></div>`,
    async after() {
      try {
        const html = await adminTab[tab]();
        const box = $('#adm'); if (!box) return;
        box.innerHTML = html.html || html; icons(); html.after?.();
      } catch (e) { fail(e); }
    }
  };
};
const adminTab = {
  async stats() {
    const d = await api('admin.stats');
    const s = (n, l, i) => `<div class="col-6 col-lg-3"><div class="card stat"><span class="ico">${ic(i)}</span><div><b>${n}</b><span class="small text-secondary">${l}</span></div></div></div>`;
    const stale = !d.cron_last_run || Date.now() - Date.parse(d.cron_last_run) > 5 * 60000;
    return {
      html: `${stale ? `<div class="alert alert-warning">Cron Job belum berjalan${d.cron_last_run ? ' sejak ' + fmt(d.cron_last_run) : ''}. Pengingat hanya terkirim saat pengguna membuka website. Periksa job di Supabase Cron.</div>` : `<div class="alert alert-success">Cron berjalan, terakhir ${fmt(d.cron_last_run)}.</div>`}
      <div class="row g-3 mb-3">${s(d.users, 'Total pengguna', 'users')}${s(d.active_users, 'Pengguna aktif', 'user-check')}${s(d.promos, 'Promo terdaftar', 'ticket-percent')}${s(d.running, 'Promo berjalan', 'activity')}${s(d.notifications, 'Notifikasi terkirim', 'bell')}${s(d.devices, 'Perangkat push', 'smartphone')}</div>
      <div class="card p-3"><div style="height:260px"><canvas id="achart"></canvas></div></div>`,
      after() {
        const months = [...new Set([...d.monthly, ...d.promo_monthly].map(x => x.m))].sort().slice(-12);
        const get = a => months.map(m => +(a.find(x => x.m === m)?.n || 0));
        S.charts.push(new Chart($('#achart'), { type: 'bar', data: { labels: months, datasets: [{ label: 'Pengguna baru', data: get(d.monthly), backgroundColor: '#7C5CFF', borderRadius: 6 }, { label: 'Promo baru', data: get(d.promo_monthly), backgroundColor: '#F97316', borderRadius: 6 }] }, options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } } }));
      }
    };
  },
  async users() {
    A.users = (await api('admin.users')).users;
    return `<button class="btn btn-primary mb-3" data-act="user-edit" data-id="0">${ic('user-plus')}Tambah pengguna</button>` + table(['Nama', 'Peran', 'Status', 'Promo', 'Login terakhir', ''], A.users.map(u => `<tr><td><b>${h(u.name)}</b><div class="small text-secondary">${h(u.email)}</div></td><td>${h(u.role)}</td><td><span class="pill st-${+u.is_active ? 'active' : 'expired'}">${+u.is_active ? 'Aktif' : 'Nonaktif'}</span></td><td>${u.promos}</td><td class="small">${utc(u.last_login_at)}</td><td class="text-nowrap"><button class="btn btn-sm btn-soft" data-act="user-edit" data-id="${u.id}" aria-label="Edit">${ic('pencil')}</button> <button class="btn btn-sm btn-soft" data-act="user-del" data-id="${u.id}" aria-label="Hapus">${ic('trash-2')}</button></td></tr>`).join(''));
  },
  async categories() {
    return `<button class="btn btn-primary mb-3" data-act="cat-new" data-admin="1">${ic('plus')}Kategori global</button>` + table(['Kategori', 'Warna', ''], S.categories.filter(c => !c.user_id).map(c => `<tr><td>${ic(c.icon)} ${h(c.name)}</td><td><span style="display:inline-block;width:18px;height:18px;border-radius:5px;background:${h(c.color)}"></span></td><td class="text-end"><button class="btn btn-sm btn-soft" data-act="cat-edit" data-admin="1" data-id="${c.id}" aria-label="Edit">${ic('pencil')}</button> <button class="btn btn-sm btn-soft" data-act="cat-del" data-admin="1" data-id="${c.id}" aria-label="Hapus">${ic('trash-2')}</button></td></tr>`).join(''));
  },
  async banners() {
    A.banners = (await api('admin.banners')).banners;
    return `<button class="btn btn-primary mb-3" data-act="banner-edit" data-id="0">${ic('plus')}Tambah banner</button>` + table(['Banner', 'Status', ''], A.banners.map(b => `<tr><td>${b.image_url ? `<img src="${h(b.image_url)}" alt="" height="36" class="rounded me-2">` : ''}<b>${h(b.title)}</b><div class="small text-secondary">${h(b.subtitle)}</div></td><td>${+b.is_active ? 'Tampil' : 'Disembunyikan'}</td><td class="text-end text-nowrap"><button class="btn btn-sm btn-soft" data-act="banner-edit" data-id="${b.id}" aria-label="Edit">${ic('pencil')}</button> <button class="btn btn-sm btn-soft" data-act="banner-del" data-id="${b.id}" aria-label="Hapus">${ic('trash-2')}</button></td></tr>`).join(''));
  },
  async notifications() {
    const [d, u] = await Promise.all([api('admin.notifications'), api('admin.users')]);
    return `<div class="card p-3 mb-3"><h2 class="h6 fw-bold">Kirim pengumuman</h2><form id="broadcastForm" class="row g-2"><div class="col-md-4"><select class="form-select" name="id">${opts([[0, 'Semua pengguna aktif'], ...u.users.map(x => [x.id, x.email])], 0)}</select></div><div class="col-md-8"><input class="form-control" name="title" placeholder="Judul" maxlength="200" required></div><div class="col-12"><textarea class="form-control" name="body" placeholder="Isi pesan" maxlength="500" required></textarea></div><div class="col-12"><button class="btn btn-primary">${ic('send')}Kirim</button></div></form></div>
    <p class="small text-secondary">Pengingat menunggu jadwal: <b>${d.pending}</b></p>` + table(['Waktu', 'Pengguna', 'Judul', 'Jalur', 'Dibaca'], d.notifications.map(n => `<tr><td class="small text-nowrap">${utc(n.created_at)}</td><td class="small">${h(n.email)}</td><td>${h(n.title)}</td><td class="small">${h(n.channels)}</td><td>${n.read_at ? 'Ya' : 'Belum'}</td></tr>`).join(''));
  },
  async activity() {
    const d = await api('admin.activity');
    return table(['Waktu', 'Pengguna', 'Aksi', 'Detail', 'IP'], d.logs.map(l => `<tr><td class="small text-nowrap">${utc(l.created_at)}</td><td class="small">${h(l.email || '-')}</td><td>${h(l.action)}</td><td class="small">${h(l.detail)}</td><td class="small">${h(l.ip)}</td></tr>`).join(''));
  },
  async settings() {
    const s = await api('admin.settings');
    const inp = (n, l, v, a = '', c = 'col-md-6') => `<div class="${c}"><label class="form-label">${l}</label><input class="form-control" name="${n}" value="${h(v)}" ${a}></div>`;
    const chk = (n, l, v) => `<div class="col-12 form-check form-switch ms-2"><input class="form-check-input" type="checkbox" name="${n}" value="1" id="s_${n}" ${v === '1' ? 'checked' : ''}><label class="form-check-label" for="s_${n}">${l}</label></div>`;
    return `<form id="siteForm" class="card p-3 row g-3 flex-row m-0 mb-3">${inp('site_name', 'Nama website', s.site_name, 'required maxlength="60"', 'col-12')}${chk('registration_open', 'Pendaftaran pengguna baru dibuka', s.registration_open)}${chk('email_enabled', 'Aktifkan pengiriman email', s.email_enabled)}
      ${inp('mail_from', 'Email pengirim', s.mail_from, 'type="email"')}${inp('smtp_host', 'Host SMTP (kosong = mail() PHP)', s.smtp_host)}${inp('smtp_port', 'Port', s.smtp_port || 587, 'type="number"', 'col-md-3')}
      <div class="col-md-3"><label class="form-label">Keamanan</label><select class="form-select" name="smtp_secure">${opts([['tls', 'STARTTLS'], ['ssl', 'SSL'], ['none', 'Tanpa']], s.smtp_secure || 'tls')}</select></div>
      ${inp('smtp_user', 'User SMTP', s.smtp_user, 'autocomplete="off"', 'col-md-3')}${inp('smtp_pass', 'Password SMTP', '', `type="password" autocomplete="new-password" placeholder="${s.smtp_pass_set ? 'tersimpan' : ''}"`, 'col-md-3')}
      <div class="col-12 d-flex gap-2 flex-wrap"><button class="btn btn-primary">Simpan</button><button type="button" class="btn btn-soft" data-act="email-test">Kirim email tes ke saya</button></div></form>
      <div class="card p-3"><h2 class="h6 fw-bold">Pengingat otomatis</h2><p class="small mb-0">Dijalankan tiap menit oleh Supabase Cron. Status terakhir ada di tab Statistik.</p></div>`;
  }
};
function userForm(u) {
  openModal(`${modalHead(u ? 'Edit pengguna' : 'Tambah pengguna')}<form id="userForm"><div class="modal-body row g-3"><input type="hidden" name="id" value="${u?.id || 0}">
    <div class="col-12"><label class="form-label">Nama</label><input class="form-control" name="name" required value="${h(u?.name || '')}"></div>
    <div class="col-12"><label class="form-label">Email</label><input class="form-control" type="email" name="email" required value="${h(u?.email || '')}"></div>
    <div class="col-12"><label class="form-label">${u ? 'Password baru (kosongkan jika tidak diubah)' : 'Password'}</label><input class="form-control" type="password" name="password" ${u ? '' : 'required'} autocomplete="new-password"></div>
    <div class="col-6"><label class="form-label">Peran</label><select class="form-select" name="role">${opts([['user', 'Pengguna'], ['admin', 'Admin']], u?.role || 'user')}</select></div>
    <div class="col-6"><label class="form-label">Status</label><select class="form-select" name="is_active">${opts([['1', 'Aktif'], ['0', 'Nonaktif']], u ? String(u.is_active) : '1')}</select></div>
    </div><div class="modal-footer"><button class="btn btn-primary">Simpan</button></div></form>`);
}
function bannerForm(b) {
  openModal(`${modalHead(b ? 'Edit banner' : 'Tambah banner')}<form id="bannerForm"><div class="modal-body row g-3"><input type="hidden" name="id" value="${b?.id || 0}">
    <div class="col-12"><label class="form-label">Judul</label><input class="form-control" name="title" required maxlength="120" value="${h(b?.title || '')}"></div>
    <div class="col-12"><label class="form-label">Subjudul</label><input class="form-control" name="subtitle" maxlength="200" value="${h(b?.subtitle || '')}"></div>
    <div class="col-12"><label class="form-label">Link</label><input class="form-control" name="link" value="${h(b?.link || '')}"></div>
    <div class="col-12"><label class="form-label">Gambar</label><input class="form-control" type="file" name="image" accept="image/*"></div>
    <div class="col-12"><select class="form-select" name="is_active">${opts([['1', 'Tampilkan'], ['0', 'Sembunyikan']], b ? String(b.is_active) : '1')}</select></div>
    </div><div class="modal-footer"><button class="btn btn-primary">Simpan</button></div></form>`);
}
