'use strict';
// モーグル.com の毎朝の更新（GitHub Actions・Claude は使わない）
//   1. FIS の公式ページから今季の W杯・世界選手権のモーグル・デュアルの日程と結果、W杯の順位（種目別・総合）を読む
//   2. data/live.json（取れた事実）を更新する。事実が変わらなければ書かない
//   3. 面の data-live の欄を差し替え、中身が変わった面だけ sitemap の lastmod を今日にする
//   4. 変わった URL を data/changed.txt に書く（workflow が IndexNow に送る・commit しない）
//   FIS が1件も読めなければ失敗で終わる（tower-board に赤で出る）
const fs = require('node:fs'), path = require('node:path');
const fis = require('./fis.cjs'), R = require('./render.cjs');
const ROOT = process.env.SITE_ROOT ? path.resolve(process.env.SITE_ROOT) : path.resolve(__dirname, '..', '..');
const SITE = 'https://xn--qck5e2a7d.com/';
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return d; } };
const write = (f, v) => { fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.writeFileSync(path.join(ROOT, f), v); };
const fileOf = p => p === '/' ? 'index.html' : p.slice(1) + 'index.html';

(async () => {
  const today = R.todayJST();
  const old = read('data/live.json', { races: [], notes: [] });
  const season = fis.seasonOf();
  const byId = new Map((old.season === season ? old.races : []).map(r => [r.raceid, r]));
  const evs = await fis.events(season);
  if (!evs.length) throw new Error('FIS のカレンダーから大会が1件も読めなかった');
  const races = [], notes = [...(old.notes || [])];
  for (const ev of evs) {
    const kept = [...byId.values()].filter(r => r.event === ev.id);
    // 終わって3日を過ぎ、結果が全部そろった大会は読み直さない
    const settled = kept.length && kept.every(r => r.cancelled || (r.result && r.date < R.todayJST(new Date(Date.now() - 3 * 864e5))));
    const list = settled ? kept : await fis.races(ev.id, season).catch(e => { console.error('大会', ev.id, e.message); return kept; });
    for (const r of list) {
      const prev = byId.get(r.raceid);
      r.cat = ev.cat;
      r.result = prev && prev.result || null;
      if (r.results && (!r.result || r.date >= R.todayJST(new Date(Date.now() - 3 * 864e5)))) {
        const res = await fis.result(r.raceid).catch(e => { console.error('結果', r.raceid, e.message); return null; });
        if (res) {
          if (!r.result) notes.push({ date: today, text: R.jdate(r.date) + 'の' + R.place(r.place) + '（' + R.kind(r) + '）の結果を載せました。' });
          r.result = { top: res.top, jpn: res.jpn, n: res.n };
        }
      }
      if (r.cancelled && prev && !prev.cancelled) notes.push({ date: today, text: R.jdate(r.date) + 'の' + R.place(r.place) + '（' + R.kind(r) + '）は中止と発表されました。' });
      races.push(r);
    }
  }
  const standings = {};
  for (const g of ['M', 'W']) standings[g] = await fis.standings(season, g).catch(() => old.standings && old.standings[g]) || null;
  const facts = { season, races, standings, notes: notes.slice(-30) };
  const same = JSON.stringify(facts) === JSON.stringify({ season: old.season, races: old.races, standings: old.standings, notes: old.notes });
  const live = { ...facts, updated: same && old.updated ? old.updated : today };
  if (!same) write('data/live.json', JSON.stringify(live, null, 1) + '\n');

  // 面の欄を差し替える
  const bl = R.blocks(live, today);
  const lastmod = read('data/lastmod.json', {});
  const changed = [];
  for (const p of Object.keys(R.PAGES)) {
    const f = path.join(ROOT, fileOf(p));
    if (!fs.existsSync(f)) continue;
    const html = fs.readFileSync(f, 'utf8'), next = R.apply(html, bl);
    if (next !== html) { fs.writeFileSync(f, next); lastmod[p] = today; changed.push(p); }
  }
  if (changed.length) {
    write('data/lastmod.json', JSON.stringify(lastmod, null, 1) + '\n');
    const paths = [...fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).pathname);
    write('sitemap.xml', R.sitemap(SITE, paths, lastmod));
  }
  write('data/changed.txt', changed.map(p => new URL(p, SITE).href).join('\n') + (changed.length ? '\n' : ''));
  console.log('大会 ' + evs.length + '・競技 ' + races.length + '・結果あり ' + races.filter(r => r.result).length + '・事実 ' + (same ? '変わらず' : '更新') + '・変わった面 ' + changed.length);
})().catch(e => { console.error('失敗:', e.message); process.exit(1); });
