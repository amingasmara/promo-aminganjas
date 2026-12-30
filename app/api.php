<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require ROOT . '/app/promos.php';
require ROOT . '/app/io.php';
require ROOT . '/app/admin.php';

header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function require_post(bool $post): void { if (!$post) throw new ApiError('Gunakan metode POST', 405); }
function check_password(string $pw): void
{
    if (strlen($pw) < 8 || !preg_match('/[A-Za-z]/', $pw) || !preg_match('/\d/', $pw)) throw new ApiError('Password minimal 8 karakter, berisi huruf dan angka', 422, ['password' => 'Minimal 8 karakter, huruf dan angka']);
    if (strlen($pw) > 72) throw new ApiError('Password maksimal 72 karakter');
}
function login_session(array $u): void
{
    session_regenerate_id(true);
    $_SESSION['uid'] = (int)$u['id'];
    $_SESSION['sv'] = (int)$u['session_version'];
    q('UPDATE users SET last_login_at=? WHERE id=?', [now_utc(), $u['id']]);
}
function user_out(array $u): array
{
    return ['id' => (int)$u['id'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['role'], 'timezone' => $u['timezone'],
        'tz_auto' => (bool)$u['tz_auto'], 'avatar_url' => img_url($u['avatar']), 'prefs' => prefs($u)];
}
function save_category(int $id, ?int $uid, string $name, string $color, string $icon): void
{
    if ($name === '' || mb_strlen($name) > 80) throw new ApiError('Nama kategori wajib (maks 80)');
    if (!preg_match('/^#[0-9a-fA-F]{6}$/', $color)) $color = '#6D4AFF';
    $icon = preg_match('/^[a-z0-9-]{1,40}$/', $icon) ? $icon : 'tag';
    $own = $uid === null ? 'user_id IS NULL' : 'user_id=' . $uid;
    if (val("SELECT 1 FROM categories WHERE lower(name)=lower(?) AND (user_id IS NULL OR $own) AND id<>?", [$name, $id])) throw new ApiError('Kategori sudah ada');
    if ($id) q("UPDATE categories SET name=?,color=?,icon=? WHERE id=? AND $own", [$name, $color, $icon, $id]);
    else q('INSERT INTO categories (user_id,name,color,icon) VALUES (?,?,?,?)', [$uid, $name, $color, $icon]);
}

try {
    if (($_GET['r'] ?? '') === 'health') { val('SELECT 1'); ec_new_key(); echo json_encode(['ok' => true, 'db' => $GLOBALS['db_host_index'] ?? 0, 'zip' => class_exists('ZipArchive')]); exit; }
    start_session();
    $r = (string)($_GET['r'] ?? '');
    $post = $_SERVER['REQUEST_METHOD'] === 'POST';
    $in = $_GET;
    if ($post) {
        if (!hash_equals($_SESSION['csrf'], (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''))) throw new ApiError('Sesi kedaluwarsa, muat ulang halaman', 419);
        $in = str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')
            ? (json_decode((string)file_get_contents('php://input'), true) ?: []) : $_POST;
    }
    $s = fn(string $k) => trim((string)(is_scalar($in[$k] ?? '') ? ($in[$k] ?? '') : ''));
    $out = null;

    /* ---------- Publik ---------- */
    if ($r === 'register') {
        require_post($post);
        if (setting('registration_open', '1') !== '1') throw new ApiError('Pendaftaran sedang ditutup', 403);
        $name = $s('name'); $email = strtolower($s('email')); $pw = (string)($in['password'] ?? '');
        if ($name === '' || mb_strlen($name) > 100) throw new ApiError('Nama wajib diisi', 422, ['name' => 'Wajib diisi']);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) throw new ApiError('Email tidak valid', 422, ['email' => 'Email tidak valid']);
        check_password($pw);
        if (val('SELECT 1 FROM users WHERE email=?', [$email])) throw new ApiError('Email sudah terdaftar', 422, ['email' => 'Email sudah terdaftar']);
        $tz = valid_tz($s('timezone')) ? $s('timezone') : 'Asia/Jakarta';
        $newId = insert('INSERT INTO users (name,email,password_hash,timezone) VALUES (?,?,?,?)', [$name, $email, password_hash($pw, PASSWORD_DEFAULT), $tz]);
        $u = row('SELECT * FROM users WHERE id=?', [$newId]);
        login_session($u);
        log_activity((int)$u['id'], 'register');
        $out = ['ok' => true];
    } elseif ($r === 'login') {
        require_post($post);
        $email = strtolower($s('email'));
        $ident = hash('sha256', $email . '|' . client_ip());
        if ((int)val('SELECT COUNT(*) FROM login_attempts WHERE ident=? AND created_at>?', [$ident, gmdate('Y-m-d H:i:s', time() - 900)]) >= 5)
            throw new ApiError('Terlalu banyak percobaan. Coba lagi 15 menit lagi.', 429);
        $u = row('SELECT * FROM users WHERE email=?', [$email]);
        if (!$u || !password_verify((string)($in['password'] ?? ''), $u['password_hash'])) {
            q('INSERT INTO login_attempts (ident) VALUES (?)', [$ident]);
            throw new ApiError('Email atau password salah', 401);
        }
        if (!$u['is_active']) throw new ApiError('Akun dinonaktifkan. Hubungi admin.', 403);
        q('DELETE FROM login_attempts WHERE ident=?', [$ident]);
        if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) q('UPDATE users SET password_hash=? WHERE id=?', [password_hash((string)$in['password'], PASSWORD_DEFAULT), $u['id']]);
        login_session($u);
        log_activity((int)$u['id'], 'login');
        $out = ['ok' => true];
    }

    if ($out === null) {
        $me = current_user();
        if (!$me) throw new ApiError('Silakan login', 401);
        $uid = (int)$me['id'];

        if (str_starts_with($r, 'admin.')) $out = admin_route($r, $in, $me);
        else switch ($r) {
            case 'logout':
                require_post($post);
                if ($s('endpoint') !== '') q('DELETE FROM push_subscriptions WHERE user_id=? AND endpoint_hash=?', [$uid, hash('sha256', $s('endpoint'))]);
                log_activity($uid, 'logout');
                $_SESSION = []; session_destroy();
                $out = ['ok' => true]; break;

            case 'data':
                $out = [
                    'user' => user_out($me),
                    'promos' => array_map('promo_out', rows('SELECT * FROM promos WHERE user_id=? ORDER BY ends_at', [$uid])),
                    'categories' => rows('SELECT * FROM categories WHERE user_id IS NULL OR user_id=? ORDER BY user_id IS NOT NULL, id', [$uid]),
                    'banners' => array_map(fn($b) => ['title' => $b['title'], 'subtitle' => $b['subtitle'], 'link' => $b['link'], 'image_url' => img_url($b['image'])], rows('SELECT * FROM banners WHERE is_active=1 ORDER BY id DESC LIMIT 5')),
                    'pending' => array_map('pending_out', rows('SELECT * FROM pending_items WHERE user_id=? ORDER BY id DESC', [$uid])),
                    'memos' => array_map(fn($m) => ['id' => (int)$m['id'], 'title' => $m['title'], 'body' => $m['body'], 'due_date' => $m['due_date'], 'remind_days' => $m['remind_days'], 'remind_time' => $m['remind_time'], 'created_at' => iso($m['created_at'])], rows('SELECT id,title,body,due_date,remind_days,remind_time,created_at FROM memos WHERE user_id=? ORDER BY due_date IS NULL, due_date, id DESC', [$uid])),
                    'vapid' => $CONFIG['vapid']['public'],
                    'site_name' => setting('site_name', 'Promo Reminder'),
                    'email_enabled' => setting('email_enabled', '0') === '1',
                    'server_time' => gmdate('c'),
                ]; break;

            case 'poll':
                session_write_close();
                process_due_reminders($uid); // cadangan bila cron belum dipasang
                $after = (int)($in['after'] ?? -1);
                $items = $after >= 0 ? rows('SELECT id,promo_id,type,title,body,created_at FROM notifications WHERE user_id=? AND id>? ORDER BY id LIMIT 20', [$uid, $after]) : [];
                $sig = row('SELECT COUNT(*) c, COALESCE(MAX(updated_at)::text,\'0\') u, COALESCE(SUM(id),0) s FROM promos WHERE user_id=?', [$uid]);
                $out = ['items' => $items, 'last_id' => (int)val('SELECT COALESCE(MAX(id),0) FROM notifications WHERE user_id=?', [$uid]),
                    'unread' => (int)val('SELECT COUNT(*) FROM notifications WHERE user_id=? AND read_at IS NULL', [$uid]),
                    'rev' => implode('|', $sig)]; break;

            case 'notifications':
                $out = ['notifications' => array_map(function ($n) { $n['created_at'] = iso($n['created_at']); return $n; },
                    rows('SELECT id,promo_id,type,title,body,channels,read_at,created_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100', [$uid]))]; break;
            case 'notifications.read':
                require_post($post);
                if ($id = (int)($in['id'] ?? 0)) q('UPDATE notifications SET read_at=? WHERE id=? AND user_id=? AND read_at IS NULL', [now_utc(), $id, $uid]);
                else q('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL', [now_utc(), $uid]);
                $out = ['ok' => true]; break;
            case 'notifications.clear':
                require_post($post);
                q('DELETE FROM notifications WHERE user_id=?', [$uid]);
                $out = ['ok' => true]; break;

            case 'promo.save':
                require_post($post);
                $old = !empty($in['id']) ? own_promo($uid, $in['id']) : null;
                if ($old && !array_key_exists('notes', $in)) $in['notes'] = $old['notes'];
                $d = validate_promo($in, $me, true);
                if (($d['status'] ?? '') === 'aktif') $d['end_reason'] = null;
                $new = [];
                try {
                    foreach (['logo', 'banner'] as $k) {
                        $f = handle_upload($k);
                        if ($f) { $d[$k] = $f; $new[] = $f; }
                        elseif ($s("remove_$k") === '1') $d[$k] = null;
                    }
                } catch (ApiError $e) { foreach ($new as $f) release_image($f); throw $e; }
                if ($old) {
                    update_promo((int)$old['id'], $d); $id = (int)$old['id'];
                    foreach (['logo', 'banner'] as $k) if (array_key_exists($k, $d) && $d[$k] !== $old[$k]) release_image($old[$k]);
                } else $id = insert_promo($uid, $d);
                clear_pending($uid, (string)$s('pending_ids'), (string)($d['items'] ?? ''));
                schedule_reminders($id);
                log_activity($uid, $old ? 'promo_edit' : 'promo_add', $d['name']);
                process_due_reminders($uid);
                $out = ['id' => $id]; break;

            case 'pending.add':
                require_post($post);
                $out = ['added' => add_pending($uid, $in['items'] ?? [])]; break;
            case 'pending.update':
                require_post($post);
                update_pending($uid, $in);
                $out = ['ok' => true]; break;
            case 'memo.add':
                require_post($post);
                add_memo($uid, $in);
                $out = ['ok' => true]; break;
            case 'memo.update':
                require_post($post);
                update_memo($uid, $in);
                $out = ['ok' => true]; break;
            case 'memo.delete':
                require_post($post);
                q('DELETE FROM memos WHERE id=? AND user_id=?', [(int)($in['id'] ?? 0), $uid]);
                $out = ['ok' => true]; break;
            case 'pending.delete':
                require_post($post);
                delete_pending($uid, (int)($in['id'] ?? 0));
                $out = ['ok' => true]; break;

            case 'promo.delete':
                require_post($post);
                $p = own_promo($uid, $in['id'] ?? 0);
                delete_promo($p);
                log_activity($uid, 'promo_delete', $p['name']);
                $out = ['ok' => true]; break;

            case 'promo.end':
                require_post($post);
                $p = own_promo($uid, $in['id'] ?? 0);
                $key = $s('reason');
                if ($key === '') { // aktifkan lagi
                    q("UPDATE promos SET status='aktif', end_reason=NULL WHERE id=?", [$p['id']]);
                    schedule_reminders((int)$p['id']);
                    log_activity($uid, 'promo_reopen', $p['name']);
                } else {
                    $reason = END_REASONS[$key] ?? throw new ApiError('Alasan tidak dikenal');
                    q("UPDATE promos SET status='nonaktif', end_reason=? WHERE id=?", [$reason, $p['id']]);
                    log_activity($uid, 'promo_end', $p['name'] . ' - ' . $reason);
                }
                $out = ['ok' => true]; break;

            case 'promo.duplicate':
                require_post($post);
                $p = own_promo($uid, $in['id'] ?? 0);
                unset($p['id'], $p['created_at'], $p['updated_at'], $p['share_token'], $p['user_id']);
                if ($p['end_reason'] !== null) { $p['status'] = 'aktif'; $p['end_reason'] = null; } // salinan promo yang diakhiri aktif lagi
                $p['name'] = mb_substr($p['name'], 0, 150) . ' (salinan)'; $p['used_at'] = null; $p['is_favorite'] = 0;
                $id = insert_promo($uid, $p);
                schedule_reminders($id);
                log_activity($uid, 'promo_duplicate', $p['name']);
                $out = ['id' => $id]; break;

            case 'promo.favorite':
            case 'promo.used':
                require_post($post);
                $p = own_promo($uid, $in['id'] ?? 0);
                $on = $s('value') === '1';
                if ($r === 'promo.favorite') q('UPDATE promos SET is_favorite=? WHERE id=?', [$on ? 1 : 0, $p['id']]);
                else { q('UPDATE promos SET used_at=? WHERE id=?', [$on ? now_utc() : null, $p['id']]); log_activity($uid, $on ? 'promo_used' : 'promo_unused', $p['name']); }
                $out = ['ok' => true]; break;

            case 'promo.notes':
                require_post($post);
                $p = own_promo($uid, $in['id'] ?? 0);
                if (mb_strlen($s('notes')) > 5000) throw new ApiError('Catatan maksimal 5000 karakter');
                q('UPDATE promos SET notes=? WHERE id=?', [$s('notes') ?: null, $p['id']]);
                $out = ['ok' => true]; break;

            case 'promo.share':
                require_post($post);
                $p = own_promo($uid, $in['id'] ?? 0);
                $token = $p['share_token'] ?: bin2hex(random_bytes(16));
                q('UPDATE promos SET share_token=? WHERE id=?', [$token, $p['id']]);
                $out = ['path' => 'share.php?t=' . $token]; break;

            case 'reminders':
                $p = own_promo($uid, $in['id'] ?? 0);
                $out = ['reminders' => array_map(function ($x) { $x['remind_at'] = iso($x['remind_at']); $x['sent_at'] = iso($x['sent_at']); return $x; },
                    rows('SELECT id,type,remind_at,note,sent_at,skipped FROM reminders WHERE promo_id=? ORDER BY remind_at', [$p['id']]))]; break;
            case 'reminder.add':
                require_post($post);
                $p = own_promo($uid, $in['id'] ?? 0);
                $at = local_to_utc($s('date'), substr($s('time'), 0, 5), $me['timezone']);
                if (!$at || utc_ts($at) <= time()) throw new ApiError('Pilih waktu di masa depan');
                if ($at >= $p['ends_at']) throw new ApiError('Pengingat harus sebelum promo berakhir');
                if ((int)val("SELECT COUNT(*) FROM reminders WHERE promo_id=? AND type='custom'", [$p['id']]) >= 20) throw new ApiError('Maksimal 20 pengingat khusus');
                q("INSERT INTO reminders (promo_id,type,remind_at,note) VALUES (?,'custom',?,?)", [$p['id'], $at, mb_substr($s('note'), 0, 200) ?: null]);
                $out = ['ok' => true]; break;
            case 'reminder.delete':
                require_post($post);
                q("DELETE FROM reminders r USING promos p WHERE p.id=r.promo_id AND r.id=? AND p.user_id=? AND r.type='custom'", [(int)($in['id'] ?? 0), $uid]);
                $out = ['ok' => true]; break;

            case 'push.subscribe':
                require_post($post);
                $ep = $s('endpoint'); $k = $s('p256dh'); $a = $s('auth');
                if (strlen($ep) > 700 || !push_endpoint_ip($ep) || strlen(b64u_dec($k)) !== 65 || strlen(b64u_dec($a)) < 16) throw new ApiError('Subscription push tidak valid');
                q('INSERT INTO push_subscriptions (user_id,endpoint,endpoint_hash,p256dh,auth) VALUES (?,?,?,?,?) ON CONFLICT (endpoint_hash) DO UPDATE SET user_id=EXCLUDED.user_id, p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth',
                    [$uid, $ep, hash('sha256', $ep), $k, $a]);
                $out = ['ok' => true]; break;
            case 'push.unsubscribe':
                require_post($post);
                q('DELETE FROM push_subscriptions WHERE user_id=? AND endpoint_hash=?', [$uid, hash('sha256', $s('endpoint'))]);
                $out = ['ok' => true]; break;
            case 'notify.test':
                require_post($post);
                deliver($uid, null, 'test', 'Tes notifikasi', 'Kalau kamu membaca ini, notifikasi berfungsi.');
                $out = ['channels' => val('SELECT channels FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1', [$uid])]; break;

            case 'category.save':
                require_post($post);
                save_category((int)($in['id'] ?? 0), $uid, $s('name'), $s('color'), $s('icon'));
                $out = ['ok' => true]; break;
            case 'category.delete':
                require_post($post);
                q('DELETE FROM categories WHERE id=? AND user_id=?', [(int)($in['id'] ?? 0), $uid]);
                $out = ['ok' => true]; break;

            case 'profile.save':
                require_post($post);
                $name = $s('name'); $email = strtolower($s('email'));
                if ($name === '' || mb_strlen($name) > 100) throw new ApiError('Nama wajib diisi');
                if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) throw new ApiError('Email tidak valid');
                if ($email !== $me['email'] && !password_verify((string)($in['current_password'] ?? ''), $me['password_hash'])) throw new ApiError('Isi password saat ini untuk mengganti email');
                if (val('SELECT 1 FROM users WHERE email=? AND id<>?', [$email, $uid])) throw new ApiError('Email sudah dipakai');
                $av = handle_upload('avatar');
                q('UPDATE users SET name=?, email=?, avatar=? WHERE id=?', [$name, $email, $av ?? $me['avatar'], $uid]);
                if ($av) release_image($me['avatar']);
                log_activity($uid, 'profile');
                $out = ['ok' => true]; break;
            case 'password.change':
                require_post($post);
                if (!password_verify((string)($in['current_password'] ?? ''), $me['password_hash'])) throw new ApiError('Password saat ini salah');
                check_password((string)($in['password'] ?? ''));
                q('UPDATE users SET password_hash=?, session_version=session_version+1 WHERE id=?', [password_hash((string)$in['password'], PASSWORD_DEFAULT), $uid]);
                login_session(row('SELECT * FROM users WHERE id=?', [$uid]));
                log_activity($uid, 'password');
                $out = ['ok' => true]; break;
            case 'settings.save':
                require_post($post);
                $p = prefs($me);
                foreach (array_keys(DEFAULT_PREFS) as $k) if (array_key_exists($k, $in)) $p[$k] = (bool)$in[$k];
                $auto = array_key_exists('tz_auto', $in) ? (int)(bool)$in['tz_auto'] : (int)$me['tz_auto'];
                $tz = valid_tz($s('timezone')) ? $s('timezone') : $me['timezone'];
                q('UPDATE users SET prefs=?, timezone=?, tz_auto=? WHERE id=?', [json_encode($p), $tz, $auto, $uid]);
                if ($p !== prefs($me)) foreach (rows('SELECT id FROM promos WHERE user_id=? AND ends_at>?', [$uid, now_utc()]) as $x) schedule_reminders((int)$x['id']);
                $out = ['ok' => true]; break;

            case 'export.csv': send_csv(export_rows($me));
            case 'export.xlsx': send_xlsx(export_rows($me));
            case 'backup':
                header('Content-Disposition: attachment; filename="backup-promo-' . date('Ymd-His') . '.json"');
                $out = make_backup($me); break;
            case 'import':
            case 'restore':
                require_post($post);
                $f = $_FILES['file'] ?? null;
                if (!$f || $f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) throw new ApiError('Pilih file (perhatikan batas upload server)');
                if ($f['size'] > 4 * 1024 * 1024) throw new ApiError('File terlalu besar');
                set_time_limit(300);
                if ($r === 'restore') {
                    $data = json_decode((string)file_get_contents($f['tmp_name']), true);
                    if (!is_array($data)) throw new ApiError('File backup harus JSON yang valid');
                    $out = restore_backup($data, $me, $s('replace') === '1');
                } else {
                    $table = str_ends_with(strtolower($f['name']), '.xlsx') ? read_xlsx_file($f['tmp_name']) : read_csv_file($f['tmp_name']);
                    $out = import_table($table, $me);
                }
                log_activity($uid, $r);
                break;
            default:
                throw new ApiError('Endpoint tidak ditemukan', 404);
        }
    }
    echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
} catch (ApiError $e) {
    http_response_code($e->status);
    echo json_encode(['error' => $e->getMessage(), 'fields' => $e->fields]);
} catch (Throwable $e) {
    error_log((string)$e);
    http_response_code(500);
    echo json_encode(['error' => 'Terjadi kesalahan pada server']);
}
