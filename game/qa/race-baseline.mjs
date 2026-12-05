// 주행 시험장 기준 주행(7단계, 2026-12-05). 시험이 아니라 도구다: 균형 숫자를 바꾸기 전후에 돌려 무엇이 달라졌는지 본다.
//   node qa/race-baseline.mjs            지금 코드로 달려 표를 찍고, 저장된 기준(qa/race-baseline.json)과 다른 곳을 알려 준다
//   node qa/race-baseline.mjs --write    지금 결과를 새 기준으로 저장한다
// 자동 조향(조심히·막)으로 코스 4 × 소재 2(표준 강판만 / 구간에 맞는 소재) × 두께 3 × 씨앗 5를 달린다.
// 씨앗은 시험 차량의 자리와 경쟁 차의 실수 순서만 바꾼다(raceProbe.seed). 같은 코드·같은 씨앗이면 결과가 같다.
// game/public을 임시 주소로 직접 띄워 쓴다. 세이브를 읽거나 쓰지 않고, 기록은 메모리에만 둔다. qa-report.json을 건드리지 않는다.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), pub = path.join(root, 'public');
const file = path.join(root, 'qa/race-baseline.json'), write = process.argv.includes('--write');
const SEEDS = [0, 1, 2, 3, 4], GAUGES = ['thin', 'std', 'thick'], MODES = ['careful', 'reckless'], MATS = ['none', 'best'];
const TYPES = {'.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml'};
const HARNESS = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="stylesheet" href="./prototype.css"></head><body><dialog id="race-dialog"></dialog>
<script type="module">
const data = await (await fetch('./data.json')).json();
const {createRace, raceProbe} = await import('./race.mjs');
const rules = await import('./race-rules.mjs');
const best = new Map();
const store = {best: (c, k) => best.get(c + ':' + k) || null, record(c, k, t, ghost, m = 0) { return {ok: true, improved: false, previous: null, medal: ''}; }};
const owned = Object.fromEntries(data.cards.map(c => [c.id, true]));
const race = createRace(data, {owned: () => owned, store, sfx() {}, onDismiss() {}});
Object.assign(window, {data, race, raceProbe, rules}); window.ready = true;
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/__baseline.html') { res.writeHead(200, {'content-type': 'text/html'}); return res.end(HARNESS); }
  const target = path.join(pub, url);
  if (!target.startsWith(pub + path.sep)) { res.writeHead(403); return res.end(); }
  try { const body = await fs.readFile(target); res.writeHead(200, {'content-type': TYPES[path.extname(target)] || 'application/octet-stream'}); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
let rows;
try {
  const page = await (await browser.newContext({serviceWorkers: 'block', viewport: {width: 390, height: 844}, reducedMotion: 'reduce'})).newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/__baseline.html`);
  await page.waitForFunction(() => window.ready);
  rows = await page.evaluate(({SEEDS, GAUGES, MODES, MATS}) => {
    const d = document.querySelector('#race-dialog'), q = s => d.querySelector(s), vis = t => [...d.querySelectorAll('button')].find(b => b.textContent.includes(t) && b.offsetParent);
    const roles = rules.materialRoles(data), car = data.cars[0];
    race.open(car.key);
    // 구간에 맞는 소재: 칸마다 이 코스 네 구간의 등급 합이 가장 큰 카드(같으면 자료 순서로 앞선 카드)
    const bestPicks = course => { const picks = {body: '', frame: '', chassis: ''}, sum = p => { const v = rules.judge(data, roles, p); return course.secs.reduce((a, k) => a + v[k].tier, 0); };
      for (const slot of rules.SLOTS) { let top = sum(picks); for (const c of data.cards) { const s = sum({...picks, [slot.key]: c.id}); if (s > top) { top = s; picks[slot.key] = c.id; } } } return picks; };
    const setPicks = picks => { for (const slot of rules.SLOTS) { q(`[data-r="pick-${slot.key}"]`).click(); if (picks[slot.key]) q(`.race-tile[data-card="${picks[slot.key]}"]`).click(); else vis('표준 강판으로').click(); } };
    const out = [];
    for (const course of rules.COURSES) for (const mat of MATS) {
      q(`.race-course[data-course="${course.key}"]`).click();
      const picks = mat === 'best' ? bestPicks(course) : {body: '', frame: '', chassis: ''}; setPicks(picks);
      for (const gauge of GAUGES) for (const mode of MODES) {
        const runs = [];
        for (const seed of SEEDS) {
          raceProbe.seed(seed); q(`[data-gauge="${gauge}"]`).click(); q('[data-r="start"]').click();
          let s; for (let i = 0; i < 240; i++) { s = raceProbe.advance(1, {auto: true, mode}); if (s.phase === 'done') break; }
          runs.push({t: +s.time.toFixed(1), rank: s.rank, dmg: Math.round(s.damage * 10) / 10, hits: s.hits, done: s.phase === 'done', mis: (s.missions || []).filter(Boolean).length});
          vis('코스·소재 바꾸기').click();
        }
        out.push({course: course.key, mat, picks: mat === 'best' ? picks : null, gauge, mode, runs});
      }
    }
    raceProbe.seed(0);
    return out;
  }, {SEEDS, GAUGES, MODES, MATS});
} finally { await browser.close(); server.close(); }

const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const sum = r => ({t: med(r.runs.map(x => x.t)), rank: med(r.runs.map(x => x.rank)), lo: Math.min(...r.runs.map(x => x.rank)), hi: Math.max(...r.runs.map(x => x.rank)), dmg: med(r.runs.map(x => x.dmg)), hits: med(r.runs.map(x => x.hits)), mis: med(r.runs.map(x => x.mis))});
const id = r => [r.course, r.mat, r.gauge, r.mode].join('/');
const now = {car: 'data.cars[0]', seeds: SEEDS, rows: rows.map(r => ({id: id(r), picks: r.picks, ...sum(r), runs: r.runs.map(x => [x.t, x.rank, x.dmg, x.hits, x.mis])}))};
if (rows.some(r => r.runs.some(x => !x.done))) { console.error('끝까지 달리지 못한 판이 있어요.'); process.exitCode = 1; }
console.log('코스/소재/두께/조향'.padEnd(34) + '시간(중앙)  순위(중앙, 범위)  손상  부딪힘  과제');
for (const r of now.rows) console.log(r.id.padEnd(34) + String(r.t).padStart(6) + '      ' + (r.rank + '위 (' + r.lo + '~' + r.hi + ')').padEnd(16) + String(r.dmg).padStart(5) + String(r.hits).padStart(7) + String(r.mis).padStart(6));
let old = null; try { old = JSON.parse(await fs.readFile(file, 'utf8')); } catch {}
if (old) {
  const prev = new Map(old.rows.map(r => [r.id, r])), diff = now.rows.filter(r => { const p = prev.get(r.id); return !p || JSON.stringify(p.runs) !== JSON.stringify(r.runs); });
  console.log(diff.length ? `\n저장된 기준과 다른 줄 ${diff.length}/${now.rows.length}개:` : '\n저장된 기준과 같아요.');
  for (const r of diff) { const p = prev.get(r.id); console.log('  ' + r.id.padEnd(32) + (p ? `시간 ${p.t} → ${r.t} · 순위 ${p.rank}위(${p.lo}~${p.hi}) → ${r.rank}위(${r.lo}~${r.hi}) · 손상 ${p.dmg} → ${r.dmg}` : '새 줄')); }
} else console.log('\n저장된 기준이 없어요.');
if (write) { await fs.writeFile(file, JSON.stringify(now, null, 1) + '\n'); console.log('기준을 저장했어요: qa/race-baseline.json'); }
