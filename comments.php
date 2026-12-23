<?php
// 12/16 運営者「各ページごとにコメントをかけるように」＝みんなの声。書き込みは預かるだけ。PC の AI が確かめてからページに載せる。
// 12/19 運営者「みんなの声がなかなか書いてくれない…表示とかを考えて」＝1回押すだけの投票（a=vote）と、確かめ済みの声をすぐ見せる feed を足した。
declare(strict_types=1);
require __DIR__ . '/comments-config.php';
// 預かりの置き場：公開の外を先に試す（書けなければ公開の中の _cm・.htaccess で閉じる）
$dir = '';
foreach ([dirname(__DIR__) . '/site-comments-data', __DIR__ . '/_cm'] as $d) { if (!is_dir($d)) { @mkdir($d, 0755, true); } if (is_dir($d) && is_writable($d)) { $dir = $d; break; } }
$a = is_string($_GET['a'] ?? null) ? $_GET['a'] : '';
// 12/19 運営者「共通化できないかな」：2サイトは同じサーバーにあるので、書くのは自分の置き場だけ、数える時は両方を読んで合わせる（読めなければ自分の分だけ）
$pair = ['xn--eckzbxdsa9hc8czd.com' => 'xn--rjzmvp8p.com', 'xn--rjzmvp8p.com' => 'xn--eckzbxdsa9hc8czd.com']; $peer = '';
$ph = $pair[basename(dirname(__DIR__))] ?? ''; if ($ph !== '') { foreach (['/site-comments-data', '/public_html/_cm'] as $d) { $d = dirname(__DIR__, 2) . '/' . $ph . $d; if (@is_readable($d . '/polls.json')) { $peer = $d; break; } } }
if ($a === 'js') { // 画面の動き（cm-live.js）。5分だけ覚えさせる＝直すときに面を上げ直さなくてよい
  $f = __DIR__ . '/cm-live.js'; $pl = []; $tm = []; $qs = []; $ev = is_string($_GET['ev'] ?? null) ? $_GET['ev'] : ''; $nw = time(); foreach (readj($dir . '/polls.json') as $k => $d) { if (isset($d['pg'])) { /* 実況タイムライン：その面の、前後2日の問いだけ */ if ($d['pg'] !== $ev || (isset($d['to']) && strtotime($d['to']) < $nw - 172800) || (isset($d['from']) && strtotime($d['from']) > $nw + 172800)) { continue; } $qs[$k] = [$d['q'] ?? '', $d['s'] ?? '', $d['n'] ?? '']; } $pl[$k] = $d['c']; if (isset($d['from']) || isset($d['to'])) { $tm[$k] = [$d['from'] ?? '', $d['to'] ?? '']; } } $pre = 'window.CMPOLLS=' . json_encode((object)$pl, JSON_UNESCAPED_UNICODE) . ';window.CMTIME=' . json_encode((object)$tm) . ($qs ? ';window.CMQ=' . json_encode($qs, JSON_UNESCAPED_UNICODE) : '') . ";\n"; $tag = '"' . md5((string)filemtime($f) . filesize($f) . $pre) . '"'; header('Content-Type: application/javascript; charset=utf-8'); header('Cache-Control: public, max-age=300'); header('ETag: ' . $tag);
  if (($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $tag) { http_response_code(304); exit; } echo $pre; readfile($f); exit;
}
header('Cache-Control: no-store, private');
if ($dir === '') { if ($a === 'stat') { echo 'no-dir ' . (is_writable(__DIR__) ? 'root-w' : 'root-ro'); exit; } http_response_code(503); exit; }
if ($a === 'stat' && hash_equals(CM_KEY, (string)($_GET['key'] ?? ''))) { echo ($peer !== '' ? 'peer-ok ' : 'peer-none ') . basename($dir) . ' ' . (file_exists($dir . '/pending.jsonl') ? filesize($dir . '/pending.jsonl') : 0); foreach (glob($dir . '/*') ?: [] as $f) { echo "\n" . basename($f) . ' ' . filesize($f); } exit; }
if (!file_exists($dir . '/.htaccess')) { @file_put_contents($dir . '/.htaccess', "Require all denied\n"); }
function s(string $k, int $max): string { $v = isset($_POST[$k]) && is_string($_POST[$k]) ? trim($_POST[$k]) : ''; $v = str_replace(["\r\n", "\r"], "\n", $v); return mb_substr($v, 0, $max, 'UTF-8'); }
function out(array $j, int $code = 200): void { http_response_code($code); header('Content-Type: application/json; charset=utf-8'); echo json_encode($j, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE); exit; }
function readj(string $f): array { $fh = @fopen($f, 'r'); if (!$fh) { return []; } flock($fh, LOCK_SH); $t = stream_get_contents($fh); flock($fh, LOCK_UN); fclose($fh); $j = $t ? json_decode($t, true) : null; return is_array($j) ? $j : []; }
// 鍵を掛けて JSON を書き換える
function editj(string $f, callable $fn) { $fh = fopen($f, 'c+'); if (!$fh) { out(['ok' => 0], 503); } flock($fh, LOCK_EX); $j = json_decode(stream_get_contents($fh) ?: '{}', true); if (!is_array($j)) { $j = []; } $r = $fn($j); ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($j, JSON_UNESCAPED_UNICODE)); fflush($fh); flock($fh, LOCK_UN); fclose($fh); return $r; }
// 連打を止める印（IP はそのまま残さず、10分で消す短い印だけ）
function tooMany(string $dir, string $who, int $max): bool { return editj($dir . '/rate.json', function (array &$rate) use ($who, $max) { $now = time(); foreach ($rate as $k => $ts) { $rate[$k] = array_values(array_filter($ts, fn($t) => $t > $now - 600)); if (!$rate[$k]) { unset($rate[$k]); } } if (count($rate[$who] ?? []) >= $max) { return true; } $rate[$who][] = $now; return false; }); }
$ipHash = substr(hash('sha256', CM_SALT . ($_SERVER['REMOTE_ADDR'] ?? '')), 0, 16);
// ブラウザの印（でたらめな16字。名前や端末の情報は入れない）
$ck = is_string($_COOKIE['cmv'] ?? null) && preg_match('/^[a-f0-9]{16}$/', $_COOKIE['cmv']) ? $_COOKIE['cmv'] : '';
function newck(): void { setcookie('cmv', bin2hex(random_bytes(8)), ['expires' => time() + 90 * 86400, 'path' => '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Lax']); }
function voter(string $ck, string $ipHash, string $poll): string { return substr(hash('sha256', CM_SALT . '|' . $poll . '|' . ($ck !== '' ? 'c' . $ck : 'i' . $ipHash)), 0, 16); }
// 票のファイルを読む。無ければ空、あるのに読めなければ null（0票と見せないため）
function votes(string $f): ?array { if (!@file_exists($f)) { return []; } $fh = @fopen($f, 'r'); if (!$fh) { return null; } flock($fh, LOCK_SH); $t = stream_get_contents($fh); flock($fh, LOCK_UN); fclose($fh); if ($t === '') { return []; } $j = is_string($t) ? json_decode($t, true) : null; return is_array($j) ? $j : null; }
function tally(string $dir, string $poll, array $def, string $peer = ''): ?array { $v = votes($dir . '/vote-' . $poll . '.json'); if ($v === null) { return null; } if ($peer !== '') { $v += votes($peer . '/vote-' . $poll . '.json') ?? []; } $n = array_fill_keys(array_keys($def['c']), 0); foreach ($v as $c) { if (isset($n[$c])) { $n[$c]++; } } return $n; }

// PC の取り出し（鍵つき）
if ($a === 'pull') {
  if (!hash_equals(CM_KEY, (string)($_GET['key'] ?? ''))) { out(['error' => 'key'], 403); }
  $p = $dir . '/pending.jsonl';
  if (file_exists($p)) { @rename($p, $dir . '/pull-' . gmdate('YmdHis') . '-' . bin2hex(random_bytes(3)) . '.jsonl'); }
  $items = []; // ack の前に PC が落ちても失わないよう、取り出し済みの控えも一緒に返す（PC 側は id で二重を外す）
  foreach (glob($dir . '/pull-*.jsonl') ?: [] as $f) { foreach (file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $l) { $j = json_decode($l, true); if ($j) { $items[] = $j; } } }
  $votes = []; foreach (readj($dir . '/polls.json') as $id => $def) { $votes[$id] = array_sum(tally($dir, (string)$id, $def) ?? []); }
  $seen = []; foreach (glob($dir . '/seen-*') ?: [] as $f) { $seen[substr(basename($f), 5)] = filesize($f); }
  out(['items' => $items, 'votes' => $votes, 'seen' => $seen, 'share' => (object)readj($dir . '/share.json')]);
}
if ($a === 'ack') { // PC が受け取った印。取り出し済みの控えを消す
  if (!hash_equals(CM_KEY, (string)($_GET['key'] ?? ''))) { out(['error' => 'key'], 403); }
  foreach (glob($dir . '/pull-*.jsonl') ?: [] as $f) { @unlink($f); }
  out(['ok' => 1]);
}
if ($a === 'publish') { // PC から：確かめ済みの声（feed）と投票の一覧（polls）
  if (!hash_equals(CM_KEY, (string)($_POST['key'] ?? ''))) { out(['error' => 'key'], 403); }
  $done = [];
  foreach (['feed', 'polls'] as $k) { $j = json_decode((string)($_POST[$k] ?? ''), true); if (is_array($j)) { $t = $dir . '/' . $k . '.json.tmp'; file_put_contents($t, json_encode($j, JSON_UNESCAPED_UNICODE), LOCK_EX); rename($t, $dir . '/' . $k . '.json'); $done[] = $k; } }
  out(['ok' => 1, 'done' => $done]);
}
if ($a === 'clearvote') { // 試しの票を消す（鍵つき）
  if (!hash_equals(CM_KEY, (string)($_POST['key'] ?? ''))) { out(['error' => 'key'], 403); }
  $p = s('poll', 40); if (!preg_match('/^[a-z0-9-]{3,40}$/', $p)) { out(['ok' => 0], 400); } $f = $dir . '/vote-' . $p . '.json'; out(['ok' => 1, 'had' => count(readj($f)), 'del' => @unlink($f)]);
}
if ($a === 'feed') { // ページを開いた人へ：確かめ済みの声・投票の結果（人数が集まった物だけ）・自分が押した所
  if ($ck === '') { newck(); }
  if (($_GET['r'] ?? '') !== '1') @file_put_contents($dir . '/seen-' . gmdate('Ymd', time() + 9 * 3600), '.', FILE_APPEND);
  $page = is_string($_GET['page'] ?? null) ? $_GET['page'] : ''; $polls = readj($dir . '/polls.json'); $items = readj($dir . '/feed.json'); $pp = $peer !== '' ? readj($peer . '/polls.json') : []; $two = [];
  $v = []; $mine = []; foreach (array_slice(explode(',', is_string($_GET['p'] ?? null) ? $_GET['p'] : ''), 0, 60) as $id) { if (!isset($polls[$id])) { continue; } $t = tally($dir, $id, $polls[$id], isset($pp[$id]) ? $peer : ''); if ($t !== null) { $v[$id] = $t; if (isset($pp[$id])) { $two[$id] = 1; } } if ($ck !== '') { $m = readj($dir . '/vote-' . $id . '.json')[voter($ck, $ipHash, $id)] ?? null; if ($m !== null) { $mine[$id] = $m; } } }
  out(['v' => (object)$v, 'two' => (object)$two, 'mine' => (object)$mine, 'items' => array_values(array_filter($items, fn($x) => !isset($x['h']) && ($x['page'] ?? '') === $page)), 'news' => array_slice($items, 0, 20)]);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }
// ほかのサイトからの送信は受けない
$org = (string)($_SERVER['HTTP_ORIGIN'] ?? ''); if ($org !== '' && parse_url($org, PHP_URL_HOST) !== ($_SERVER['HTTP_HOST'] ?? '')) { out(['ok' => 0], 403); }
if ($a === 'vote') {
  $id = s('poll', 40); $c = s('c', 20); $polls = readj($dir . '/polls.json'); $def = $polls[$id] ?? null;
  if (!$def || !isset($def['c'][$c])) { out(['ok' => 0, 'why' => 'poll'], 400); }
  // 前から開いたままの画面の票も受ける：締め切りの後60分・始まりの前2分（時計のずれ）
  $now = time(); if ((isset($def['from']) && $now < strtotime($def['from']) - 120) || (isset($def['to']) && $now >= strtotime($def['to']) + 3600)) { out(['ok' => 0, 'why' => 'time'], 409); }
  if (s('dry', 1) === '1') { out(['ok' => 1, 'dry' => 1]); } // 点検：時刻だけ確かめ、票は入れない
  if (tooMany($dir, 'v' . $ipHash, 60)) { out(['ok' => 0, 'why' => 'wait'], 429); }
  // 印の無い人は回線の印で1票（印は feed で先に付く）
  $w = voter($ck, $ipHash, $id); // 同じ人がもう一度押したら、数は増やさず押した所だけ変わる
  editj($dir . '/vote-' . $id . '.json', function (array &$v) use ($w, $c) { $v[$w] = $c; return true; });
  out(['ok' => 1, 'mine' => $c, 'n' => tally($dir, $id, $def, $peer !== '' && isset(readj($peer . '/polls.json')[$id]) ? $peer : '')]);
}
// X・LINE の下書きのボタンが押された数（日と種類ごとの数だけ・だれが押したかは残さない）
if ($a === 'share') { $k = s('k', 12); if (!preg_match('/^(vote|map)-(x|line|fb|copy|app|img|save|qr)$/', $k)) { out(['ok' => 0], 400); } if (tooMany($dir, 's' . $ipHash, 20)) { out(['ok' => 0], 429); } $day = gmdate('Ymd', time() + 9 * 3600); editj($dir . '/share.json', function (array &$v) use ($k, $day) { $v[$day][$k] = ($v[$day][$k] ?? 0) + 1; return true; }); out(['ok' => 1]); }
// 通報（読んだ人の「おかしい」）：id だけ預かる
if ($a === 'report' || $a === 'like') {
  $id = s('id', 40); if (!preg_match('/^[a-z0-9]{6,40}$/', $id)) { http_response_code(400); exit; }
  if (tooMany($dir, 'r' . $ipHash, 30)) { out(['ok' => 0], 429); }
  file_put_contents($dir . '/pending.jsonl', json_encode(['type' => $a, 'id' => $id, 'at' => gmdate('c'), 'who' => $ipHash]) . "\n", FILE_APPEND | LOCK_EX);
  out(['ok' => 1]);
}
$ajax = s('ajax', 1) === '1'; $page = s('page', 200);
$back = preg_match('#^/[A-Za-z0-9._/-]*$#', $page) && substr($page, 0, 2) !== '//' ? $page : '/';
$go = function (string $q) use ($back, $ajax) { if ($ajax) { out(['ok' => $q === 'ok' ? 1 : 0, 'why' => $q]); } header('Location: ' . $back . '?cm=' . $q . '#comments', true, 303); exit; };
if (s('website', 100) !== '') { $go('ok'); } // 罠の欄に書いたら機械とみなして黙って捨てる
$nick = s('nick', 20); $body = s('body', 800); $parent = s('parent', 40);
if ($page !== $back || mb_strlen($body, 'UTF-8') < 2) { $go('ng'); }
if ($nick === '') { $nick = defined('CM_NICK') ? CM_NICK : '名無しのファン'; }
if (!preg_match('/^[a-z0-9]{0,40}$/', $parent)) { $parent = ''; }
// 続けての書き込みを止める：同じブラウザは10分に3回、同じ回線は10分に15回まで（会場では多くの人が同じ回線の番号になるため分けた）
if (tooMany($dir, $ck !== '' ? 'b' . voter($ck, '', 'cm') : 'b' . $ipHash, 3) || tooMany($dir, 'l' . $ipHash, 15)) { $go('wait'); }
$item = ['id' => bin2hex(random_bytes(6)), 'at' => gmdate('c'), 'page' => $page, 'parent' => $parent, 'nick' => $nick, 'body' => $body];
$area = s('area', 8); if ($area !== '' && preg_match('/^(北海道|東京都|大阪府|京都府|[\x{4e00}-\x{9fff}]{2,3}県)$/u', $area)) { $item['area'] = $area; }
$pid = s('poll', 40); $pc = s('c', 20); $def = readj($dir . '/polls.json')[$pid] ?? null; if ($def && isset($def['c'][$pc])) { $item['vote'] = $def['c'][$pc]; }
file_put_contents($dir . '/pending.jsonl', json_encode($item, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) . "\n", FILE_APPEND | LOCK_EX);
$go('ok');
