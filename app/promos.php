<?php
declare(strict_types=1);

const DISCOUNT_TYPES = ['percent' => 'Persentase', 'amount' => 'Potongan harga', 'cashback' => 'Cashback', 'free_shipping' => 'Gratis ongkir', 'bogo' => 'Beli 1 gratis 1'];

function promo_out(array $p): array
{
    foreach (['id', 'user_id', 'category_id', 'quota', 'quota_left'] as $k) $p[$k] = $p[$k] === null ? null : (int)$p[$k];
    $p['discount_value'] = (float)$p['discount_value'];
    $p['is_favorite'] = (bool)$p['is_favorite'];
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
function validate_promo(array $in, array $user): array
{
    $s = fn(string $k) => trim((string)(is_scalar($in[$k] ?? '') ? ($in[$k] ?? '') : ''));
    $e = [];
    $d = ['name' => $s('name'), 'merchant' => $s('merchant'), 'code' => $s('code'), 'description' => $s('description'),
        'terms' => $s('terms'), 'notes' => $s('notes'), 'discount_type' => $s('discount_type')];
    foreach (['name' => [160, 'Nama promo'], 'merchant' => [120, 'Sistem asal']] as $k => [$max, $label]) {
        if ($d[$k] === '') $e[$k] = "$label wajib diisi";
        elseif (mb_strlen($d[$k]) > $max) $e[$k] = "$label maksimal $max karakter";
    }
    if (mb_strlen($d['code']) > 80) $e['code'] = 'Kode maksimal 80 karakter';
    foreach (['description', 'terms', 'notes'] as $k) if (mb_strlen($d[$k]) > 5000) $e[$k] = 'Maksimal 5000 karakter';
    if (!isset(DISCOUNT_TYPES[$d['discount_type']])) $e['discount_type'] = 'Pilih jenis diskon';

    $val = $s('discount_value') === '' ? 0 : $s('discount_value');
    if (!is_numeric($val) || $val < 0 || $val > 999999999999) $e['discount_value'] = 'Nilai diskon harus angka positif';
    elseif ($d['discount_type'] === 'percent' && ($val <= 0 || $val > 100)) $e['discount_value'] = 'Persentase harus 1–100';
    elseif (in_array($d['discount_type'], ['amount', 'cashback'], true) && $val <= 0) $e['discount_value'] = 'Isi nominal diskon';
    $d['discount_value'] = is_numeric($val) ? $val : 0;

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
