<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
$me = current_user();
$site = setting('site_name', 'Promo Reminder');
$h = fn($v) => htmlspecialchars((string)$v, ENT_QUOTES);
header('Cache-Control: no-store');
header('X-Frame-Options: DENY');
header("Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; script-src 'self' https://cdn.jsdelivr.net; object-src 'none'; base-uri 'self'");
$v = fn(string $f) => $f . '?v=' . substr((string)(getenv('VERCEL_DEPLOYMENT_ID') ?: 'dev1'), -8);
?><!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title><?= $h($site) ?></title>
<meta name="theme-color" content="#6D4AFF">
<link rel="manifest" href="manifest.php">
<link rel="icon" href="assets/icons/icon-192.png">
<link rel="apple-touch-icon" href="assets/icons/icon-192.png">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css">
<link rel="stylesheet" href="<?= $v('assets/css/app.css') ?>">
</head>
<body data-csrf="<?= $h($_SESSION['csrf']) ?>" data-auth="<?= $me ? '1' : '0' ?>" data-site="<?= $h($site) ?>" data-register="<?= setting('registration_open', '1') === '1' ? '1' : '0' ?>">
<div id="root"></div>
<div class="toast-container position-fixed top-0 end-0 p-3" id="toasts"></div>
<div class="modal fade" id="modal" tabindex="-1" aria-hidden="true"><div class="modal-dialog modal-lg modal-dialog-scrollable modal-fullscreen-sm-down"><div class="modal-content" id="modalContent"></div></div></div>
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/js/bootstrap.bundle.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.6.4/dist/chart.umd.js"></script>
<script src="https://cdn.jsdelivr.net/npm/lucide@1.96.0/dist/umd/lucide.min.js"></script>
<script src="<?= $v('assets/js/core.js') ?>"></script>
<script src="<?= $v('assets/js/views.js') ?>"></script>
<script src="<?= $v('assets/js/admin.js') ?>"></script>
<script src="<?= $v('assets/js/main.js') ?>"></script>
</body>
</html>
