<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
$t = (string)($_GET['t'] ?? '');
$p = preg_match('/^[a-f0-9]{32}$/', $t) ? row('SELECT * FROM promos WHERE share_token=?', [$t]) : null;
$h = fn($v) => htmlspecialchars((string)$v, ENT_QUOTES);
if (!$p) http_response_code(404);
$tz = $p ? (string)val('SELECT timezone FROM users WHERE id=?', [$p['user_id']]) : 'UTC';
header('X-Robots-Tag: noindex');
?><!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title><?= $p ? $h($p['name']) : 'Promo tidak ditemukan' ?></title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css"><link rel="stylesheet" href="assets/css/app.css"></head>
<body class="auth-bg"><main class="container py-4" style="max-width:520px"><div class="card overflow-hidden">
<?php if (!$p): ?><div class="p-4">Tautan promo tidak ditemukan atau sudah dihapus.</div>
<?php else: ?>
  <?php if ($p['banner']): ?><img src="uploads/<?= $h($p['banner']) ?>" alt="" class="w-100" style="aspect-ratio:16/7;object-fit:cover"><?php endif ?>
  <div class="p-4">
    <div class="text-secondary"><?= $h($p['merchant']) ?></div><h1 class="h4 fw-bold"><?= $h($p['name']) ?></h1>
    <p>Berlaku sampai <strong><?= $h(fmt_local($p['ends_at'], $tz)) ?></strong> (<?= $h($tz) ?>)</p>
    <?php if ($p['code']): ?><div class="voucher mb-3"><code><?= $h($p['code']) ?></code></div><?php endif ?>
    <p style="white-space:pre-line"><?= $h($p['description']) ?></p>
    <?php if ($p['terms']): ?><h2 class="h6 fw-bold">Syarat dan ketentuan</h2><p style="white-space:pre-line"><?= $h($p['terms']) ?></p><?php endif ?>
    <?php if ($p['url']): ?><a class="btn btn-accent w-100" href="<?= $h($p['url']) ?>" rel="noopener noreferrer nofollow" target="_blank">Buka promo</a><?php endif ?>
  </div>
<?php endif ?>
</div></main></body></html>
