<?php
declare(strict_types=1);

function admin_route(string $r, array $in, array $me): array
{
    if ($me['role'] !== 'admin') throw new ApiError('Khusus admin', 403);
    $post = $_SERVER['REQUEST_METHOD'] === 'POST';
    $s = fn(string $k) => trim((string)(is_scalar($in[$k] ?? '') ? ($in[$k] ?? '') : ''));
    $id = (int)($in['id'] ?? 0);
    switch ($r) {
        case 'admin.stats':
            return [
                'users' => (int)val('SELECT COUNT(*) FROM users'), 'active_users' => (int)val('SELECT COUNT(*) FROM users WHERE is_active=1'),
                'promos' => (int)val('SELECT COUNT(*) FROM promos'), 'running' => (int)val('SELECT COUNT(*) FROM promos WHERE starts_at<=? AND ends_at>?', [now_utc(), now_utc()]),
                'notifications' => (int)val('SELECT COUNT(*) FROM notifications'), 'devices' => (int)val('SELECT COUNT(*) FROM push_subscriptions'),
                'monthly' => rows("SELECT to_char(created_at,'YYYY-MM') m, COUNT(*) n FROM users GROUP BY m ORDER BY m DESC LIMIT 12"),
                'promo_monthly' => rows("SELECT to_char(created_at,'YYYY-MM') m, COUNT(*) n FROM promos GROUP BY m ORDER BY m DESC LIMIT 12"),
                'cron_last_run' => iso(setting('cron_last_run') ?: null),
            ];
        case 'admin.users':
            return ['users' => rows('SELECT u.id,u.name,u.email,u.role,u.is_active,u.last_login_at,u.created_at,(SELECT COUNT(*) FROM promos p WHERE p.user_id=u.id) promos FROM users u ORDER BY u.id DESC LIMIT 1000')];
        case 'admin.user.save':
            require_post($post);
            $role = $s('role') === 'admin' ? 'admin' : 'user';
            $active = $s('is_active') === '1' ? 1 : 0;
            if ($s('name') === '' || mb_strlen($s('name')) > 100) throw new ApiError('Nama wajib diisi (maks 100)');
            if (!filter_var($s('email'), FILTER_VALIDATE_EMAIL) || strlen($s('email')) > 190) throw new ApiError('Email tidak valid');
            if (val('SELECT 1 FROM users WHERE email=? AND id<>?', [strtolower($s('email')), $id])) throw new ApiError('Email sudah dipakai');
            $pw = (string)($in['password'] ?? '');
            if ($pw !== '' || !$id) check_password($pw);
            if ($id) {
                if ($id === (int)$me['id'] && ($role !== 'admin' || !$active)) throw new ApiError('Tidak bisa menurunkan atau menonaktifkan akun sendiri');
                q('UPDATE users SET name=?, email=?, role=?, is_active=? WHERE id=?', [$s('name'), strtolower($s('email')), $role, $active, $id]);
                if ($pw !== '' && $id !== (int)$me['id']) q('UPDATE users SET password_hash=?, session_version=session_version+1 WHERE id=?', [password_hash($pw, PASSWORD_DEFAULT), $id]);
            } else {
                q('INSERT INTO users (name,email,password_hash,role,is_active) VALUES (?,?,?,?,?)', [$s('name'), strtolower($s('email')), password_hash($pw, PASSWORD_DEFAULT), $role, $active]);
            }
            log_activity((int)$me['id'], 'admin_user', $s('email'));
            return ['ok' => true];
        case 'admin.user.delete':
            require_post($post);
            if ($id === (int)$me['id']) throw new ApiError('Tidak bisa menghapus akun sendiri');
            $imgs = rows('SELECT logo,banner FROM promos WHERE user_id=?', [$id]);
            $photos = rows('SELECT photo FROM pending_items WHERE user_id=?', [$id]);
            $av = val('SELECT avatar FROM users WHERE id=?', [$id]);
            q('DELETE FROM users WHERE id=?', [$id]);
            foreach ($imgs as $p) { release_image($p['logo']); release_image($p['banner']); }
            release_image($av ?: null);
            foreach ($photos as $x) release_image($x['photo']);
            log_activity((int)$me['id'], 'admin_user_delete', "#$id");
            return ['ok' => true];
        case 'admin.category.save':
            require_post($post);
            save_category($id, null, $s('name'), $s('color'), $s('icon'));
            return ['ok' => true];
        case 'admin.category.delete':
            require_post($post);
            q('DELETE FROM categories WHERE id=? AND user_id IS NULL', [$id]);
            return ['ok' => true];
        case 'admin.banners':
            return ['banners' => array_map(fn($b) => $b + ['image_url' => img_url($b['image'])], rows('SELECT * FROM banners ORDER BY id DESC'))];
        case 'admin.banner.save':
            require_post($post);
            if ($s('title') === '' || mb_strlen($s('title')) > 120) throw new ApiError('Judul banner wajib (maks 120)');
            $link = clean_url($s('link'));
            if ($link === '') throw new ApiError('Link tidak valid');
            $old = $id ? row('SELECT * FROM banners WHERE id=?', [$id]) : null;
            $img = handle_upload('image');
            $args = [$s('title'), mb_substr($s('subtitle'), 0, 200), $link, $s('is_active') === '1' ? 1 : 0, $img ?? ($old['image'] ?? null)];
            if ($old) { q('UPDATE banners SET title=?,subtitle=?,link=?,is_active=?,image=? WHERE id=?', [...$args, $id]); if ($img) release_image($old['image']); }
            else q('INSERT INTO banners (title,subtitle,link,is_active,image) VALUES (?,?,?,?,?)', $args);
            return ['ok' => true];
        case 'admin.banner.delete':
            require_post($post);
            $b = row('SELECT * FROM banners WHERE id=?', [$id]);
            if ($b) { q('DELETE FROM banners WHERE id=?', [$id]); release_image($b['image']); }
            return ['ok' => true];
        case 'admin.broadcast':
            require_post($post);
            $title = $s('title'); $body = $s('body');
            if ($title === '' || $body === '') throw new ApiError('Judul dan isi wajib diisi');
            $targets = $id ? rows('SELECT id FROM users WHERE id=? AND is_active=1', [$id]) : rows('SELECT id FROM users WHERE is_active=1');
            set_time_limit(300);
            foreach ($targets as $u) deliver((int)$u['id'], null, 'broadcast', $title, $body);
            log_activity((int)$me['id'], 'broadcast', $title);
            return ['sent' => count($targets)];
        case 'admin.notifications':
            return ['notifications' => rows('SELECT n.id,n.type,n.title,n.channels,n.read_at,n.created_at,u.email FROM notifications n JOIN users u ON u.id=n.user_id ORDER BY n.id DESC LIMIT 200'),
                'pending' => (int)val('SELECT COUNT(*) FROM reminders WHERE sent_at IS NULL')];
        case 'admin.activity':
            return ['logs' => rows('SELECT a.action,a.detail,a.ip,a.created_at,u.email FROM activity_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 300')];
        case 'admin.settings':
            if (setting('cron_key') === '') set_setting('cron_key', bin2hex(random_bytes(16)));
            $out = [];
            foreach (['site_name', 'registration_open', 'email_enabled', 'mail_from', 'smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'cron_key'] as $k) $out[$k] = setting($k);
            $out['smtp_pass_set'] = setting('smtp_pass') !== '';
            return $out;
        case 'admin.settings.save':
            require_post($post);
            if ($s('site_name') === '' || mb_strlen($s('site_name')) > 60) throw new ApiError('Nama website wajib (maks 60)');
            if ($s('email_enabled') === '1' && !filter_var($s('mail_from'), FILTER_VALIDATE_EMAIL)) throw new ApiError('Isi alamat email pengirim yang valid');
            if (preg_match('/[\r\n\s\/]/', $s('smtp_host'))) throw new ApiError('Host SMTP tidak valid');
            foreach (['site_name', 'mail_from', 'smtp_host', 'smtp_user'] as $k) set_setting($k, $s($k));
            set_setting('registration_open', $s('registration_open') === '1' ? '1' : '0');
            set_setting('email_enabled', $s('email_enabled') === '1' ? '1' : '0');
            set_setting('smtp_port', (string)max(1, min(65535, (int)$s('smtp_port') ?: 587)));
            set_setting('smtp_secure', in_array($s('smtp_secure'), ['tls', 'ssl', 'none'], true) ? $s('smtp_secure') : 'tls');
            if ((string)($in['smtp_pass'] ?? '') !== '') set_setting('smtp_pass', (string)$in['smtp_pass']);
            log_activity((int)$me['id'], 'settings');
            return ['ok' => true];
        case 'admin.email.test':
            require_post($post);
            if (!send_email($me['email'], 'Tes email', 'Email dari Promo Reminder berhasil terkirim.')) throw new ApiError('Gagal mengirim. Pastikan email diaktifkan, disimpan, dan SMTP benar.');
            return ['ok' => true];
    }
    throw new ApiError('Endpoint tidak ditemukan', 404);
}
