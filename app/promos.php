<?php
declare(strict_types=1);

const DISCOUNT_TYPES = ['percent' => 'Persentase', 'amount' => 'Potongan harga', 'cashback' => 'Cashback', 'free_shipping' => 'Gratis ongkir', 'bogo' => 'Beli barang gratis barang', 'min_spend' => 'Total belanja gratis barang'];

const END_REASONS = ['stock' => 'Barang habis', 'bonus' => 'Bonus habis', 'manual' => 'Diakhiri'];

const UNITS = ['pcs', 'krt', 'dus', 'pak', 'lusin', 'renceng', 'sachet', 'btl', 'kg', 'liter'];

/* Rincian barang per jenis promo: [kolom => 'text' | 'qty' | 'money' | 'value'] */
const ITEM_FIELDS = [
    'percent' => ['name' => 'text', 'barcode' => 'code', 'value' => 'value'],
    'amount' => ['name' => 'text', 'barcode' => 'code', 'value' => 'value'],
    'bogo' => ['buy' => 'text', 'buy_barcode' => 'code', 'buy_qty' => 'qty', 'buy_unit' => 'unit', 'free' => 'text', 'free_barcode' => 'code', 'free_qty' => 'qty', 'free_unit' => 'unit'],
    'min_spend' => ['min' => 'money', 'free' => 'text', 'free_barcode' => 'code', 'free_qty' => 'qty', 'free_unit' => 'unit'],
];

function unit_of(string $v): string { return in_array($v, UNITS, true) ? $v : 'pcs'; }

/** Kembalikan daftar baris barang yang sudah dibersihkan, atau lempar pesan kesalahan. */
function parse_items(string $type, mixed $raw): array
{
    $fields = ITEM_FIELDS[$type] ?? null;
    $list = is_string($raw) ? json_decode($raw, true) : null;
    if (!$fields || !is_array($list) || !$list) return [];
    if (count($list) > 100) throw new ApiError('Maksimal 100 barang per promo', 422, ['items' => 'Maksimal 100 barang']);
    $out = [];
    foreach (array_values($list) as $i => $row) {
        $clean = []; $n = $i + 1;
        foreach ($fields as $k => $kind) {
            $v = is_scalar($row[$k] ?? null) ? trim((string)$row[$k]) : '';
            if ($kind === 'unit') { $clean[$k] = unit_of($v); continue; }
            $ok = match ($kind) {
                'text' => $v !== '' && mb_strlen($v) <= 120,
                'code' => mb_strlen($v) <= 64, // barcode boleh kosong
                'qty' => ctype_digit($v) && (int)$v >= 1 && (int)$v <= 100000,
                'money' => is_numeric($v) && $v > 0 && $v <= 999999999999,
                'value' => is_numeric($v) && $v > 0 && $v <= ($type === 'percent' ? 100 : 999999999999),
            };
            if (!$ok) throw new ApiError("Barang baris $n belum lengkap atau tidak valid", 422, ['items' => "Periksa baris $n"]);
            $clean[$k] = $kind === 'text' || $kind === 'code' ? $v : $v + 0; // barcode tetap teks (angka 0 di depan)
        }
        $out[] = $clean;
    }
    return $out;
}

/** Validasi satu barang "belum promo": [name, barcode, note, date_in, qty_left, unit, qty_left2, unit2]. */
function pending_fields(mixed $r, int $n): array
{
    $v = fn(string $k) => trim((string)(is_array($r) && is_scalar($r[$k] ?? null) ? $r[$k] : ''));
    $fail = fn(string $msg) => throw new ApiError("Baris $n: $msg", 422, ['items' => "Baris $n: $msg"]);
    if ($v('name') === '' || mb_strlen($v('name')) > 120) $fail('nama barang wajib diisi (maks. 120 karakter)');
    if (mb_strlen($v('barcode')) > 64 || mb_strlen($v('note')) > 200) $fail('barcode atau catatan terlalu panjang');
    $date = $v('date_in');
    if ($date !== '') {
        $d = DateTime::createFromFormat('!Y-m-d', $date);
        if (!$d || $d->format('Y-m-d') !== $date) $fail('tanggal masuk tidak valid');
    }
    $qty = $v('qty_left'); $qty2 = $v('qty_left2');
    foreach ([$qty, $qty2] as $x) if ($x !== '' && (!ctype_digit($x) || (int)$x > 100000000)) $fail('sisa harus angka bulat');
    return [$v('name'), $v('barcode'), $v('note'), $date === '' ? null : $date, $qty === '' ? null : (int)$qty, unit_of($v('unit')), $qty2 === '' ? null : (int)$qty2, unit_of($v('unit2'))];
}
function pending_out(array $x): array
{
    return ['id' => (int)$x['id'], 'name' => $x['name'], 'barcode' => $x['barcode'], 'note' => $x['note'], 'date_in' => $x['date_in'],
        'qty_left' => $x['qty_left'] === null ? null : (int)$x['qty_left'], 'unit' => $x['unit'], 'qty_left2' => $x['qty_left2'] === null ? null : (int)$x['qty_left2'], 'unit2' => $x['unit2'],
        'photo_url' => img_url($x['photo']), 'created_at' => iso($x['created_at'])];
}
/** Catat barang yang belum dibuatkan promo; barang yang sudah ada di daftar dilewati. Foto baris ke-i: photo_i. */
function add_pending(int $uid, mixed $list): int
{
    if (is_string($list)) $list = json_decode($list, true);
    if (!is_array($list) || !$list || count($list) > 100) throw new ApiError('Isi 1 sampai 100 barang', 422, ['items' => 'Isi 1 sampai 100 barang']);
    $clean = [];
    foreach (array_values($list) as $i => $r) $clean[] = pending_fields($r, $i + 1);
    $n = 0; $saved = [];
    try {
        foreach ($clean as $i => [$name, $barcode, $note, $date, $qty, $unit, $qty2, $unit2]) {
            if (val('SELECT 1 FROM pending_items WHERE user_id=? AND lower(name)=lower(?) AND barcode=?', [$uid, $name, $barcode])) continue;
            $photo = handle_upload("photo_$i");
            if ($photo) $saved[] = $photo;
            q('INSERT INTO pending_items (user_id,name,barcode,note,date_in,qty_left,unit,qty_left2,unit2,photo) VALUES (?,?,?,?,?,?,?,?,?,?)', [$uid, $name, $barcode, $note, $date, $qty, $unit, $qty2, $unit2, $photo]);
            $n++;
        }
    } catch (ApiError $e) { foreach ($saved as $f) release_image($f); throw $e; }
    return $n;
}
function update_pending(int $uid, array $in): void
{
    $old = row('SELECT * FROM pending_items WHERE id=? AND user_id=?', [(int)($in['id'] ?? 0), $uid]);
    if (!$old) throw new ApiError('Barang tidak ditemukan', 404);
    $f = pending_fields($in, 1);
    $photo = handle_upload('photo') ?? (($in['remove_photo'] ?? '') === '1' ? null : $old['photo']);
    q('UPDATE pending_items SET name=?, barcode=?, note=?, date_in=?, qty_left=?, unit=?, qty_left2=?, unit2=?, photo=? WHERE id=?', [...$f, $photo, $old['id']]);
    if ($photo !== $old['photo']) release_image($old['photo']);
}
function delete_pending(int $uid, int $id): void
{
    $old = row('SELECT photo FROM pending_items WHERE id=? AND user_id=?', [$id, $uid]);
    q('DELETE FROM pending_items WHERE id=? AND user_id=?', [$id, $uid]);
    if ($old) release_image($old['photo']);
}
/** Hapus dari daftar "belum promo" barang yang benar-benar masuk ke promo yang baru disimpan. */
function clear_pending(int $uid, string $ids, string $itemsJson): void
{
    $rows = json_decode($itemsJson, true) ?: [];
    $used = [];
    foreach ($rows as $r) foreach (['name' => 'barcode', 'buy' => 'buy_barcode', 'free' => 'free_barcode'] as $n => $b)
        if (isset($r[$n])) $used[] = mb_strtolower($r[$n]) . "\0" . ($r[$b] ?? '');
    foreach (array_slice(array_filter(array_map('intval', explode(',', $ids))), 0, 100) as $id) {
        $p = row('SELECT name,barcode FROM pending_items WHERE id=? AND user_id=?', [$id, $uid]);
        if ($p && in_array(mb_strtolower($p['name']) . "\0" . $p['barcode'], $used, true)) delete_pending($uid, $id);
    }
}

/** Catatan pengingat di dashboard: [judul, rincian, tanggal, hari ingat (1=Senin..7=Minggu), jam]. */
function memo_fields(mixed $r): array
{
    $v = fn(string $k) => trim((string)(is_array($r) && is_scalar($r[$k] ?? null) ? $r[$k] : ''));
    $title = $v('title'); $body = str_replace("\r\n", "\n", $v('body')); $date = $v('due_date');
    if ($title === '' && $body === '') throw new ApiError('Isi judul catatan', 422);
    if (mb_strlen($title) > 120) throw new ApiError('Judul maksimal 120 karakter', 422);
    if (mb_strlen($body) > 2000) throw new ApiError('Rincian maksimal 2000 karakter', 422);
    if ($date !== '') {
        $d = DateTime::createFromFormat('!Y-m-d', $date);
        if (!$d || $d->format('Y-m-d') !== $date) throw new ApiError('Tanggal tidak valid', 422);
    }
    $days = array_unique(array_filter(explode(',', $v('days') !== '' ? $v('days') : $v('remind_days')), fn($d) => preg_match('/^[1-7]$/', $d) === 1));
    sort($days);
    $time = substr($v('remind_time'), 0, 5);
    if ($time === '') $time = '08:00';
    if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $time)) throw new ApiError('Jam tidak valid', 422);
    return [$title, $body, $date === '' ? null : $date, implode(',', $days), $time];
}
/** Jam pengingat hari ini sudah lewat saat disimpan -> anggap sudah dikirim, mulai lagi di hari berikutnya. */
function memo_last_sent(int $uid, string $time): ?string
{
    $tz = (string)val('SELECT timezone FROM users WHERE id=?', [$uid]);
    $now = new DateTime('now', new DateTimeZone(valid_tz($tz) ? $tz : 'UTC'));
    return $time <= $now->format('H:i') ? $now->format('Y-m-d') : null;
}
function add_memo(int $uid, mixed $in): void
{
    $f = memo_fields($in);
    if ((int)val('SELECT COUNT(*) FROM memos WHERE user_id=?', [$uid]) >= 200) throw new ApiError('Catatan sudah 200. Hapus yang sudah tidak perlu dulu.', 422);
    q('INSERT INTO memos (user_id,title,body,due_date,remind_days,remind_time,last_sent) VALUES (?,?,?,?,?,?,?)', [$uid, ...$f, memo_last_sent($uid, $f[4])]);
}
function update_memo(int $uid, array $in): void
{
    $id = (int)($in['id'] ?? 0);
    if (!val('SELECT 1 FROM memos WHERE id=? AND user_id=?', [$id, $uid])) throw new ApiError('Catatan tidak ditemukan', 404);
    $f = memo_fields($in);
    q('UPDATE memos SET title=?, body=?, due_date=?, remind_days=?, remind_time=?, last_sent=? WHERE id=? AND user_id=?', [...$f, memo_last_sent($uid, $f[4]), $id, $uid]);
}

/** Teks rincian barang untuk export. */
function items_text(string $type, ?string $json): string
{
    $rp = fn($v) => 'Rp' . number_format((float)$v, 0, ',', '.');
    $bc = fn(array $r, string $k) => ($r[$k] ?? '') !== '' ? " [{$r[$k]}]" : '';
    $u = fn(array $r, string $k) => isset($r[$k]) ? " {$r[$k]}" : '';
    return implode('; ', array_map(fn($r) => match ($type) {
        'percent' => $r['name'] . $bc($r, 'barcode') . ": {$r['value']}%",
        'amount' => $r['name'] . $bc($r, 'barcode') . ': ' . $rp($r['value']),
        'bogo' => "Beli {$r['buy_qty']}" . $u($r, 'buy_unit') . " {$r['buy']}" . $bc($r, 'buy_barcode') . " gratis {$r['free_qty']}" . $u($r, 'free_unit') . " {$r['free']}" . $bc($r, 'free_barcode'),
        'min_spend' => 'Belanja ' . $rp($r['min']) . " gratis {$r['free_qty']}" . $u($r, 'free_unit') . " {$r['free']}" . $bc($r, 'free_barcode'),
        default => '',
    }, json_decode((string)$json, true) ?: []));
}

function promo_out(array $p): array
{
    foreach (['id', 'user_id', 'category_id', 'quota', 'quota_left'] as $k) $p[$k] = $p[$k] === null ? null : (int)$p[$k];
    $p['discount_value'] = (float)$p['discount_value'];
    $p['is_favorite'] = (bool)$p['is_favorite'];
    $p['items'] = json_decode((string)($p['items'] ?? ''), true) ?: [];
    foreach (['starts_at', 'ends_at', 'used_at', 'created_at', 'updated_at'] as $k) $p[$k] = iso($p[$k]);
    $p['logo_url'] = img_url($p['logo']); $p['banner_url'] = img_url($p['banner']);
    unset($p['share_token']);
    return $p;
}
function own_promo(int $uid, mixed $id): array
{
    $p = row('SELECT * FROM promos WHERE id=? AND user_id=?', [(int)$id, $uid]);
    if (!$p) throw new ApiError('Promo tidak ditemukan', 404);
    return $p;
}
function visible_category(int $uid, mixed $id): ?int
{
    if (!$id) return null;
    return val('SELECT id FROM categories WHERE id=? AND (user_id IS NULL OR user_id=?)', [(int)$id, $uid]) ? (int)$id : null;
}
function local_to_utc(string $date, string $time, string $tz): ?string
{
    $d = DateTime::createFromFormat('!Y-m-d H:i', "$date $time", new DateTimeZone($tz));
    if (!$d || $d->format('Y-m-d H:i') !== "$date $time" || (int)$d->format('Y') < 2000 || (int)$d->format('Y') > 2100) return null;
    $d->setTimezone(new DateTimeZone('UTC'));
    return $d->format('Y-m-d H:i:s');
}

/** Validasi input form/import menjadi kolom database. */
function validate_promo(array $in, array $user, bool $needItems = false): array
{
    $s = fn(string $k) => trim((string)(is_scalar($in[$k] ?? '') ? ($in[$k] ?? '') : ''));
    $e = [];
    $d = ['name' => $s('name'), 'merchant' => $s('merchant'), 'code' => $s('code'), 'description' => $s('description'),
        'terms' => $s('terms'), 'notes' => $s('notes'), 'discount_type' => $s('discount_type')];
    foreach (['name' => [160, 'Nama promo'], 'merchant' => [120, 'Sistem asal']] as $k => [$max, $label]) {
        if ($d[$k] === '') $e[$k] = "$label wajib diisi";
        elseif (mb_strlen($d[$k]) > $max) $e[$k] = "$label maksimal $max karakter";
    }
    // Nama toko wajib saat diisi lewat form; data import/backup lama boleh kosong
    if ($needItems || array_key_exists('store', $in)) {
        $d['store'] = $s('store');
        if ($needItems && $d['store'] === '') $e['store'] = 'Nama toko wajib diisi';
        elseif (mb_strlen($d['store']) > 120) $e['store'] = 'Nama toko maksimal 120 karakter';
    }
    if (mb_strlen($d['code']) > 80) $e['code'] = 'Kode maksimal 80 karakter';
    foreach (['description', 'terms', 'notes'] as $k) if (mb_strlen($d[$k]) > 5000) $e[$k] = 'Maksimal 5000 karakter';
    if (!isset(DISCOUNT_TYPES[$d['discount_type']])) $e['discount_type'] = 'Pilih jenis diskon';

    $type = $d['discount_type'];
    $items = [];
    if ($needItems && isset(ITEM_FIELDS[$type])) {
        try { $items = parse_items($type, $in['items'] ?? null); if (!$items) $e['items'] = 'Isi minimal satu barang'; }
        catch (ApiError $x) { $e['items'] = $x->getMessage(); }
        $d['items'] = $items ? json_encode($items, JSON_UNESCAPED_UNICODE) : null;
        $d['discount_value'] = match ($type) {
            'percent', 'amount' => $items ? max(array_column($items, 'value')) : 0,
            'min_spend' => $items ? min(array_column($items, 'min')) : 0,
            default => 0,
        };
    } else {
        $val = $s('discount_value') === '' ? 0 : $s('discount_value');
        if (!is_numeric($val) || $val < 0 || $val > 999999999999) $e['discount_value'] = 'Nilai diskon harus angka positif';
        elseif ($type === 'percent' && ($val <= 0 || $val > 100)) $e['discount_value'] = 'Persentase harus 1–100';
        elseif (in_array($type, ['amount', 'cashback'], true) && $val <= 0) $e['discount_value'] = 'Isi nominal diskon';
        $d['discount_value'] = is_numeric($val) ? $val : 0;
        if ($needItems) $d['items'] = null;
    }

    $d['starts_at'] = local_to_utc($s('start_date'), '00:00', $user['timezone']);
    $d['ends_at'] = local_to_utc($s('end_date'), substr($s('end_time') ?: '23:59', 0, 5), $user['timezone']);
    if (!$d['starts_at']) $e['start_date'] = 'Tanggal mulai tidak valid';
    if (!$d['ends_at']) $e['end_date'] = 'Tanggal/jam berakhir tidak valid';
    elseif ($d['starts_at'] && $d['ends_at'] <= $d['starts_at']) $e['end_date'] = 'Waktu berakhir harus setelah tanggal mulai';

    $url = clean_url($s('url'));
    if ($url === '') $e['url'] = 'Link harus berupa alamat http/https yang valid';
    $d['url'] = $url ?: null;
    $d['status'] = $s('status') === 'nonaktif' ? 'nonaktif' : 'aktif';
    foreach (['quota', 'quota_left'] as $k) {
        $v = $s($k);
        if ($v !== '' && (!ctype_digit($v) || (int)$v > 100000000)) $e[$k] = 'Harus angka bulat';
        $d[$k] = $v === '' ? null : (int)$v;
    }
    if ($d['quota'] !== null) {
        $d['quota_left'] ??= $d['quota'];
        if ($d['quota_left'] > $d['quota']) $e['quota_left'] = 'Sisa kuota melebihi total';
    } else $d['quota_left'] = null;
    $d['category_id'] = visible_category((int)$user['id'], $in['category_id'] ?? null);
    if ($e) throw new ApiError(reset($e), 422, $e);
    foreach (['code', 'description', 'terms', 'notes'] as $k) $d[$k] = $d[$k] === '' ? null : $d[$k];
    return $d;
}
function insert_promo(int $uid, array $d): int
{
    $d['user_id'] = $uid;
    $cols = array_keys($d);
    return insert('INSERT INTO promos (' . implode(',', $cols) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')', array_values($d));
}
function update_promo(int $id, array $d): void
{
    q('UPDATE promos SET ' . implode(',', array_map(fn($c) => "$c=?", array_keys($d))) . ' WHERE id=?', [...array_values($d), $id]);
}
function delete_promo(array $p): void
{
    q('DELETE FROM promos WHERE id=?', [$p['id']]);
    release_image($p['logo']); release_image($p['banner']);
}
