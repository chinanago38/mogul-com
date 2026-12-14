'use strict';
// 毎日変わる欄（data-live）の中身を data/live.json から作る。build.js（手元）と daily.cjs（Actions）の両方が使う。
//   書くのは取れた事実だけ。終わった競技は「予定」から外し、結果の欄へ移す（「開催されました」とは書かない）。日付は必ず年つき。
const PLACE = {
  Ruka: 'ルカ', 'Val St. Come': 'ヴァル・サン・コーム', 'Val Saint-Come': 'ヴァル・サン・コーム', 'Waterville Valley': 'ウォータービル・バレー',
  'Deer Valley': 'ディアバレー', Almaty: 'アルマトイ', Shahdag: 'シャフダグ', Montafon: 'モンタフォン', 'Nanto-Toyama': '南砺（富山）',
  Livigno: 'リヴィーニョ', Idre: 'イドレ', Tignes: 'ティーニュ', 'Alpe d\'Huez': 'ラルプ・デュエズ', Krasnoyarsk: 'クラスノヤルスク',
  'Lake Placid': 'レークプラシッド', 'Calgary': 'カルガリー', 'Bakuriani': 'バクリアニ', 'Thaiwoo': '太舞（タイウー）', 'Secret Garden': '密苑雲頂',
};
const NATION = {
  AUS: 'オーストラリア', CAN: 'カナダ', USA: '米国', FRA: 'フランス', JPN: '日本', SWE: 'スウェーデン', KAZ: 'カザフスタン', SUI: 'スイス',
  FIN: 'フィンランド', ITA: 'イタリア', GER: 'ドイツ', AUT: 'オーストリア', NOR: 'ノルウェー', CHN: '中国', KOR: '韓国', GBR: '英国',
  RUS: 'ロシア', UKR: 'ウクライナ', EST: 'エストニア', CZE: 'チェコ', AZE: 'アゼルバイジャン', NZL: 'ニュージーランド', LAT: 'ラトビア',
};
// 日本の選手（FIS の表記 → SAJ の漢字）。載っていない人は FIS の表記のまま出す
const JPN_NAME = {
  'HORISHIMA Ikuma': '堀島行真', 'SHIMAKAWA Takuya': '島川拓也', 'HIRAYAMA Shota': '平山将大', 'YANAGIMOTO Rino': '柳本理乃',
  'KAWAOKA Shima': '川岡士真', 'FUJIKI Hina': '藤木日菜', 'KAJIWARA Hisako': '梶原久紗子', 'TAGUCHI Yuma': '田口友麻', 'NAKAO Haruka': '中尾春香',
  'FUJIMURA Ikkei': '藤村一慶', 'NAKAHARA Osuke': '中原旺助', 'NISHIZAWA Taketo': '西沢岳人', 'ITO Marin': '伊藤真凛', 'ASANO Shiori': '浅野志織',
  'TANI Mio': '谷美音', 'FUJIKI Goshin': '藤木豪心', 'TOMITAKA Hinako': '冨髙日向子',
};
const PLAYERS = { 'horishima-ikuma': 'HORISHIMA Ikuma' };
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const place = p => PLACE[p] || p;
const nation = n => NATION[n] || n;
const person = n => JPN_NAME[n] || n;
const jdate = iso => { const [y, m, d] = iso.split('-').map(Number); return y + '年' + m + '月' + d + '日（' + WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] + '）'; };
const todayJST = (now = new Date()) => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const kind = r => (r.gender === 'M' ? '男子' : r.gender === 'W' ? '女子' : '') + (r.kind === 'DM' ? 'デュアルモーグル' : 'モーグル') + (r.cat === 'WSC' ? '（世界選手権）' : '');
// 現地の時刻 → 日本時間（FIS に時刻があるときだけ）
function jstTime(r) {
  if (!r.time || !r.tz) return '';
  try {
    const guess = Date.parse(r.date + 'T' + r.time + ':00Z');
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: r.tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const p = Object.fromEntries(f.formatToParts(new Date(guess)).map(x => [x.type, x.value]));
    const off = Date.parse(p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':00Z') - guess;
    const j = new Date(guess - off + 9 * 3600e3).toISOString();
    return (j.slice(0, 10) === r.date ? '' : jdate(j.slice(0, 10)) + ' ') + j.slice(11, 16) + '（日本時間・FIS の予定）';
  } catch { return ''; }
}
const table = (head, rows) => '<table class="t"><thead><tr>' + head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
  rows.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
const fisLink = r => '<a href="https://www.fis-ski.com/DB/general/results.html?sectorcode=FS&amp;raceid=' + esc(r.raceid) + '" rel="nofollow noopener" target="_blank">FIS の結果</a>';
const who = p => esc(person(p.name)) + '（' + esc(nation(p.nation)) + '）';
const sc = (r, p) => r.kind === 'MO' && p.score ? ' ' + esc(p.score) + '点' : '';
const done = r => r.result && r.result.top && r.result.top.length;
const asOf = live => '<p class="live-asof">FIS の公式の発表をもとに、' + jdate(live.updated) + 'に更新しました。</p>';

function blocks(live, today = todayJST()) {
  const all = (live.races || []).filter(r => !r.cancelled).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const finished = all.filter(done);
  const upcoming = all.filter(r => !done(r) && r.date >= today);
  const out = {};
  const week = upcoming.filter(r => r.date <= addDays(today, 6));
  const shown = week.length ? week : upcoming.slice(0, 4);
  out['home-week'] = { title: week.length ? '今日・今週の大会' : '次の大会', html: shown.length ? table(['日付（現地）', '会場・種目'],
    shown.map(r => [jdate(r.date) + (jstTime(r) ? '<br><small>' + jstTime(r) + '</small>' : ''), esc(place(r.place)) + '（' + esc(nation(r.nation)) + '）<br>' + esc(kind(r))])) + asOf(live) : '' };
  const latest = finished.slice(-4).reverse();
  out['home-latest'] = { title: '最新の結果', html: latest.length ? table(['競技', '1位', '日本勢の最上位'],
    latest.map(r => [jdate(r.date) + '<br>' + esc(place(r.place)) + ' ' + esc(kind(r)), who(r.result.top[0]) + sc(r, r.result.top[0]),
      r.result.jpn.length ? who(r.result.jpn[0]) + ' ' + r.result.jpn[0].rank + '位' : '—'])) + asOf(live) : '' };
  const notes = (live.notes || []).slice(-6).reverse();
  out['home-news'] = { title: 'お知らせ', html: notes.length ? '<ul>' + notes.map(n => '<li>' + jdate(n.date) + '　' + esc(n.text) + '</li>').join('') + '</ul>' : '' };
  out['results-all'] = { title: '今季の全競技の結果（毎日更新）', html: finished.length ? table(['競技', '表彰台', '日本勢'],
    finished.slice().reverse().map(r => [jdate(r.date) + '<br>' + esc(place(r.place)) + '<br>' + esc(kind(r)) + '<br>' + fisLink(r),
      r.result.top.slice(0, 3).map(p => p.rank + '位 ' + who(p) + sc(r, p)).join('<br>'),
      r.result.jpn.slice(0, 8).map(p => p.rank + '位 ' + who(p)).join('<br>') || '—'])) + asOf(live) : '' };
  for (const [g, label] of [['M', '男子'], ['W', '女子']]) {
    // 今季の W杯の結果が1つも無いうちは順位を出さない（FIS の順位の頁に試しの行が出ることがある・2026-11-28）
    const s = finished.some(r => r.cat === 'WC') ? live.standings && live.standings[g] : null;
    const rows = s && s.MODM ? [...s.MODM.top, ...s.MODM.jpn.filter(p => p.rank > 10)] : [];
    out['standings-' + g] = { title: label + 'W杯 モーグル総合の順位（毎日更新）', html: rows.length ? table(['順位', '選手', '国・地域', 'ポイント'],
      rows.map(p => [p.rank + '位', esc(person(p.name)), esc(nation(p.nation)), String(p.points)])) + asOf(live) : '' };
    const both = s && s.MO && s.DM ? [['モーグル', s.MO], ['デュアルモーグル', s.DM]].filter(([, x]) => x.top.length) : [];
    out['globe-' + g] = { title: label + 'の種目別の順位（毎日更新）', html: both.length ? both.map(([n, x]) => '<h3>' + n + '</h3>' + table(['順位', '選手', 'ポイント'],
      [...x.top.slice(0, 5), ...x.jpn.filter(p => p.rank > 5)].map(p => [p.rank + '位', who(p), String(p.points)]))).join('') + asOf(live) : '' };
  }
  for (const [id, places, label] of [['event-ruka', ['Ruka'], 'ルカ'], ['event-val-saint-come', ['Val St. Come', 'Val Saint-Come'], 'ヴァル・サン・コーム'],
    ['event-waterville', ['Waterville Valley'], 'ウォータービル・バレー'], ['event-deer-valley', ['Deer Valley'], 'ディアバレー'],
    ['event-shahdag', ['Shahdag'], 'シャフダグ'], ['event-toyama', ['Nanto-Toyama'], '南砺（富山）'], ['event-wsc', ['Montafon'], '世界選手権']]) {
    const rs = all.filter(r => places.includes(r.place) || (id === 'event-wsc' && r.cat === 'WSC'));
    out[id] = { title: label + 'の競技と結果（毎日更新）', html: rs.length ? table(['競技', '結果', '日本勢'],
      rs.map(r => [jdate(r.date) + (jstTime(r) && !done(r) ? '<br><small>' + jstTime(r) + '</small>' : '') + '<br>' + esc(kind(r)),
        done(r) ? r.result.top.slice(0, 3).map(p => p.rank + '位 ' + who(p) + sc(r, p)).join('<br>') : (r.date >= today ? '予定' : '—'),
        done(r) ? (r.result.jpn.slice(0, 6).map(p => p.rank + '位 ' + who(p)).join('<br>') || '—') : '—'])) + asOf(live) : '' };
  }
  for (const [slug, name] of Object.entries(PLAYERS)) {
    const rs = finished.filter(r => r.result.jpn.some(p => p.name === name)).slice(-6).reverse();
    const g = !finished.some(r => r.cat === 'WC') ? null : Object.values(live.standings || {}).map(s => s.MODM && s.MODM.jpn.find(p => p.name === name)).find(Boolean);
    out['player-' + slug] = { title: '最近の成績（毎日更新）', html: rs.length || g ? (rs.length ? table(['競技', '順位', '点'],
      rs.map(r => { const p = r.result.jpn.find(x => x.name === name); return [jdate(r.date) + '<br>' + esc(place(r.place)) + ' ' + esc(kind(r)), p.rank + '位', r.kind === 'MO' ? esc(p.score || '—') : '—']; })) : '') +
      (g ? '<p>今季の W杯 モーグル総合は' + g.rank + '位（' + g.points + 'ポイント）。</p>' : '') + asOf(live) : '' };
  }
  const best = new Map();
  for (const r of finished) for (const p of r.result.jpn) {
    const b = best.get(p.name) || { best: 999, n: 0, at: r };
    b.n++; if (p.rank < b.best) { b.best = p.rank; b.at = r; }
    best.set(p.name, b);
  }
  out['jpn-season'] = { title: '日本勢の今季の最高順位（毎日更新）', html: best.size ? table(['選手', '最高順位（競技）', '出場'],
    [...best].sort((a, b) => a[1].best - b[1].best).map(([n, b]) => [esc(person(n)), b.best + '位<br><small>' + jdate(b.at.date) + ' ' + esc(place(b.at.place)) + ' ' + esc(kind(b.at)) + '</small>', b.n + '競技'])) + asOf(live) : '' };
  return out;
}

// どの面にどの欄を置くか
const PAGES = {
  '/': ['home-week', 'home-latest', 'home-news'], '/worldcup/2026-27/': ['results-all', 'standings-M', 'standings-W'],
  '/worldcup/crystal-globe/': ['globe-M', 'globe-W'], '/worldcup/ruka/': ['event-ruka'], '/worldcup/val-saint-come/': ['event-val-saint-come'],
  '/worldcup/waterville-valley/': ['event-waterville'], '/worldcup/deer-valley/': ['event-deer-valley'], '/worldcup/shahdag/': ['event-shahdag'],
  '/worldcup/toyama/': ['event-toyama'], '/world-championships/2027/': ['event-wsc'], '/japan-team/': ['jpn-season'],
  ...Object.fromEntries(Object.keys(PLAYERS).map(s => ['/athletes/' + s + '/', ['player-' + s]])),
};
// 中身が無い欄は hidden のまま置いておき、事実が入った日に daily.cjs が表に出す
const section = (id, b) => '<section class="panel live" id="live-' + id + '" data-live="' + id + '"' + (b && b.html ? '' : ' hidden') + '><h2>' + esc(b && b.title || '') + '</h2>' + (b && b.html || '') + '</section>';
// HTML の中の data-live の欄を差し替える（中に section は入れない決まり）
function apply(html, bl) {
  return html.replace(/<section class="panel live" id="live-([a-z0-9-]+)" data-live="[a-z0-9-]+"(?: hidden)?>[\s\S]*?<\/section>/g,
    (m, id) => bl[id] && bl[id].html ? section(id, bl[id]) : m);
}
function sitemap(siteUrl, paths, lastmod) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    paths.map(p => '  <url><loc>' + esc(new URL(p, siteUrl).href) + '</loc>' + (lastmod[p] ? '<lastmod>' + lastmod[p] + '</lastmod>' : '') + '</url>').join('\n') + '\n</urlset>\n';
}
module.exports = { blocks, apply, section, sitemap, PAGES, todayJST, jdate, place, kind };
