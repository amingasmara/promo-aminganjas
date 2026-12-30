<?php
declare(strict_types=1);

const EXPORT_COLS = ['name' => 'Nama Promo', 'store' => 'Nama Toko', 'merchant' => 'Sistem Asal', 'category' => 'Kategori', 'code' => 'Kode Promo', 'discount_type' => 'Jenis Diskon',
    'discount_value' => 'Nilai Diskon', 'start_date' => 'Tanggal Mulai', 'end_date' => 'Tanggal Berakhir', 'end_time' => 'Jam Berakhir',
    'description' => 'Deskripsi', 'terms' => 'Syarat', 'url' => 'Link', 'status' => 'Status', 'notes' => 'Catatan', 'quota' => 'Kuota', 'quota_left' => 'Sisa Kuota', 'detail' => 'Rincian Barang'];

function export_rows(array $user): array
{
    $tz = new DateTimeZone(valid_tz($user['timezone']) ? $user['timezone'] : 'UTC');
    $loc = function (string $utc) use ($tz) { $d = new DateTime($utc, new DateTimeZone('UTC')); return $d->setTimezone($tz); };
    $out = [array_values(EXPORT_COLS)];
    foreach (rows('SELECT p.*, c.name category FROM promos p LEFT JOIN categories c ON c.id=p.category_id WHERE p.user_id=? ORDER BY p.ends_at', [$user['id']]) as $p) {
        $p['start_date'] = $loc($p['starts_at'])->format('Y-m-d');
        $p['end_date'] = $loc($p['ends_at'])->format('Y-m-d');
        $p['end_time'] = $loc($p['ends_at'])->format('H:i');
        if ($p['end_reason']) $p['status'] = $p['end_reason'];
        $p['detail'] = items_text($p['discount_type'], $p['items']);
        $p['discount_type'] = DISCOUNT_TYPES[$p['discount_type']];
        $p['discount_value'] = (float)$p['discount_value'];
        $out[] = array_map(fn($k) => (string)($p[$k] ?? ''), array_keys(EXPORT_COLS));
    }
    return $out;
}
function send_csv(array $rows): never
{
    header('Content-Type: text/csv; charset=UTF-8');
    header('Content-Disposition: attachment; filename="promo-' . date('Ymd') . '.csv"');
    $f = fopen('php://output', 'w');
    fwrite($f, "\xEF\xBB\xBF");
    // Cegah CSV injection saat dibuka di Excel
    foreach ($rows as $r) fputcsv($f, array_map(fn($v) => preg_match('/^[=+\-@\t\r]/', $v) ? "'" . $v : $v, $r), ',', '"', '');
    exit;
}
function send_xlsx(array $rows): never
{
    if (!class_exists('ZipArchive')) throw new ApiError('Ekstensi PHP zip belum aktif. Gunakan export CSV.');
    $x = fn(string $s) => htmlspecialchars((string)preg_replace('/[^\x09\x0A\x0D\x20-\x{D7FF}\x{E000}-\x{FFFD}\x{10000}-\x{10FFFF}]/u', '', $s), ENT_XML1 | ENT_QUOTES);
    $col = fn(int $i) => chr(65 + $i);
    $sheet = '';
    foreach ($rows as $ri => $r) {
        $sheet .= '<row r="' . ($ri + 1) . '">';
        foreach ($r as $ci => $v) $sheet .= '<c r="' . $col($ci) . ($ri + 1) . '" t="inlineStr"' . ($ri ? '' : ' s="1"') . '><is><t xml:space="preserve">' . $x($v) . '</t></is></c>';
        $sheet .= '</row>';
    }
    $h = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    $ns = 'http://schemas.openxmlformats.org';
    $files = [
        '[Content_Types].xml' => "$h<Types xmlns=\"$ns/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/></Types>",
        '_rels/.rels' => "$h<Relationships xmlns=\"$ns/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"$ns/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>",
        'xl/workbook.xml' => "$h<workbook xmlns=\"$ns/spreadsheetml/2006/main\" xmlns:r=\"$ns/officeDocument/2006/relationships\"><sheets><sheet name=\"Promo\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>",
        'xl/_rels/workbook.xml.rels' => "$h<Relationships xmlns=\"$ns/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"$ns/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/><Relationship Id=\"rId2\" Type=\"$ns/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>",
        'xl/styles.xml' => "$h<styleSheet xmlns=\"$ns/spreadsheetml/2006/main\"><fonts count=\"2\"><font><sz val=\"11\"/><name val=\"Calibri\"/></font><font><b/><sz val=\"11\"/><name val=\"Calibri\"/></font></fonts><fills count=\"2\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill></fills><borders count=\"1\"><border/></borders><cellStyleXfs count=\"1\"><xf/></cellStyleXfs><cellXfs count=\"2\"><xf/><xf fontId=\"1\" applyFont=\"1\"/></cellXfs><cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles></styleSheet>",
        'xl/worksheets/sheet1.xml' => "$h<worksheet xmlns=\"$ns/spreadsheetml/2006/main\"><cols><col min=\"1\" max=\"16\" width=\"20\" customWidth=\"1\"/></cols><sheetData>$sheet</sheetData></worksheet>",
    ];
    $tmp = tempnam(sys_get_temp_dir(), 'xl');
    $z = new ZipArchive();
    $z->open($tmp, ZipArchive::OVERWRITE);
    foreach ($files as $n => $c) $z->addFromString($n, $c);
    $z->close();
    header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    header('Content-Disposition: attachment; filename="promo-' . date('Ymd') . '.xlsx"');
    header('Content-Length: ' . filesize($tmp));
    readfile($tmp); unlink($tmp);
    exit;
}

function read_csv_file(string $path): array
{
    $text = (string)file_get_contents($path);
    $text = preg_replace('/^\xEF\xBB\xBF/', '', $text);
    $first = strtok($text, "\n") ?: '';
    $delim = substr_count($first, ';') > substr_count($first, ',') ? ';' : ',';
    $f = fopen('php://temp', 'w+'); fwrite($f, $text); rewind($f);
    $out = [];
    while (($r = fgetcsv($f, null, $delim, '"', '')) !== false) {
        $out[] = array_map(fn($v) => preg_replace("/^'(?=[=+\-@\t\r])/", '', (string)$v), $r);
        if (count($out) > 1001) break;
    }
    return $out;
}
function read_xlsx_file(string $path): array
{
    if (!class_exists('ZipArchive')) throw new ApiError('Ekstensi PHP zip belum aktif. Gunakan file CSV.');
    $z = new ZipArchive();
    if ($z->open($path) !== true) throw new ApiError('File XLSX rusak');
    $load = function (string $n) use ($z) {
        $st = $z->statName($n);
        if (!$st || $st['size'] > 5_000_000) return null;
        return simplexml_load_string((string)$z->getFromName($n)) ?: null;
    };
    $shared = [];
    if ($ss = $load('xl/sharedStrings.xml')) foreach ($ss->si as $si) {
        $t = (string)$si->t; foreach ($si->r as $run) $t .= (string)$run->t; $shared[] = $t;
    }
    $sheet = $load('xl/worksheets/sheet1.xml');
    if (!$sheet) throw new ApiError('Sheet pertama tidak ditemukan atau terlalu besar');
    $out = [];
    foreach ($sheet->sheetData->row as $row) {
        $r = [];
        foreach ($row->c as $c) {
            preg_match('/^[A-Z]+/', (string)$c['r'], $m);
            $i = 0; foreach (str_split($m[0] ?? 'A') as $ch) $i = $i * 26 + ord($ch) - 64;
            if ($i > 40) continue;
            $t = (string)$c['t'];
            $r[$i - 1] = $t === 's' ? ($shared[(int)$c->v] ?? '') : ($t === 'inlineStr' ? (string)$c->is->t : (string)$c->v);
        }
        if ($r) { $full = []; for ($i = 0; $i <= max(array_keys($r)); $i++) $full[] = $r[$i] ?? ''; $out[] = $full; }
        if (count($out) > 1001) break;
    }
    return $out;
}
function parse_date_cell(string $v): string
{
    $v = trim($v);
    if (is_numeric($v) && $v > 30000 && $v < 80000) return gmdate('Y-m-d', ((int)$v - 25569) * 86400);
    if (preg_match('~^(\d{1,2})[/-](\d{1,2})[/-](\d{4})~', $v, $m)) return sprintf('%04d-%02d-%02d', $m[3], $m[2], $m[1]);
    return substr($v, 0, 10);
}
function category_by_name(int $uid, string $name): ?int
{
    $name = mb_substr(trim($name), 0, 80);
    if ($name === '') return null;
    $id = val('SELECT id FROM categories WHERE lower(name)=lower(?) AND (user_id IS NULL OR user_id=?) LIMIT 1', [$name, $uid]);
    if ($id) return (int)$id;
    return insert('INSERT INTO categories (user_id,name) VALUES (?,?)', [$uid, $name]);
}
function import_table(array $table, array $user): array
{
    if (count($table) < 2) throw new ApiError('File kosong. Gunakan format yang sama dengan hasil export.');
    if (count($table) > 1001) throw new ApiError('Maksimal 1000 baris per import');
    $labels = []; foreach (EXPORT_COLS as $k => $l) { $labels[mb_strtolower($l)] = $k; $labels[$k] = $k; }
    $labels['toko'] = 'merchant'; $labels['kode voucher'] = 'code';
    $head = array_map(fn($h) => $labels[mb_strtolower(trim($h))] ?? null, $table[0]);
    if (!in_array('name', $head, true) || !in_array('end_date', $head, true)) throw new ApiError('Kolom "Nama Promo" dan "Tanggal Berakhir" wajib ada');
    $types = []; foreach (DISCOUNT_TYPES as $k => $l) { $types[mb_strtolower($l)] = $k; $types[$k] = $k; }
    $ok = 0; $skipped = 0; $errors = [];
    foreach (array_slice($table, 1) as $n => $r) {
        if (!array_filter($r, fn($v) => trim($v) !== '')) continue;
        $in = [];
        foreach ($head as $i => $k) if ($k) $in[$k] = trim((string)($r[$i] ?? ''));
        $in['discount_type'] = $types[mb_strtolower($in['discount_type'] ?? '')] ?? 'percent';
        $in['end_date'] = parse_date_cell($in['end_date'] ?? '');
        $in['start_date'] = ($in['start_date'] ?? '') !== '' ? parse_date_cell($in['start_date']) : min(date('Y-m-d'), $in['end_date']);
        $t = $in['end_time'] ?? '';
        if (is_numeric($t) && $t < 1) $t = gmdate('H:i', (int)round($t * 86400));
        $in['end_time'] = preg_match('/^(\d{1,2})[:.](\d{2})/', $t, $m) ? sprintf('%02d:%02d', $m[1], $m[2]) : '23:59';
        try {
            $d = validate_promo($in, $user);
            if (val('SELECT 1 FROM promos WHERE user_id=? AND name=? AND merchant=? AND ends_at=? AND store=?', [$user['id'], $d['name'], $d['merchant'], $d['ends_at'], $d['store'] ?? ''])) { $skipped++; continue; }
            try { $list = parse_items((string)$d['discount_type'], $d['items']); } catch (ApiError) { $list = []; }
            $d['items'] = $list ? json_encode($list, JSON_UNESCAPED_UNICODE) : null;
            $d['category_id'] = category_by_name((int)$user['id'], $in['category'] ?? '');
            schedule_reminders(insert_promo((int)$user['id'], $d));
            $ok++;
        } catch (ApiError $e) { $errors[] = 'Baris ' . ($n + 2) . ': ' . $e->getMessage(); }
    }
    return ['imported' => $ok, 'skipped' => $skipped, 'errors' => array_slice($errors, 0, 20)];
}

const BACKUP_FIELDS = ['name', 'store', 'merchant', 'code', 'description', 'discount_type', 'discount_value', 'starts_at', 'ends_at', 'terms', 'url', 'status', 'quota', 'quota_left', 'is_favorite', 'used_at', 'notes', 'items', 'end_reason'];

function make_backup(array $user): array
{
    $out = ['app' => 'promo-reminder', 'version' => 1, 'exported_at' => gmdate('c'), 'prefs' => prefs($user),
        'categories' => rows('SELECT name,color,icon FROM categories WHERE user_id=?', [$user['id']]),
        'pending' => [], 'promos' => [],
        'memos' => rows('SELECT title,body,due_date,remind_days,remind_time FROM memos WHERE user_id=? ORDER BY id', [$user['id']])];
    $bytes = 0;
    foreach (rows('SELECT p.*, c.name category FROM promos p LEFT JOIN categories c ON c.id=p.category_id WHERE p.user_id=?', [$user['id']]) as $p) {
        $item = array_intersect_key($p, array_flip(BACKUP_FIELDS));
        $item['category'] = $p['category'];
        foreach (['logo', 'banner'] as $k) {
            if (!$p[$k]) continue;
            $data = (string)val('SELECT data FROM files WHERE name=?', [$p[$k]]);
            // Respons Vercel dibatasi 4,5 MB: gambar di luar kuota tidak disertakan
            if ($data !== '' && $bytes + strlen($data) < 3_500_000) { $item[$k . '_data'] = $data; $bytes += strlen($data); }
            elseif ($data !== '') $out['images_skipped'] = ($out['images_skipped'] ?? 0) + 1;
        }
        $item['reminders'] = rows("SELECT remind_at,note FROM reminders WHERE promo_id=? AND type='custom'", [$p['id']]);
        $out['promos'][] = $item;
    }
    foreach (rows('SELECT name,barcode,note,date_in,qty_left,unit,qty_left2,unit2,photo FROM pending_items WHERE user_id=?', [$user['id']]) as $x) {
        if ($x['photo']) {
            $data = (string)val('SELECT data FROM files WHERE name=?', [$x['photo']]);
            if ($data !== '' && $bytes + strlen($data) < 3_500_000) { $x['photo_data'] = $data; $bytes += strlen($data); }
            elseif ($data !== '') $out['images_skipped'] = ($out['images_skipped'] ?? 0) + 1;
        }
        unset($x['photo']);
        $out['pending'][] = $x;
    }
    return $out;
}
function valid_utc(mixed $v): ?string
{
    if (!is_string($v)) return null;
    $d = DateTime::createFromFormat('!Y-m-d H:i:s', $v);
    return $d && $d->format('Y-m-d H:i:s') === $v ? $v : null;
}
function restore_backup(array $data, array $user, bool $replace): array
{
    if (($data['app'] ?? '') !== 'promo-reminder' || !is_array($data['promos'] ?? null)) throw new ApiError('File backup tidak dikenali');
    if (count($data['promos']) > 3000) throw new ApiError('Backup terlalu besar');
    $uid = (int)$user['id'];
    $old = $replace ? rows('SELECT * FROM promos WHERE user_id=?', [$uid]) : [];
    $n = 0; $skipped = 0;
    db()->beginTransaction();
    try {
        if ($replace) q('DELETE FROM promos WHERE user_id=?', [$uid]);
        foreach ((array)($data['categories'] ?? []) as $c) {
            $id = category_by_name($uid, (string)($c['name'] ?? ''));
            if ($id && preg_match('/^#[0-9a-fA-F]{6}$/', (string)($c['color'] ?? '')))
                q('UPDATE categories SET color=?, icon=? WHERE id=? AND user_id=?', [$c['color'], preg_replace('/[^a-z0-9-]/', '', (string)($c['icon'] ?? 'tag')), $id, $uid]);
        }
        foreach (array_slice((array)($data['memos'] ?? []), 0, 200) as $m)
        {
            [$title, $body] = memo_fields(is_string($m) ? ['body' => $m] : $m);
            if (!val('SELECT 1 FROM memos WHERE user_id=? AND title=? AND body=?', [$uid, $title, $body])) add_memo($uid, is_string($m) ? ['body' => $m] : $m);
        }
        foreach (array_slice((array)($data['pending'] ?? []), 0, 3000) as $x) {
            [$name, $barcode, $note, $date, $qty, $unit, $qty2, $unit2] = pending_fields($x, 1);
            if (val('SELECT 1 FROM pending_items WHERE user_id=? AND lower(name)=lower(?) AND barcode=?', [$uid, $name, $barcode])) continue;
            $photo = !empty($x['photo_data']) && is_string($x['photo_data']) ? store_image_bytes((string)base64_decode($x['photo_data'])) : null;
            q('INSERT INTO pending_items (user_id,name,barcode,note,date_in,qty_left,unit,qty_left2,unit2,photo) VALUES (?,?,?,?,?,?,?,?,?,?)', [$uid, $name, $barcode, $note, $date, $qty, $unit, $qty2, $unit2, $photo]);
        }
        foreach ($data['promos'] as $p) {
            $start = valid_utc($p['starts_at'] ?? null); $end = valid_utc($p['ends_at'] ?? null);
            if (!$start || !$end || empty($p['name']) || empty($p['merchant']) || !isset(DISCOUNT_TYPES[$p['discount_type'] ?? ''])) { $skipped++; continue; }
            if (val('SELECT 1 FROM promos WHERE user_id=? AND name=? AND merchant=? AND ends_at=? AND store=?', [$uid, $p['name'], $p['merchant'], $end, (string)($p['store'] ?? '')])) { $skipped++; continue; }
            $d = [];
            foreach (BACKUP_FIELDS as $k) $d[$k] = is_scalar($p[$k] ?? null) ? $p[$k] : null;
            $d['starts_at'] = $start; $d['ends_at'] = $end;
            $d['used_at'] = valid_utc($d['used_at']);
            $d['url'] = clean_url((string)$d['url']) ?: null;
            $d['status'] = $d['status'] === 'nonaktif' ? 'nonaktif' : 'aktif';
            $d['end_reason'] = $d['status'] === 'nonaktif' && in_array($d['end_reason'], END_REASONS, true) ? $d['end_reason'] : null;
            $d['is_favorite'] = $d['is_favorite'] ? 1 : 0;
            $d['discount_value'] = (float)$d['discount_value'];
            $d['store'] = mb_substr((string)$d['store'], 0, 120);
            $d['category_id'] = category_by_name($uid, (string)($p['category'] ?? ''));
            foreach (['logo', 'banner'] as $k) if (!empty($p[$k . '_data']) && is_string($p[$k . '_data'])) $d[$k] = store_image_bytes((string)base64_decode($p[$k . '_data']));
            $id = insert_promo($uid, $d);
            foreach ((array)($p['reminders'] ?? []) as $r) if (valid_utc($r['remind_at'] ?? null)) {
                $past = utc_ts($r['remind_at']) < time();
                q("INSERT INTO reminders (promo_id,type,remind_at,note,sent_at,skipped) VALUES (?,'custom',?,?,?,?)",
                    [$id, $r['remind_at'], mb_substr((string)($r['note'] ?? ''), 0, 200) ?: null, $past ? now_utc() : null, $past ? 1 : 0]);
            }
            schedule_reminders($id);
            $n++;
        }
        db()->commit();
    } catch (Throwable $e) {
        db()->rollBack();
        
        throw $e;
    }
    foreach ($old as $p) { release_image($p['logo']); release_image($p['banner']); }
    return ['restored' => $n, 'skipped' => $skipped];
}
