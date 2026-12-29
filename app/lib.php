<?php
declare(strict_types=1);

class ApiError extends RuntimeException
{
    public function __construct(string $msg, public int $status = 422, public array $fields = []) { parent::__construct($msg); }
}

function db(): PDO
{
    static $pdo;
    global $CONFIG;
    if (!$pdo) {
        $c = $CONFIG['db'];
        $hosts = explode(',', $c['host']); // boleh lebih dari satu host pooler, dicoba berurutan
        foreach ($hosts as $i => $host) {
            try {
                $pdo = new PDO("pgsql:host=$host;port={$c['port']};dbname={$c['name']};sslmode={$c['sslmode']};connect_timeout=5", $c['user'], $c['pass'], [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES => true, // wajib untuk pooler mode transaksi
                ]);
                $GLOBALS['db_host_index'] = $i;
                break;
            } catch (PDOException $e) {
                error_log("DB $host: " . $e->getMessage());
                if ($i === count($hosts) - 1) throw $e;
            }
        }
    }
    return $pdo;
}
/** INSERT lalu kembalikan id (lastval() tidak aman lewat pooler). */
function insert(string $sql, array $args = []): int { return (int)val($sql . ' RETURNING id', $args); }
function client_ip(): string
{
    $ip = trim(explode(',', $_SERVER['HTTP_X_REAL_IP'] ?? $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? 'cli')[0]);
    return substr($ip, 0, 45);
}
class DbSessions implements SessionHandlerInterface, SessionUpdateTimestampHandlerInterface
{
    const LIFE = 1209600;
    public function open(string $path, string $name): bool { return true; }
    public function close(): bool { return true; }
    public function read(string $id): string { return (string)val('SELECT data FROM sessions WHERE id=? AND expires>?', [$id, time()]); }
    public function write(string $id, string $data): bool
    {
        q('INSERT INTO sessions (id,data,expires) VALUES (?,?,?) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data, expires=EXCLUDED.expires', [$id, $data, time() + self::LIFE]);
        return true;
    }
    public function destroy(string $id): bool { q('DELETE FROM sessions WHERE id=?', [$id]); return true; }
    public function gc(int $max): int|false { return q('DELETE FROM sessions WHERE expires<?', [time()])->rowCount(); }
    public function validateId(string $id): bool { return (bool)val('SELECT 1 FROM sessions WHERE id=? AND expires>?', [$id, time()]); }
    public function updateTimestamp(string $id, string $data): bool { return $this->write($id, $data); }
}
function q(string $sql, array $args = []): PDOStatement { $s = db()->prepare($sql); $s->execute($args); return $s; }
function row(string $sql, array $args = []): ?array { return q($sql, $args)->fetch() ?: null; }
function rows(string $sql, array $args = []): array { return q($sql, $args)->fetchAll(); }
function val(string $sql, array $args = []): mixed { return q($sql, $args)->fetchColumn(); }

function now_utc(): string { return gmdate('Y-m-d H:i:s'); }
function iso(?string $dt): ?string { return $dt ? str_replace(' ', 'T', $dt) . 'Z' : null; }

function setting(string $k, string $default = ''): string
{
    $v = val('SELECT v FROM settings WHERE k=?', [$k]);
    return $v === false ? $default : (string)$v;
}
function set_setting(string $k, string $v): void
{
    q('INSERT INTO settings (k,v) VALUES (?,?) ON CONFLICT (k) DO UPDATE SET v=EXCLUDED.v', [$k, $v]);
}

const DEFAULT_PREFS = [
    'inapp' => true, 'push' => true, 'email' => false, 'sound' => true,
    'start' => true, 'd7' => true, 'd3' => true, 'd1' => true, 'h1' => true, 'low_quota' => true, 'expired' => true,
];
function prefs(array $user): array
{
    return array_merge(DEFAULT_PREFS, json_decode($user['prefs'] ?? '', true) ?: []);
}
function valid_tz(string $tz): bool
{
    static $all;
    $all ??= array_flip(DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC));
    return isset($all[$tz]);
}

function log_activity(?int $uid, string $action, string $detail = ''): void
{
    q('INSERT INTO activity_logs (user_id,action,detail,ip) VALUES (?,?,?,?)',
        [$uid, $action, mb_substr($detail, 0, 255), client_ip()]);
}

function start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) return;
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    $life = DbSessions::LIFE;
    session_set_save_handler(new DbSessions(), true);
    ini_set('session.gc_probability', '1');
    ini_set('session.gc_divisor', '100');
    ini_set('session.use_strict_mode', '1');
    session_name('PRSESS');
    session_set_cookie_params(['lifetime' => $life, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Lax']);
    session_start();
    $_SESSION['csrf'] ??= bin2hex(random_bytes(24));
}
function current_user(): ?array
{
    start_session();
    if (empty($_SESSION['uid'])) return null;
    $u = row('SELECT * FROM users WHERE id=? AND is_active=1', [$_SESSION['uid']]);
    if (!$u || (int)$u['session_version'] !== (int)($_SESSION['sv'] ?? -1)) { unset($_SESSION['uid']); return null; }
    return $u;
}

/* ---------- Upload gambar ---------- */
const IMG_TYPES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif'];
const IMG_MAX = 1536 * 1024; // batas body Vercel 4,5 MB

function store_image_bytes(string $bytes): string
{
    if (strlen($bytes) > IMG_MAX) throw new ApiError('Ukuran gambar maksimal 1,5 MB');
    $info = @getimagesizefromstring($bytes);
    $mime = $info['mime'] ?? '';
    if (!isset(IMG_TYPES[$mime])) throw new ApiError('File harus berupa gambar JPG, PNG, WEBP, atau GIF');
    $name = bin2hex(random_bytes(16)) . '.' . IMG_TYPES[$mime];
    q('INSERT INTO files (name,mime,data) VALUES (?,?,?)', [$name, $mime, base64_encode($bytes)]);
    return $name;
}
function handle_upload(string $field): ?string
{
    $f = $_FILES[$field] ?? null;
    if (!$f || $f['error'] === UPLOAD_ERR_NO_FILE) return null;
    if ($f['error'] !== UPLOAD_ERR_OK) throw new ApiError('Upload gagal. Periksa ukuran file (maks 1,5 MB)');
    if (!is_uploaded_file($f['tmp_name']) || $f['size'] > IMG_MAX) throw new ApiError('Ukuran gambar maksimal 1,5 MB');
    return store_image_bytes((string)file_get_contents($f['tmp_name']));
}
/** Hapus file hanya jika tidak dipakai lagi (duplikat promo bisa berbagi gambar). */
function release_image(?string $name): void
{
    if (!$name) return;
    $used = (int)val('SELECT (SELECT COUNT(*) FROM promos WHERE logo=? OR banner=?) + (SELECT COUNT(*) FROM users WHERE avatar=?) + (SELECT COUNT(*) FROM banners WHERE image=?) + (SELECT COUNT(*) FROM pending_items WHERE photo=?)', [$name, $name, $name, $name, $name]);
    if (!$used) q('DELETE FROM files WHERE name=?', [$name]);
}
function img_url(?string $n): ?string { return $n ? 'uploads/' . $n : null; }

function clean_url(string $u): ?string
{
    $u = trim($u);
    if ($u === '') return null;
    if (!preg_match('~^[a-z][a-z0-9+.-]*:~i', $u)) $u = 'https://' . $u;
    if (!filter_var($u, FILTER_VALIDATE_URL) || !preg_match('~^https?://~i', $u) || strlen($u) > 500) return '';
    return $u;
}
