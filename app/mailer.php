<?php
declare(strict_types=1);

function smtp_cmd($fp, ?string $cmd, int $expect): void
{
    if ($cmd !== null) fwrite($fp, $cmd . "\r\n");
    do { $line = fgets($fp, 1024); if ($line === false) throw new RuntimeException('SMTP terputus'); } while (isset($line[3]) && $line[3] === '-');
    if ((int)substr($line, 0, 3) !== $expect) throw new RuntimeException('SMTP: ' . trim($line));
}

/** Kirim email via SMTP (jika diisi admin) atau fungsi mail() bawaan. */
function send_email(string $to, string $subject, string $text): bool
{
    if (setting('email_enabled', '0') !== '1') return false;
    $from = setting('mail_from');
    if (!filter_var($from, FILTER_VALIDATE_EMAIL) || !filter_var($to, FILTER_VALIDATE_EMAIL)) return false;
    $site = str_replace(["\r", "\n", '"'], '', setting('site_name', 'Promo Reminder'));
    $subj = '=?UTF-8?B?' . base64_encode(str_replace(["\r", "\n"], ' ', $subject)) . '?=';
    $headers = [
        'From: =?UTF-8?B?' . base64_encode($site) . "?= <$from>",
        'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64',
    ];
    $body = chunk_split(base64_encode($text));
    $host = setting('smtp_host');
    try {
        if ($host === '') return @mail($to, $subj, $body, implode("\r\n", $headers));
        $sec = setting('smtp_secure', 'tls');
        $port = (int)setting('smtp_port', '587');
        $fp = @stream_socket_client(($sec === 'ssl' ? 'ssl://' : 'tcp://') . "$host:$port", $en, $es, 10);
        if (!$fp) throw new RuntimeException("Tidak bisa konek SMTP: $es");
        stream_set_timeout($fp, 10);
        smtp_cmd($fp, null, 220);
        smtp_cmd($fp, 'EHLO localhost', 250);
        if ($sec === 'tls') {
            smtp_cmd($fp, 'STARTTLS', 220);
            if (!stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) throw new RuntimeException('STARTTLS gagal');
            smtp_cmd($fp, 'EHLO localhost', 250);
        }
        if (($user = setting('smtp_user')) !== '') {
            smtp_cmd($fp, 'AUTH LOGIN', 334);
            smtp_cmd($fp, base64_encode($user), 334);
            smtp_cmd($fp, base64_encode(setting('smtp_pass')), 235);
        }
        smtp_cmd($fp, "MAIL FROM:<$from>", 250);
        smtp_cmd($fp, "RCPT TO:<$to>", 250);
        smtp_cmd($fp, 'DATA', 354);
        $msg = implode("\r\n", array_merge(["To: <$to>", "Subject: $subj", 'Date: ' . gmdate('r')], $headers)) . "\r\n\r\n" . $body;
        smtp_cmd($fp, $msg . "\r\n.", 250);
        fwrite($fp, "QUIT\r\n");
        fclose($fp);
        return true;
    } catch (Throwable $e) { error_log('email: ' . $e->getMessage()); return false; }
}
