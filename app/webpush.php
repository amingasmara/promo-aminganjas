<?php
declare(strict_types=1);
/* Web Push (VAPID RFC 8292 + enkripsi aes128gcm RFC 8291) tanpa library tambahan. */

function b64u(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
function b64u_dec(string $s): string { return (string)base64_decode(strtr($s, '-_', '+/')); }

function ec_new_key(): OpenSSLAsymmetricKey
{
    global $CONFIG;
    $opt = ['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC];
    if (!empty($CONFIG['openssl_cnf'])) $opt['config'] = $CONFIG['openssl_cnf'];
    $k = openssl_pkey_new($opt);
    if (!$k) throw new RuntimeException('OpenSSL tidak bisa membuat kunci EC. Di XAMPP Windows set openssl_cnf pada app/config.php');
    return $k;
}
function ec_public_raw(OpenSSLAsymmetricKey $k): string
{
    $d = openssl_pkey_get_details($k)['ec'];
    return "\x04" . str_pad($d['x'], 32, "\0", STR_PAD_LEFT) . str_pad($d['y'], 32, "\0", STR_PAD_LEFT);
}
function ec_raw_to_pem(string $raw): string
{
    $der = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $raw;
    return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END PUBLIC KEY-----\n";
}
function generate_vapid(?string $cnf = null): array
{
    global $CONFIG;
    if ($cnf) $CONFIG['openssl_cnf'] = $cnf;
    $k = ec_new_key();
    $pem = '';
    openssl_pkey_export($k, $pem, null, $cnf ? ['config' => $cnf] : []);
    return ['public' => b64u(ec_public_raw($k)), 'private_pem' => $pem];
}

function webpush_encrypt(string $payload, string $p256dh, string $auth): string
{
    $uaPub = b64u_dec($p256dh);
    $authSecret = b64u_dec($auth);
    if (strlen($uaPub) !== 65 || strlen($authSecret) < 16) throw new RuntimeException('Subscription tidak valid');
    $as = ec_new_key();
    $asPub = ec_public_raw($as);
    $shared = openssl_pkey_derive(openssl_pkey_get_public(ec_raw_to_pem($uaPub)), $as, 32);
    if ($shared === false) throw new RuntimeException('Gagal ECDH');
    $shared = str_pad($shared, 32, "\0", STR_PAD_LEFT);
    $ikm = hash_hkdf('sha256', $shared, 32, "WebPush: info\0" . $uaPub . $asPub, $authSecret);
    $salt = random_bytes(16);
    $cek = hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\0", $salt);
    $nonce = hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\0", $salt);
    $tag = '';
    $cipher = openssl_encrypt($payload . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag);
    return $salt . pack('N', 4096) . chr(65) . $asPub . $cipher . $tag;
}

function vapid_header(string $endpoint): string
{
    global $CONFIG;
    $p = parse_url($endpoint);
    $aud = $p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '');
    $data = b64u(json_encode(['typ' => 'JWT', 'alg' => 'ES256'])) . '.' .
        b64u(json_encode(['aud' => $aud, 'exp' => time() + 43200, 'sub' => $CONFIG['vapid']['subject']], JSON_UNESCAPED_SLASHES));
    openssl_sign($data, $der, $CONFIG['vapid']['private_pem'], OPENSSL_ALGO_SHA256);
    // Tanda tangan DER -> R||S 64 byte
    $o = 3;
    if (ord($der[1]) & 0x80) $o += ord($der[1]) & 0x7f;
    $rl = ord($der[$o]); $r = substr($der, $o + 1, $rl);
    $o += $rl + 2;
    $sl = ord($der[$o]); $s = substr($der, $o + 1, $sl);
    $sig = str_pad(ltrim($r, "\0"), 32, "\0", STR_PAD_LEFT) . str_pad(ltrim($s, "\0"), 32, "\0", STR_PAD_LEFT);
    return 'vapid t=' . $data . '.' . b64u($sig) . ', k=' . $CONFIG['vapid']['public'];
}

/** Hanya endpoint HTTPS publik (mencegah SSRF). Mengembalikan IP yang dipakai, atau null. */
function push_endpoint_ip(string $endpoint): ?string
{
    $p = parse_url($endpoint);
    if (($p['scheme'] ?? '') !== 'https' || empty($p['host']) || isset($p['user']) || ($p['port'] ?? 443) !== 443) return null;
    $ip = gethostbyname($p['host']);
    return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) ? $ip : null;
}

/** Kirim ke semua perangkat milik user. Mengembalikan jumlah yang berhasil. */
function send_push(int $userId, array $data): int
{
    $ok = 0;
    foreach (rows('SELECT * FROM push_subscriptions WHERE user_id=?', [$userId]) as $sub) {
        try {
            $ip = push_endpoint_ip($sub['endpoint']);
            if (!$ip) continue;
            $body = webpush_encrypt(json_encode($data, JSON_UNESCAPED_UNICODE), $sub['p256dh'], $sub['auth']);
            $ch = curl_init($sub['endpoint']);
            curl_setopt_array($ch, [
                CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
                CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
                CURLOPT_HTTPHEADER => ['TTL: 86400', 'Urgency: high', 'Content-Type: application/octet-stream',
                    'Content-Encoding: aes128gcm', 'Authorization: ' . vapid_header($sub['endpoint'])],
            ]);
            curl_exec($ch);
            $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
            if ($code >= 200 && $code < 300) $ok++;
            elseif ($code === 404 || $code === 410) q('DELETE FROM push_subscriptions WHERE id=?', [$sub['id']]);
            else error_log("push gagal HTTP $code " . curl_error($ch));
        } catch (Throwable $e) { error_log('push: ' . $e->getMessage()); }
    }
    return $ok;
}
