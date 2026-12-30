<?php
declare(strict_types=1);

const REMINDER_OFFSETS = ['d7' => 604800, 'd3' => 259200, 'd1' => 86400, 'h1' => 3600];
const LOW_QUOTA_RATIO = 0.2;

function utc_ts(string $dt): int { return (int)strtotime($dt . ' UTC'); }

/**
 * Susun ulang jadwal otomatis sebuah promo. Jadwal yang sudah terkirim tidak dikirim ulang
 * selama waktunya tidak berubah. Jadwal yang sudah lewat ditandai "dilewati".
 */
function schedule_reminders(int $promoId): void
{
    $p = row('SELECT p.*, u.prefs FROM promos p JOIN users u ON u.id=p.user_id WHERE p.id=?', [$promoId]);
    if (!$p) return;
    $prefs = prefs($p);
    $end = utc_ts($p['ends_at']);
    $start = utc_ts($p['starts_at']);
    $now = time();
    $want = ['start' => $start, 'expired' => $end];
    foreach (REMINDER_OFFSETS as $t => $off) $want[$t] = $end - $off;

    foreach ($want as $type => $at) {
        $old = row('SELECT * FROM reminders WHERE promo_id=? AND type=?', [$promoId, $type]);
        if (!$prefs[$type]) { if ($old && !$old['sent_at']) q('DELETE FROM reminders WHERE id=?', [$old['id']]); continue; }
        $atStr = gmdate('Y-m-d H:i:s', $at);
        if ($old && $old['remind_at'] === $atStr) continue;
        if ($old) q('DELETE FROM reminders WHERE id=?', [$old['id']]);
        // Waktunya sudah lewat lebih dari 2 menit -> tidak dikirim
        $skip = $at < $now - 120 ? 1 : 0;
        q('INSERT INTO reminders (promo_id,type,remind_at,sent_at,skipped) VALUES (?,?,?,?,?)',
            [$promoId, $type, $atStr, $skip ? now_utc() : null, $skip]);
    }
    // Kuota hampir habis: dijadwalkan seketika saat sisa <= 20%
    $low = $prefs['low_quota'] && $p['quota'] && $p['quota_left'] !== null && $p['quota_left'] <= max(1, (int)ceil($p['quota'] * LOW_QUOTA_RATIO)) && $p['quota_left'] > 0;
    $old = row("SELECT * FROM reminders WHERE promo_id=? AND type='low_quota'", [$promoId]);
    if ($low && !$old) q("INSERT INTO reminders (promo_id,type,remind_at) VALUES (?,'low_quota',?)", [$promoId, now_utc()]);
    if (!$low && $old) q('DELETE FROM reminders WHERE id=?', [$old['id']]);
}

function fmt_local(string $utc, string $tz): string
{
    $d = new DateTime($utc, new DateTimeZone('UTC'));
    $d->setTimezone(new DateTimeZone(valid_tz($tz) ? $tz : 'UTC'));
    return $d->format('d/m/Y H:i');
}

function reminder_message(array $r): array
{
    $n = $r['name']; $m = ($r['store'] ?? '') !== '' ? "{$r['store']} ({$r['merchant']})" : $r['merchant'];
    $end = fmt_local($r['ends_at'], $r['timezone']);
    $code = $r['code'] ? " Kode: {$r['code']}." : '';
    return match ($r['type']) {
        'start' => ["Promo dimulai: $n", "Promo di $m sudah bisa dipakai, berlaku sampai $end.$code"],
        'd7' => ["7 hari lagi: $n", "Promo $m berakhir $end.$code"],
        'd3' => ["3 hari lagi: $n", "Promo $m berakhir $end.$code"],
        'd1' => ["Besok berakhir: $n", "Promo $m berakhir $end. Jangan sampai terlewat!$code"],
        'h1' => ["1 jam lagi: $n", "Promo $m segera berakhir ($end). Pakai sekarang!$code"],
        'low_quota' => ["Hampir habis: $n", "Sisa kuota promo $m tinggal {$r['quota_left']} dari {$r['quota']}.$code"],
        'expired' => ["Promo berakhir: $n", "Promo di $m sudah berakhir pada $end."],
        default => ["Pengingat: $n", ($r['note'] ?: "Promo $m berakhir $end.") . $code],
    };
}

function deliver(int $userId, ?int $promoId, string $type, string $title, string $body): void
{
    $u = row('SELECT * FROM users WHERE id=? AND is_active=1', [$userId]);
    if (!$u) return;
    $prefs = prefs($u);
    $title = mb_substr($title, 0, 200); $body = mb_substr($body, 0, 500);
    $id = insert('INSERT INTO notifications (user_id,promo_id,type,title,body) VALUES (?,?,?,?,?)', [$userId, $promoId, $type, $title, $body]);
    $ch = ['inapp'];
    if ($prefs['push'] && send_push($userId, ['title' => $title, 'body' => $body, 'url' => $promoId ? "./#/promo/$promoId" : './#/notifications', 'tag' => "n$id"])) $ch[] = 'push';
    if ($prefs['email'] && send_email($u['email'], $title, "Halo {$u['name']},\n\n$body\n\n-- " . setting('site_name', 'Promo Reminder'))) $ch[] = 'email';
    q('UPDATE notifications SET channels=? WHERE id=?', [implode(',', $ch), $id]);
}

/** Proses semua pengingat jatuh tempo. Dipakai cron (semua user) dan polling (satu user). */
function process_due_reminders(?int $userId = null, int $limit = 500): int
{
    $sql = "SELECT r.id, r.promo_id, r.type, r.note, r.remind_at, p.user_id, p.name, p.store, p.merchant, p.code, p.ends_at, p.starts_at, p.quota, p.quota_left, p.status, p.used_at, u.timezone
            FROM reminders r JOIN promos p ON p.id=r.promo_id JOIN users u ON u.id=p.user_id
            WHERE r.sent_at IS NULL AND r.remind_at <= ? AND u.is_active=1";
    $args = [now_utc()];
    if ($userId) { $sql .= ' AND p.user_id=?'; $args[] = $userId; }
    $due = rows($sql . ' ORDER BY r.remind_at DESC, r.id DESC LIMIT ' . $limit, $args);
    $sent = 0; $seen = [];
    foreach ($due as $r) {
        // Klaim dulu agar tidak terkirim dua kali bila cron dan polling berjalan bersamaan
        if (!q('UPDATE reminders SET sent_at=? WHERE id=? AND sent_at IS NULL', [now_utc(), $r['id']])->rowCount()) continue;
        $ended = utc_ts($r['ends_at']) <= time();
        $auto = isset(REMINDER_OFFSETS[$r['type']]);
        $skip = $r['status'] !== 'aktif' || $r['used_at'] !== null
            || ($ended && $r['type'] !== 'expired')
            // Jika cron sempat mati, cukup kirim pengingat hitung mundur yang paling baru
            || ($auto && isset($seen[$r['promo_id']]));
        if ($auto) $seen[$r['promo_id']] = true;
        if ($skip) { q('UPDATE reminders SET skipped=1 WHERE id=?', [$r['id']]); continue; }
        [$t, $b] = reminder_message($r);
        deliver((int)$r['user_id'], (int)$r['promo_id'], $r['type'], $t, $b);
        $sent++;
    }
    return $sent + process_memo_reminders($userId);
}

/** Catatan pengingat: kirim notifikasi di hari (mingguan) atau tanggal yang dipilih, pada jamnya. */
function process_memo_reminders(?int $userId = null): int
{
    $sql = "SELECT m.id, m.user_id, m.title, m.body, m.due_date, m.remind_days, m.remind_time, m.last_sent, u.timezone
            FROM memos m JOIN users u ON u.id=m.user_id WHERE u.is_active=1 AND (m.remind_days<>'' OR m.due_date IS NOT NULL)";
    $args = [];
    if ($userId) { $sql .= ' AND m.user_id=?'; $args[] = $userId; }
    $sent = 0;
    foreach (rows($sql, $args) as $m) {
        $now = new DateTime('now', new DateTimeZone(valid_tz($m['timezone']) ? $m['timezone'] : 'UTC'));
        $today = $now->format('Y-m-d');
        $match = $m['due_date'] === $today || in_array($now->format('N'), explode(',', (string)$m['remind_days']), true);
        if (!$match || $m['last_sent'] === $today || $now->format('H:i') < $m['remind_time']) continue;
        // Klaim dulu agar tidak terkirim dua kali
        if (!q('UPDATE memos SET last_sent=? WHERE id=? AND (last_sent IS NULL OR last_sent<>?)', [$today, $m['id'], $today])->rowCount()) continue;
        $title = $m['title'] !== '' ? $m['title'] : 'Catatan';
        deliver((int)$m['user_id'], null, 'memo', "Pengingat: $title", $m['body'] !== '' ? $m['body'] : $title);
        $sent++;
    }
    return $sent;
}
