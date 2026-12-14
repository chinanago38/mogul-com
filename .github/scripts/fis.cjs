'use strict';
// FIS（fis-ski.com）の公式ページからモーグル・デュアルモーグルの日程・結果・W杯の順位を読む（2026-11-28 モーグル.com の毎日更新）
//   取れた事実だけを返す。読めなかったものは入れない（推測で埋めない）。エアリアルは扱わない。
const UA = 'mogul-com-update-bot/1.0 (+https://xn--qck5e2a7d.com/)';
const BASE = 'https://www.fis-ski.com/DB';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'en' } });
      if (r.ok) { await sleep(800); return await r.text(); }
      if (r.status < 500) throw new Error('HTTP ' + r.status + ' ' + url);
    } catch (e) { if (i === 2) throw e; }
    await sleep(3000 * (i + 1));
  }
}
const text = html => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, '\n')
  .split('\n').map(s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim())
  .filter(s => s && !/(?:href|target|class)=|^[a-z-]*">$|^-->$|^<input/.test(s));
const seasonOf = (d = new Date()) => (d.getUTCMonth() >= 6 ? d.getUTCFullYear() + 1 : d.getUTCFullYear());

// カレンダー：W杯（WC）と世界選手権（WSC）のうち、モーグルかデュアルがある大会の ID
async function events(season) {
  const out = new Map();
  for (const cat of ['WC', 'WSC']) for (const d of ['MO', 'DM']) {
    const html = await get(BASE + '/freestyle-freeski/moguls-aerials/calendar-results.html?eventselection=&place=&sectorcode=FS&seasoncode=' + season +
      '&categorycode=' + cat + '&disciplinecode=' + d + '&gendercode=&racedate=&racecodex=&nationcode=&seasonmonth=X-' + season + '&saveselection=-1&seasonselection=');
    for (const m of html.matchAll(/event-details\.html\?sectorcode=FS&(?:amp;)?eventid=(\d+)/g)) out.set(m[1], { id: m[1], cat });
  }
  return [...out.values()];
}

// 大会の中の競技（モーグル・デュアルだけ・予選と練習は除く）：日付・時刻・種目・男女・結果の有無・中止
async function races(eventId, season) {
  const html = await get(BASE + '/general/event-details.html?sectorcode=FS&eventid=' + eventId + '&seasoncode=' + season);
  const place = (html.match(/<title>FIS \| ([^(<]+?) \(([A-Z]{3})\) - Event Details/) || []).slice(0);
  const rows = html.split(/(?=<div class="table-row reset-padding)/);
  const seen = new Set(), list = [];
  for (const b of rows) {
    const id = (b.match(/raceid=(\d+)/) || [])[1];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const chunk = b.slice(0, 9000);
    const t = text(chunk);
    const kind = t.find(s => /Moguls/i.test(s)) || '';
    if (!kind || /Aerials|Qualification|Training/i.test(kind)) continue;
    const g = t.find(s => /^(M|W|A)$/.test(s)) || '';
    list.push({
      raceid: id, event: eventId,
      date: (chunk.match(/data-date="(\d{4}-\d\d-\d\d)"/) || [])[1] || '',
      time: (chunk.match(/data-time="(\d\d:\d\d)"/) || [])[1] || '',
      tz: (chunk.match(/data-timezone="([^"]+)"/) || [])[1] || '',
      kind: /Dual/i.test(kind) ? 'DM' : 'MO', gender: g,
      results: /title="Data available"/.test(chunk),
      cancelled: /title="Cancelled"/.test(chunk),
      place: place[1] ? place[1].trim() : '', nation: place[2] || '',
    });
  }
  return list;
}

// 1競技の結果：上位3人と日本の選手（順位・名前・国・点）
async function result(raceid) {
  const html = await get(BASE + '/general/results.html?sectorcode=FS&raceid=' + raceid);
  const rows = html.split(/<a class="table-row[^"]*"/).slice(1).map(r => text(r.split('</a>')[0]));
  const people = [];
  for (const c of rows) {
    const rank = Number(c[0]);
    if (!Number.isInteger(rank) || rank < 1) continue;
    const ni = c.findIndex(s => /^[A-Z]{3}$/.test(s));
    if (ni < 2 || !/^\d{4}$/.test(c[ni - 1] || '')) continue;
    const score = c.slice(ni + 1).find(s => /^\d+\.\d\d$/.test(s) && Number(s) < 100) || '';
    people.push({ rank, name: c[ni - 2], nation: c[ni], score });
  }
  if (!people.length) return null;
  return { top: people.filter(p => p.rank <= 3).slice(0, 4), jpn: people.filter(p => p.nation === 'JPN'), n: people.length };
}

// W杯の順位（男子 M・女子 W）：モーグル（MO）・デュアル（DM）・モーグル総合（MODM）の上位10と日本の選手
async function standings(season, gender) {
  const html = await get(BASE + '/freestyle-freeski/moguls-aerials/cup-standings.html?sectorcode=FS&seasoncode=' + season + '&cupcode=WC&disciplinecode=MO&gendercode=' + gender + '&nationcode=');
  const rows = html.split(/<a class="table-row[^"]*"/).slice(1).map(r => text(r.split('</a>')[0]));
  const out = { MO: [], DM: [], MODM: [] };
  for (const c of rows) {
    if (c.length < 4 || !/^[A-Z]{3}$/.test(c[1])) continue;
    for (const code of Object.keys(out)) {
      const i = c.indexOf(code);
      if (i < 0) continue;
      const nums = c.slice(i + 1, i + 6).filter(s => /^\d+$/.test(s)).map(Number);
      if (nums.length >= 2) out[code].push({ rank: nums[0], name: c[0], nation: c[1], points: nums[1] });
    }
  }
  const pick = l => ({ top: l.filter(p => p.rank <= 10).sort((a, b) => a.rank - b.rank), jpn: l.filter(p => p.nation === 'JPN').sort((a, b) => a.rank - b.rank) });
  return { MO: pick(out.MO), DM: pick(out.DM), MODM: pick(out.MODM) };
}

module.exports = { events, races, result, standings, seasonOf };
