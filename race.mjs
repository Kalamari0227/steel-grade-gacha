// 주행 시험장(확장 A 관문 4). 차 상세의 [시험 주행]에서 여는 전체 화면 위층: 준비(코스·보강 소재) → 주행 → 성적서.
// 기존 코스·소재·과제와 v2 기록 단위를 유지한다. 화면과 주행 엔진은 시험 주행을 열 때만 받는다.
import {SLOTS, SECTION, COURSES, TIER, materialRoles, judge, carTrait} from './race-rules.mjs';
import {GOLD, MEDAL_TEXT, medalOf} from './race-store.mjs';
import {button, el, micro} from './ui.mjs';

// 브라우저는 가져오기에 실패한 모듈의 URL도 기억한다. 차 상세에서 다시
// 시도하면 렌더러의 하위 모듈까지 같은 새 주소로 요청한다.
const retry = new URL(import.meta.url).search;
async function loadDrive() {
  const response = await fetch(new URL('./drive.wasm' + retry, import.meta.url), {signal: AbortSignal.timeout(10000)});
  if (!response.ok) throw Error('주행 엔진을 불러오지 못했습니다.');
  const {instance} = await WebAssembly.instantiate(await response.arrayBuffer());
  return instance.exports;
}
const [engine, {createCircuit}, {createMotor}] = await Promise.all([
  loadDrive(), import('./race-circuit.mjs' + retry), import('./race-motor.mjs' + retry)
]);

// 시험용 손잡이(화면에는 드러나지 않는다): 지금 주행의 요약과, 정해진 시간만큼 고정 간격으로 앞으로 돌리기.
// auto가 참이면 자동 조향으로 달리고 그 판의 기록은 저장하지 않는다. mode: 'careful'(규칙을 지킴, 기본) | 'reckless'(보지 않음).
export const raceProbe = {state: () => null, advance: () => null, course: () => null, put: () => null, seed: () => 0};

// owned(): 지금 도감에 있는 카드 ID → true. store: race-store. sfx(이름들): 켜져 있으면 본편 효과음을 낸다. onDismiss(차 키): 닫힌 뒤.
export function createRace(data, {owned, store, sfx: playSfx, soundEnabled = () => false, onDismiss}) {
  const dialog = document.querySelector('#race-dialog');
  const motor = createMotor(soundEnabled);
  let botMode = 'careful';
  const roles = materialRoles(data);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cache = new Map();
  const $ = id => { let n = cache.get(id); if (!n) { n = dialog.querySelector('[data-r="' + id + '"]'); if (n) cache.set(id, n); } return n; };
  const tagged = (node, id) => { node.dataset.r = id; return node; };
  const label = c => c ? c.familyName + ' ' + c.grade : '표준 강판';
  const thumb = id => data.assets['thumbnail:' + id + ':front']?.image || '';
  const carImg = key => data.assets['car:' + key]?.image || '';
  const PICKS = {body: '', frame: '', chassis: ''};
  let COURSE = COURSES[0], SECS = COURSE.secs.map(k => SECTION[k]);
  let carKey = '', reduced = false, built = false, picking = '';
  const lastSfx = {};
  // 본편 효과음(쿵·종·차량)만 쓴다. 작은 소리는 내지 않고, 같은 소리는 0.25초에 한 번만.
  function sfx(name, gain = 0.6) {
    if (name === 'thud' ? gain < 0.4 : name === 'chime' ? gain < 0.3 : false) return;
    const now = performance.now(); if (now - (lastSfx[name] || 0) < 250) return; lastSfx[name] = now;
    if (name === 'chime') playSfx('chime', 'silver'); else playSfx(name);
  }

  // PZ는 예전 고스트와 동일한 시작 위치다. 운전석은 차의 현재 위치에 붙는다.
  let W = 320, H = 200;
  const SEG = 200, DRAW = 220, ROAD = 1200, PZ = 1000 / Math.tan(50 * Math.PI / 180);
  const PER = 60, MAX = SEG * PER;          // 최고 속도에서 1초에 60구간
  const LEAD = 2, SEC_T = 16, SEC_N = SEC_T * PER;
  const STEER = 2.4, CENT = 0.45, LANES = [-0.62, 0, 0.62];
  const RIVAL_GAP = [48, 121, 193, 266, 339], RIVAL_V = 0.89;   // 경쟁 차 다섯 대가 앞서 있는 거리(구간)와 속도. 도착 약 74.3·72.9·71.6·70.2·68.9초(메달 기준 금 70·은 76에 맞춰 0.93에서 늦춤)
  // 5단계: 경쟁 차의 성격(앞선 순서: 0이 바로 앞, 4가 선두). straight 곧은 길 속도(최고 속도 대비), corner 굽은 길에서 줄이는 정도, err 실수할 확률, fight 추월당한 뒤 다시 붙는 세기.
  // 6단계: 출발 전에 강판 두께를 고른다. top 최고 속도, acc 가속, hill 오르막에서 더 깎이는 정도, dmg 손상이 쌓이는 배수.
  // 얇게: 가볍고 빠르지만, 그 구간을 맡은 소재가 보통이면 손상 ×1.6, 통함이면 ×1.3, 최적이면 그대로(강한 강판은 얇게 써도 버틴다).
  const GAUGES = [
    {key: 'thin', name: '얇게', top: 1.02, acc: 1.2, hill: 0, dmg: [1.6, 1.3, 1], line: '가벼워서 빨라요. 소재가 안 맞는 구간에서는 손상이 더 쌓여요.'},
    {key: 'std', name: '표준', top: 1, acc: 1, hill: 0, dmg: [1, 1, 1], line: '지금까지와 같아요.'},
    {key: 'thick', name: '두껍게', top: 0.98, acc: 0.85, hill: 0.1, dmg: [0.6, 0.6, 0.6], line: '무거워서 느리고 오르막에서 처져요. 손상이 덜 쌓여요.'}
  ];
  let GAUGE = GAUGES[1];
  let SEED = 0;      // 시험 차량·경쟁 차 실수의 씨앗 덧값. 본편은 늘 0이다. 기준 주행(qa/race-baseline.mjs)만 raceProbe.seed로 바꾼다.
  const PERSONA = [
    {name: '초보', who: '파랑 세단', col: '#2f7fd1', line: '턱을 자주 밟고 굽은 길에서 밀려요', straight: 0.9, corner: 0.1, err: 0.55, fight: 0},
    {name: '코너', who: '초록 해치백', col: '#2e9e5b', line: '굽은 길에서 거의 줄이지 않아요', straight: 0.893, corner: 0.02, err: 0.15, fight: 0.4},
    {name: '안정', who: '주황 크로스오버', col: '#e8792b', line: '실수가 없어요', straight: 0.905, corner: 0.06, err: 0, fight: 0.5},
    {name: '직선', who: '보라 로드스터', col: '#8a4fc7', line: '곧은 길이 빠르고 굽은 길에 약해요', straight: 0.935, corner: 0.17, err: 0.2, fight: 0.4},
    {name: '공격', who: '노랑 세단', col: '#f5b700', line: '추월당하면 바로 다시 붙어요', straight: 0.915, corner: 0.09, err: 0.2, fight: 1}
  ];
  // 코스마다 과제 셋. 보상은 달성 표시뿐이다(경제와 무관). 달성은 기록 칸에 차·코스마다 쌓인다.
  const MISSIONS = {
    base: [['3위 안으로 도착', s => s.rank <= 3], ['손상 3 이하로 도착', s => s.damage <= 3], ['시험 벽을 뚫고 지나가기', s => s.wall === 'pass' || s.wallBoost]],
    winter: [['3위 안으로 도착', s => s.rank <= 3], ['마른 줄 위를 8초 넘게 달리기', s => s.dryT >= 8], ['오르막을 부스트로 3초 넘게 오르기', s => s.climbBoostT >= 3]],
    safety: [['3위 안으로 도착', s => s.rank <= 3], ['대차에 한 번도 받히지 않기', s => s.sideHits === 0], ['턱 10개를 끊긴 곳으로 지나기', s => s.ridgeClean >= 10]],
    oval: [['3위 안으로 도착', s => s.rank <= 3], ['고속 주회로에서 앞차 뒤에 4초 넘게 붙기', s => s.speedDraftT >= 4], ['안쪽 라인을 8초 넘게 타기', s => s.apexT >= 8]]
  };
  const TCW = 0.22, BAR = 3, BOOST_T = 2.2, REC = 0.25;   // 시험 차량 반폭·그림 폭, 게이지 칸, 부스트 길이, 고스트 기록 간격
  const LAYOUT = {                          // [들어가기, 유지, 빠지기, 굽음, 높이]
    hail: [[40, 120, 40, 2, 0], [40, 100, 40, -2, 15], [40, 120, 40, 3, -15], [40, 100, 40, -2, 0]],
    salt: [[30, 90, 30, 4, 0], [30, 90, 30, -4, 10], [30, 80, 30, 4, -10], [30, 90, 30, -4, 0], [20, 60, 20, 3, 0]],
    crash: [[40, 160, 40, 0, 0], [30, 100, 30, -2, 0], [30, 160, 30, 0, 0], [30, 100, 30, 2, 0]],
    bumps: [[40, 80, 40, 0, 40], [40, 80, 40, 1, -40], [40, 80, 40, -1, 50], [40, 80, 40, 2, -50], [40, 80, 40, 0, 0]],
    side: [[40, 160, 40, 0, 0], [30, 100, 30, 2, 0], [30, 160, 30, 0, 0], [30, 100, 30, -2, 0], [30, 90, 30, 1, 0]],
    twist: [[25, 70, 25, 5, 0], [25, 70, 25, -5, 8], [25, 70, 25, 5, -8], [25, 70, 25, -6, 0], [25, 70, 25, 5, 8], [25, 70, 25, -5, -8], [25, 70, 25, 6, 0], [20, 60, 20, -3, 0]],
    climb: [[40, 100, 40, 0, 70], [40, 60, 40, 1, -30], [40, 100, 40, -1, 80], [40, 60, 40, 0, -40], [40, 100, 40, 1, 60], [30, 40, 30, 0, -140]],
    speed: [[50, 180, 50, 1.5, 0], [40, 140, 40, 0, 0], [50, 180, 50, -1.5, 0], [30, 50, 30, 0, 0]]
  };
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const easeIn = (a, b, p) => a + (b - a) * p * p, easeInOut = (a, b, p) => a + (b - a) * (-Math.cos(p * Math.PI) / 2 + 0.5);

  const INK = '#14181d', YEL = '#f5b700';
  function carColor(img) {
    try {
      const c = document.createElement('canvas'); c.width = 32; c.height = 20;
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, 32, 20);
      const d = ctx.getImageData(0, 0, 32, 20).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (d[i + 3] < 200 || mx > 235 && mn > 215 || mx < 40) continue; const wgt = 1 + (mx - mn) / 20; r += d[i] * wgt; g += d[i + 1] * wgt; b += d[i + 2] * wgt; n += wgt; }
      if (n < 10) return '#c9ced2';
      const hx = v => Math.round(v / n).toString(16).padStart(2, '0'); return '#' + hx(r) + hx(g) + hx(b);
    } catch { return '#c9ced2'; }
  }
  // ── 코스: 같은 씨앗으로 매번 같은 코스(기록 비교용) ──
  let SEGS = [], STARTS = [], GOAL = 0, START_LINE = 5, WALL = -1, BUILT = '';
  function buildCourse() {
    const r = rng(20261122 + COURSES.indexOf(COURSE) * 101), segs = [];
    const lastY = () => segs.length ? segs[segs.length - 1].p2.wy : 0;
    const add = (curve, y, sec) => { const i = segs.length; segs.push({i, curve, sec, p1: {wy: lastY()}, p2: {wy: y}, obs: []}); };
    const road = (sec, [enter, hold, leave, curve, height]) => {
      const y0 = lastY(), y1 = y0 + height * SEG, total = enter + hold + leave;
      for (let n = 0; n < enter; n++) add(easeIn(0, curve, n / enter), easeInOut(y0, y1, n / total), sec);
      for (let n = 0; n < hold; n++) add(curve, easeInOut(y0, y1, (enter + n) / total), sec);
      for (let n = 0; n < leave; n++) add(easeInOut(curve, 0, n / leave), easeInOut(y0, y1, (enter + hold + n) / total), sec);
    };
    const block = (sec, n, pieces) => { const start = segs.length; for (const p of pieces) road(sec, p); while (segs.length < start + n) add(0, lastY(), sec); return start; };
    block('lead', LEAD * PER, []);
    const starts = SECS.map(s => block(s.key, SEC_N, LAYOUT[s.key]));
    const goal = segs.length + PER;
    block('tail', PER * 3 + DRAW + 20, []);
    // 2판 길가 장식 하나당 난수 세 개를 썼다. 같은 씨앗은 같은 장애물과 고스트를 만나야 한다.
    for (let i = 3; i < segs.length; i += 9) { r(); r(); r(); }
    const WW = {cone: 150, barrel: 170, ice: 260, cart: 360};
    // 장애물과 우박
    const shuffle = a => a.map(v => [r(), v]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
    const KIND = {hail: ['ice'], salt: ['cone', 'slush'], crash: ['cone', 'barrel'], bumps: ['pothole', 'tires'], side: ['cone'], twist: ['cone', 'tires'], climb: ['barrel', 'pothole'], speed: ['cone']};
    SECS.forEach((sec, k) => {
      const start = starts[k], end = start + SEC_N - (sec.key === 'crash' ? 150 : 90);
      for (let i = start + 70; i < end;) {
        const two = r() < (sec.key === 'crash' ? 0.3 : 0.2);
        for (const lane of shuffle([0, 1, 2]).slice(0, two ? 2 : 1)) {
          const kind = KIND[sec.key][Math.floor(r() * KIND[sec.key].length)];
          segs[i].obs.push({kind, off: LANES[lane] + (r() - 0.5) * 0.12, ww: kind === 'slush' || kind === 'pothole' ? 330 : WW[kind] || 300, hit: false});
        }
        i += Math.round(sec.key === 'crash' ? 50 + r() * 30 : sec.key === 'hail' ? 100 + r() * 40 : sec.key === 'speed' || sec.key === 'side' ? 110 + r() * 50 : 72 + r() * 40);   // v3: 시험 차량이 생겨 고정 장애물은 성기게
      }
      if (sec.key === 'hail') for (let i = start + 50; i < start + SEC_N - 60; i += Math.round(42 + r() * 26)) segs[i].obs.push({kind: 'drop', off: (r() * 2 - 1) * 0.78, ww: 300, hit: false});
      // 측면 충돌: 갓길에 선 대차가 내가 다가오면 차선으로 튀어나온다
      if (sec.key === 'side') for (let i = start + 90; i < start + SEC_N - 100; i += Math.round(46 + r() * 28)) { const from = r() < 0.5 ? -1.5 : 1.5; segs[i].obs.push({kind: 'cart', off: from, from, to: LANES[Math.floor(r() * 3)], ww: WW.cart, hit: false}); }
      if (sec.key === 'crash') segs[start + SEC_N - 70].wall = {broken: false};
      if (sec.key === 'salt') {          // 눈길의 마른 줄: 110구간마다 다른 차선으로 옮겨 간다(옮길 때 30구간에 걸쳐 휜다)
        const r3 = rng(3301 + k); let prev = LANES[1], cur = LANES[1];
        for (let i = start + 30; i < start + SEC_N - 20; i++) { const j = (i - start - 30) % 110; if (j === 0 && i > start + 30) { prev = cur; let n; do { n = LANES[Math.floor(r3() * 3)]; } while (n === cur); cur = n; } segs[i].dry = j < 30 ? easeInOut(prev, cur, j / 30) : cur; }
      }
      if (sec.key === 'bumps') { const r3 = rng(5507 + k); for (let i = start + 60; i < start + SEC_N - 60; i += Math.round(52 + r3() * 26)) segs[i].ridge = {gap: Math.floor(r3() * 3), hit: false}; }
      segs[start + SEC_N - 1].gate = k;
    });
    segs[START_LINE].line = true; segs[goal].line = true; segs[goal].gate = 'goal';
    return {segs, starts, goal};
  }
  function useCourse() {
    if (BUILT === COURSE.key) return;
    ({segs: SEGS, starts: STARTS, goal: GOAL} = buildCourse());
    WALL = SEGS.findIndex(s => s.wall);
    circuit.setCourse(SEGS, COURSE);
    BUILT = COURSE.key;
  }

  let cv, circuit;
  let state = null, raf = 0;
  const keys = {left: false, right: false, brake: false, gas: false}, touches = new Map();
  // 키보드는 ↑·W를 누르는 동안만 가속하고, 터치는 지금처럼 알아서 가속한다. 마지막으로 쓴 입력(키보드/터치)을 따른다.
  let manual = !matchMedia('(pointer: coarse)').matches;
  // 터치 조작판에서는 좌우로 조향하고 위로 튕겨 부스트, 아래로 당겨 제동한다.
  const tz = {on: false, x: 0, brake: false, reset() {}};
  const pickCard = id => data.cards.find(c => c.id === id) || null;
  function newRun() {
    const car = data.cars.find(c => c.key === carKey), trait = carTrait(car.body), p = {...PICKS}, verdict = judge(data, roles, p);
    useCourse();
    for (const s of SEGS) { for (const o of s.obs) { o.hit = false; o.fly = 0; if (o.kind === 'cart') o.off = o.from; } if (s.wall) s.wall.broken = false; if (s.ridge) s.ridge.hit = false; }
    // 시험 차량: 같은 씨앗으로 같은 자리·속도. 나보다 느려서 차례로 따라잡는다.
    const tr = rng(4242 + SEED), traffic = [];
    const mk = (z, lane, v, spr, rival) => traffic.push({z: z * SEG, lane, off: LANES[lane], target: LANES[lane], v, spr, rival, swap: 3 + tr() * 7, blink: 0, dir: 0, passed: false, counted: false, bumpT: 0, gone: false});
    for (let i = 0; i < 8; i++) mk(240 + i * 165 + tr() * 80, Math.floor(tr() * 3), MAX * (0.5 + tr() * 0.14), 5 + i % 2, false);
    RIVAL_GAP.forEach((d, i) => { mk(PZ / SEG + d, [1, 0, 2, 1, 0][i], MAX * RIVAL_V, i, true); Object.assign(traffic[traffic.length - 1], {p: PERSONA[i], fightT: 0, errT: 5 + tr() * 6, rk: -1, rh: -1, fin: 0}); });      // 경쟁 차: 먼저 출발해 일정한 속도로 달린다
    const best = store.best(car.key, COURSE.key);
    const goalPos = GOAL - PZ / SEG, ghost = best?.ghost?.length >= 2 ? best.ghost : Array.from({length: Math.ceil(GOLD / REC) + 2}, (_, i) => [Math.min(goalPos, goalPos * i * REC / GOLD), 0]);
    const img = new Image(); img.src = carImg(car.key);
    const st = {car, trait, verdict, picks: p, color: '#c9ced2', cw: 0.243 * trait.width,
      pos: 0, x: 0, vx: 0, speed: 0, time: 0, lastIdx: Math.floor(PZ / SEG), phase: 'count', countT: 0, paused: false, last: 0,
      gauge: 1, rank: RIVAL_GAP.length + 1, boosts: 0, boostT: 0, surge: 0, traffic, passes: 0, grazes: 0, draftT: 0, drafted: 0, launch: null, launched: false, spin: 0, goShow: 0, lift: 0, popT: 0,
      ghost, ghostMine: ghost === best?.ghost, gi: 0, rec: [], best, gapT: 0, hitT: 0, hits: 0, sideHits: 0, bounced: 0, dents: 0, drops: 0, offT: 0, shakeT: 0, wall: null,
      entered: [false, false, false, false], gated: [false, false, false, false], results: [], banner: 0, cut: 0,
      skyX: 0, fx: [], steer: 0, bot: false, gear: 1, rpm: 3100, kmh: 0, peak: 0, wheel: 0, pitch: 0, shift: 0, accumulator: 0,
      gauge2: GAUGE, dmgK: 1, damage: 0, apex: false, apexT: 0, apexCool: 0, dryT: 0, dryPop: false, wallWarn: 0, wallBoost: false, ridgeHits: 0, ridgeClean: 0, climbBoostT: 0, speedDraftT: 0};
    st.rr = rng(9100 + COURSES.indexOf(COURSE) * 13 + SEED * 31);      // 경쟁 차의 실수를 정하는 난수(같은 코스는 같은 순서)
    img.decode().then(() => { st.color = carColor(img); }).catch(() => {});
    return st;
  }
  const CLS = ['fair', 'ok', 'pass'];
  const FORECAST = {
    hail: ['외판 소재가 아니라 맞으면 크게 찌그러져요 · 그림자를 피하세요', '바디 소재라 맞아도 덜 찌그러져요 · 그림자를 피하세요', '소부경화 외판이라 우박을 튕겨 내요'],
    salt: ['도금재가 없어 미끄러워요 · 짙은 마른 줄을 따라가세요', '도금재라 조금만 미끄러워요 · 마른 줄이 더 안전해요', '바닥용 도금재라 어디서든 잘 잡혀요'],
    crash: ['프레임 소재가 약해요 · 부스트를 꼭 켜고 들어가세요', '프레임 소재예요 · 부스트를 켜면 깨끗이 뚫어요', '범퍼 빔 소재라 그대로 뚫고 가속해요'],
    bumps: ['섀시 소재가 아니라 턱에서 크게 튀어요 · 턱이 끊긴 곳으로 지나가세요', '섀시 소재라 턱에서 조금 튀어요 · 끊긴 곳이 더 빨라요', '스프링 소재라 턱도 부드럽게 넘어요'],
    side: ['프레임 소재가 아니라 받히면 크게 밀려요 · 깜빡이는 대차를 피하세요', '프레임 소재라 받히면 조금 밀려요 · 깜빡이는 대차를 피하세요', 'B 필러 소재라 대차를 튕겨 내요'],
    twist: ['차체가 뒤틀려 크게 밀려요 · 굽는 쪽 안쪽을 타면 덜 밀려요', '프레임 소재라 조금 밀려요 · 안쪽을 타면 제 속도가 나요', '크로스멤버 소재라 굽은 길에서도 단단해요'],
    climb: ['섀시 소재가 아니라 오르막에서 힘이 빠져요 · 오르막은 부스트로 오르세요', '섀시 소재라 오르막에서 조금 처져요 · 부스트로 오르면 안 처져요', '엔진 부품 소재라 오르막도 힘차게 올라요'],
    speed: ['섀시 소재가 아니라 바퀴가 떨려요 · 앞차 뒤에 붙으면 떨림이 멎어요', '섀시 소재라 속도가 조금 덜 나요 · 앞차 뒤에 붙으면 더 빨라요', '타이어·베어링 소재라 최고 속도가 올라요']
  };
  function cutin(k) {
    const s = state, sec = SECS[k], r = s.verdict[sec.key], c = r.card;
    $('cut-img').hidden = !c; if (c) $('cut-img').src = thumb(c.id);
    $('cut-tag').textContent = sec.name + ' · ' + r.slot.name + ' 칸 · ' + TIER[r.tier];
    $('cut-title').textContent = label(c);
    $('cut-line').textContent = FORECAST[sec.key][r.tier];
    $('cutin').className = 'race-cutin ' + CLS[r.tier]; $('cutin').hidden = false; s.cut = 2.6;
  }
  function banner(text, sub, cls, t = 1.6) { const b = $('banner'); b.replaceChildren(text, el('small', '', sub)); b.className = 'race-banner ' + cls; b.hidden = false; state.banner = t; }
  function burst(x, y, col, n, spread = 60) { if (reduced) return; for (let i = 0; i < n; i++) state.fx.push({x, y, vx: (Math.random() - 0.5) * spread * 2, vy: -Math.random() * spread - 10, life: 0.5 + Math.random() * 0.4, col, sz: 1 + Math.random() * 2}); }
  function laneBlocked(ci, lane, from, to) { for (let i = ci + from; i < ci + to && i < SEGS.length; i++) for (const o of SEGS[i].obs) if (o.kind !== 'drop' && o.kind !== 'slush' && o.kind !== 'pothole' && Math.abs(o.off - LANES[lane]) < 0.36) return true; return false; }
  const mine = (c, lane) => { const s = state, d = (c.z - s.pos - PZ) / SEG; return d > -6 && d < 12 && Math.abs(s.x - LANES[lane]) < s.cw + TCW + 0.12; };
  function pop(text) { const p = $('pop'); p.textContent = text; p.hidden = false; state.popT = 0.8; }
  function hurt(n) { state.damage = Math.min(10, state.damage + n * state.dmgK); }
  function wallHit(s, t) {      // 시험 벽: 부스트를 켜고 들어가면 뚫는다. 소재가 좋을수록 부스트 없이도 버틴다.
    const boosted = s.boostT > 0 || s.surge > 0; s.wallBoost = boosted;
    if (t === 2) { s.speed = Math.max(s.speed, MAX * 1.1); s.surge = boosted ? 2.2 : 1.6; s.wall = 'pass'; gain(0.5); burst(W / 2, H * 0.6, YEL, 24, 120); burst(W / 2, H * 0.6, INK, 12, 100); sfx('chime', 0.6); banner('시험 벽 돌파', '범퍼 빔 소재가 버텼어요 · 가속', 'pass', 1.4); }
    else if (boosted && t === 1) { s.surge = Math.max(s.surge, 0.8); s.wall = 'pass'; burst(W / 2, H * 0.6, YEL, 24, 120); burst(W / 2, H * 0.6, INK, 12, 100); sfx('chime', 0.6); banner('시험 벽 돌파', '부스트로 깨끗이 뚫었어요', 'pass', 1.4); }
    else if (boosted) { s.speed = Math.min(s.speed, MAX * 0.6); s.shakeT = 0.4; s.hitT = 0.4; s.wall = 'ok'; hurt(1); burst(W / 2, H * 0.6, YEL, 18, 90); sfx('thud', 0.7); banner('시험 벽 통과', '뚫었지만 앞이 찌그러졌어요', 'ok', 1.4); }
    else if (t === 1) { s.speed = Math.min(s.speed, MAX * 0.4); s.shakeT = 0.4; s.hitT = 0.4; s.wall = 'ok'; hurt(1.5); burst(W / 2, H * 0.6, YEL, 18, 90); sfx('thud', 0.7); banner('시험 벽 통과', '부스트 없이 받아 느려졌어요', 'ok', 1.4); }
    else { s.speed = MAX * 0.12; s.shakeT = 0.6; s.hitT = 0.8; s.wall = 'fair'; hurt(3); burst(W / 2, H * 0.6, YEL, 14, 70); sfx('thud', 0.9); banner('시험 벽에서 멈칫', '부스트 없이 받아 크게 찌그러졌어요', 'fair', 1.4); }
  }
  function gain(n) { state.gauge = clamp(state.gauge + n, 0, BAR); }
  function graze() { const s = state; s.grazes++; gain(0.22); pop('스침! 게이지 +'); sfx('chime', 0.18); }
  function rocket() { const s = state; s.launched = true; s.speed = MAX * 0.7; s.surge = 0.9; pop('로켓 출발!'); sfx('chime', 0.5); }
  const fmt = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');

  function botSteer(s, idx) {
    if (s.hold) return 0;
    // 시험용 자동 조향(사람 기록 아님): 앞쪽 60구간에 장애물·우박이 없는 차선을 고르고 굽음을 상쇄한다.
    // 차선마다 '부딪히기까지 남은 시간'이 짧을수록 나쁘다. 고정 장애물은 내 속도로, 차는 속도 차이로 다가온다.
    const busy = [0, 0, 0], vs = Math.max(10, s.speed / SEG), pz = (s.pos + PZ) / SEG, bad = (k, tti, w) => { if (tti < 1.4) busy[k] += (1.4 - tti) * w; };
    for (let i = idx; i < idx + 90 && i < SEGS.length; i++) for (const o of SEGS[i].obs) if (!o.hit && o.kind !== 'slush') LANES.forEach((l, k) => { if (Math.abs(l - o.off) < s.cw + 0.22 || o.kind === 'cart' && Math.abs(l - o.to) < s.cw + 0.3) bad(k, (i - idx) / vs, 100); });
    const careful = botMode !== 'reckless', curve = SEGS[idx].curve;
    if (careful) for (let i = idx; i < idx + 90 && i < SEGS.length; i++) { const rd = SEGS[i].ridge; if (rd && !rd.hit) LANES.forEach((l, k) => { if (k !== rd.gap) bad(k, (i - idx) / vs, 40); }); }
    for (const c of s.traffic) { if (c.gone) continue; const d = c.z / SEG - pz, rel = vs - c.v / SEG; if (d < -1 || d > 60 || rel < 1 && d > 3) continue; LANES.forEach((l, k) => { if (Math.abs(l - c.off) < s.cw + TCW + 0.12 || Math.abs(l - c.target) < s.cw + TCW + 0.12) bad(k, d / Math.max(1, rel), 60); }); }
    const wallD = WALL - idx, saveForWall = careful && WALL >= 0 && wallD > 0 && s.verdict.crash && s.verdict.crash.tier < 2;
    if (s.boostT <= 0 && s.phase === 'go') {
      if (!careful) { if (s.gauge >= 1 && Math.abs(curve) < 2.5) boost(); }
      else if (saveForWall) { if (wallD < 95 ? s.gauge >= 1 : s.gauge >= 2 && Math.abs(curve) < 1.5 && wallD > 200) boost(); }
      else if (s.gauge >= 1 && (SEGS[idx].sec === 'climb' ? (SEGS[idx].p2.wy - SEGS[idx].p1.wy) / SEG > 0.08 : Math.abs(curve) < 1.5)) boost();
    }
    const dry = careful ? SEGS[Math.min(SEGS.length - 1, idx + 12)].dry : null, ahead = SEGS[Math.min(SEGS.length - 1, idx + 15)].curve;
    let best = 1, score = Infinity; LANES.forEach((l, k) => { let v = busy[k] * 3 + Math.abs(l - s.x) * 40; if (careful) { if (dry != null && Math.abs(l - dry) < 0.3) v -= 30; if (Math.abs(ahead) >= 2 && Math.sign(ahead) * l > 0.3) v -= 14; } if (v < score) { score = v; best = k; } });
    const pct = s.speed / MAX, drift = pct * pct * SEGS[idx].curve * CENT;
    return clamp(((LANES[best] - s.x) * 5 + drift * 1.1) / (STEER * Math.max(0.3, pct)), -1, 1);
  }

  function step(dt) {
    const s = state;
    if (s.phase === 'count') {
      s.countT += dt; const left = 3 - Math.floor(s.countT);
      const label = left > 0 ? String(left) : '출발';
      if ($('count').textContent !== label) $('count').textContent = label;
      if (s.countT < 3) return;
      s.phase = 'go'; s.goShow = 0.6;
      if (s.launch != null) { if (3 - s.launch <= 0.3) rocket(); else { s.spin = 1.2; pop('헛바퀴…'); } }
    }
    if (s.goShow > 0 && (s.goShow -= dt) <= 0) $('count').textContent = '';
    if (s.phase === 'go') s.time += dt;
    const idx = Math.floor((s.pos + PZ) / SEG), seg = SEGS[idx], key = seg.sec, k = SECS.findIndex(x => x.key === key);
    const pct = s.speed / MAX, v = s.verdict, tier = k < 0 ? 2 : v[key].tier;
    // 조향: 염수 눈길에서 도금재가 없으면 접지가 낮아 늦게 들고 바깥으로 더 밀린다.
    const want = s.bot ? botSteer(s, idx) : tz.on ? tz.x : (keys.left || [...touches.values()].includes(-1) ? -1 : 0) + (keys.right || [...touches.values()].includes(1) ? 1 : 0);
    s.steer = want;
    let grip = key === 'salt' ? [2.6, 5, 16][tier] : 16, slide = key === 'salt' ? [1.3, 1.2, 1][tier] : key === 'twist' ? [1.45, 1.3, 1][tier] : 1;
    if (key === 'twist' && s.apex) slide = 1 + (slide - 1) * 0.3;      // 비틀림 굽잇길: 안쪽을 타면 덜 밀린다
    if (key === 'salt' && seg.dry != null && Math.abs(s.x - seg.dry) < 0.24) {      // 마른 줄 위에서는 소재와 상관없이 잘 잡힌다
      grip = 16; slide = 1; s.dryT += dt; gain(0.04 * dt);
      if (!s.dryPop && s.popT <= 0) { s.dryPop = true; pop('마른 줄! 잘 잡혀요'); }
    }
    s.vx = engine.lateral_velocity(s.vx, want, pct, grip, dt);
    s.x = engine.lateral_position(s.x, s.vx, pct, seg.curve, slide, dt);
    s.wheel += (want - s.wheel) * Math.min(1, 11 * dt);
    const off = Math.abs(s.x) > 1 + s.cw * 0.4;
    if (off) s.offT += dt;
    // 안쪽 라인: 굽은 길에서 굽는 쪽 차선을 타고 있으면 게이지가 차고 조금 빨라진다. 안쪽은 길 밖과 가까워 욕심내면 벗어난다.
    s.apexCool = Math.max(0, s.apexCool - dt);
    if (s.phase === 'go' && Math.abs(seg.curve) >= 2 && !off && Math.sign(seg.curve) * s.x > 0.3 && pct > 0.7) {
      if (!s.apex && s.apexCool <= 0 && s.popT <= 0) { pop('안쪽 라인! 게이지 +'); s.apexCool = 6; }
      s.apex = true; s.apexT += dt; gain(0.1 * dt * Math.abs(seg.curve) / 3);
    } else s.apex = false;
    // 속도: 출발하면 자동 가속. 부스트·벽 돌파는 위로, 길 밖·요철(섀시 소재 없음)은 아래로.
    s.boostT = Math.max(0, s.boostT - dt); s.surge = Math.max(0, s.surge - dt);
    let cap = s.phase === 'go' ? MAX : 0;
    cap *= (1 - 0.01 * s.damage) * (s.apex ? 1.03 : 1);
    s.dmgK = s.gauge2.dmg[tier]; cap *= s.gauge2.top;      // 강판 두께: 최고 속도와 손상 배수
    const slope = clamp((seg.p2.wy - seg.p1.wy) / SEG, -0.45, 0.45);
    const boosting = s.boostT > 0 || s.surge > 0;
    if (slope > 0) cap *= 1 - slope * s.gauge2.hill;      // 두꺼우면 오르막에서 더 처진다
    if (key === 'climb' && s.phase === 'go') { if (slope > 0 && boosting) s.climbBoostT += dt; if (slope < -0.1) gain(0.06 * dt); }      // 급경사: 부스트로 오르면 힘이 안 빠지고, 내리막에서는 게이지가 찬다
    cap *= 1 - slope * (key === 'climb' && slope > 0 ? (boosting ? 0.1 : [1, 0.7, 0.1][tier]) : 0.2);   // 급경사 언덕: 구동 소재가 아니면 오르막에서 힘이 빠진다
    if (key === 'speed') cap *= [0.87, 0.97, 1.08][tier];
    if (key === 'twist') cap *= s.apex ? Math.max(1, [0.93, 0.95, 1.03][tier]) : [0.93, 0.95, 1.03][tier];          // 오르막은 조금 느리고 내리막은 조금 빠르다
    // 시험 차량: 추월·스침·슬립스트림·추돌
    const pz = s.pos + PZ; let draft = 0, ahead = s.traffic.filter(c => c.rival && c.gone).length;
    for (const c of s.traffic) {
      if (c.gone) continue;
      const ci = Math.floor(c.z / SEG); if (ci >= SEGS.length - 3) { c.gone = true; continue; }
      if (c.rival && c.z > pz) ahead++;
      if (c.p) {      // 살아 있는 경쟁 차: 굽은 길에서 줄이고, 턱의 끊긴 곳을 찾고, 가끔 실수하고, 추월당하면 다시 붙는다
        const cv = SEGS[ci].curve, d0 = (c.z - pz) / SEG;
        if (c.blink <= 0) for (let k = 20; k < 80; k++) { const rd = SEGS[ci + k]?.ridge; if (rd) { if (c.rk !== ci + k) { c.rk = ci + k; if (rd.gap !== c.lane && s.rr() >= c.p.err && !mine(c, c.lane + Math.sign(rd.gap - c.lane))) { c.dir = Math.sign(rd.gap - c.lane); c.blink = 0.2; } } break; } }
        const rd0 = SEGS[ci].ridge; if (rd0 && c.rh !== ci) { c.rh = ci; if (Math.abs(c.off - LANES[rd0.gap]) > 0.3) c.slowT = 0.9; }
        if ((c.errT -= dt) <= 0) { c.errT = 7 + s.rr() * 8; if (Math.abs(cv) >= 2 && s.rr() < c.p.err) c.slowT = 1.1; }      // 굽은 길에서 가끔 밀린다
        c.fightT = Math.max(0, c.fightT - dt);
        let f = c.p.straight * (1 - c.p.corner * Math.min(1, Math.abs(cv) / 5));
        const sk = SEGS[ci].sec, up = (SEGS[ci].p2.wy - SEGS[ci].p1.wy) / SEG;      // 경쟁 차도 구간의 영향을 받는다: 눈길·고속 주회로에서 조금, 오르막에서 기울기만큼 느려진다
        f *= sk === 'salt' ? 0.985 : sk === 'speed' ? 0.975 : sk === 'climb' && up > 0 ? 1 - Math.min(0.45, up) * 0.3 : 1;
        if (c.fightT > 0 && d0 < 0 && d0 > -60) f *= 1 + 0.07 * c.p.fight;
        f *= 1 - clamp(d0 / 9000, -0.02, 0.02);                // 고무줄: 멀리 앞서면 조금 늦추고 뒤처지면 조금 당긴다(±2%)
        if (d0 < 0 && d0 > -6 && Math.abs(s.x - c.off) < s.cw + TCW + 0.1) {      // 내 뒤에 붙었을 때: 옆 차선으로 빠지고, 못 빠지면 내 속도에 맞춘다(들이받지 않는다)
          if (c.blink <= 0) { const opts = [c.lane - 1, c.lane + 1].filter(l => l >= 0 && l <= 2 && Math.abs(LANES[l] - s.x) > s.cw + TCW + 0.15); if (opts.length) { c.dir = opts[0] - c.lane; c.blink = 0.2; } }
          f = Math.min(f, s.speed / MAX * 0.99);
        }
        c.v = MAX * f;
        if (!c.fin && ci >= GOAL) c.fin = s.time;
      }
      const toWall = WALL < 0 ? 1e9 : WALL - ci;
      if (toWall > 0 && toWall < 150) { c.target = c.off < 0 ? -1.7 : 1.7; c.blink = 0; }       // 시험 벽 앞에서는 갓길로 비킨다
      else if (toWall <= 0 && toWall > -40) c.target = LANES[c.lane];
      else if (c.blink > 0) { if ((c.blink -= dt) <= 0) { c.lane = clamp(c.lane + c.dir, 0, 2); c.target = LANES[c.lane]; } }
      else if (laneBlocked(ci, c.lane, 4, 90)) { const opts = [c.lane - 1, c.lane + 1].filter(l => l >= 0 && l <= 2 && !laneBlocked(ci, l, 0, 120) && !mine(c, l)); if (opts.length) { c.dir = opts[ci % opts.length] - c.lane; c.blink = 0.3; } else c.swap = 2; }
      else if (!c.rival && (c.swap -= dt) <= 0) { c.swap = 5 + (ci * 7 % 5); c.dir = c.lane === 0 ? 1 : c.lane === 2 ? -1 : (ci % 2 ? 1 : -1); if (mine(c, c.lane + c.dir)) c.swap = 1; else c.blink = 1; }
      for (const o of SEGS[ci].obs) if (!o.hit && o.kind !== 'drop' && o.kind !== 'slush' && o.kind !== 'pothole' && Math.abs(o.off - c.off) < TCW + 0.08) { o.hit = true; o.fly = 0.001; c.slowT = 0.8; }
      c.slowT = Math.max(0, (c.slowT || 0) - dt);
      c.off += clamp(c.target - c.off, -0.55 * dt, 0.55 * dt);
      c.bumpT = Math.max(0, c.bumpT - dt); c.z += c.v * dt * (c.bumpT > 0 ? 1.3 : c.slowT > 0 ? 0.75 : 1);
      const d = (c.z - pz) / SEG, gapX = Math.abs(s.x - c.off), touch = s.cw + TCW;
      if (c.passed) { if (d > 1.6) { c.passed = false; if (c.p && s.phase === 'go' && s.popT <= 0) pop('다시 추월당했어요'); } continue; }
      if (d < 1.5 && d > -1.2 && gapX < touch * 0.9) { s.speed = Math.min(s.speed, c.v * 0.8); c.z += SEG * 2.5; c.bumpT = 0.7; hurt(1); s.hits++; s.hitT = 0.6; s.shakeT = 0.25; gain(-0.3); burst(W / 2, H * 0.62, '#f8f8f5', 10); sfx('thud', 0.7); }
      else if (d <= -1.2) { c.passed = true; if (c.p) c.fightT = 6; if (!c.counted) { c.counted = true; s.passes++; gain(0.15); if (gapX < touch + 0.1) graze(); else if (!c.rival) pop('작업 차 통과'); } }
      else if (d > 2 && d < 30 && gapX < 0.2) draft = Math.max(draft, 1 - d / 30);
    }
    if (WALL >= 0 && s.phase === 'go') { const d = WALL - idx;
      if (d < 260 && d > 0 && !s.wallWarn) { s.wallWarn = 1; banner('시험 벽 앞', v.crash.tier === 2 ? '범퍼 빔 소재라 그대로 뚫어요' : '부스트를 켜고 들어가면 뚫어요', 'ok', 2.2); }
      if (d < 100 && d > 0 && s.wallWarn === 1 && v.crash.tier < 2) { s.wallWarn = 2; if (s.boostT <= 0) pop(s.gauge >= 1 ? '지금 부스트!' : '게이지가 없어요'); } }
    // 경쟁 차마다 지금 순위(번호표)와, 바로 앞 순위 차까지의 거리. 카메라와 속도계가 쓰는 거리 단위로 표시한다.
    { const done = s.traffic.filter(c => c.rival && c.gone).length, live = s.traffic.filter(c => c.rival && !c.gone); let near = Infinity;
      for (const c of live) { c.rank = 1 + done + live.filter(o => o.z > c.z).length + (pz > c.z ? 1 : 0); if (c.z > pz) near = Math.min(near, c.z - pz); }
      const text = s.phase !== 'go' ? '' : ahead === 0 ? '선두' : near === Infinity ? ahead + '위 차 도착' : ahead + '위 차까지 ' + Math.max(5, Math.round(engine.metres(near / SEG) / 5) * 5) + 'm';
      if (text !== s.nextText) { s.nextText = text; $('next').textContent = text; } }
    if (s.phase === 'go' && ahead + 1 !== s.rank) { if (ahead + 1 < s.rank) { pop((ahead + 1) + '위로!'); sfx('chime', 0.3); } s.rank = ahead + 1; $('rank').replaceChildren(String(s.rank), el('small', '', '위/' + (RIVAL_GAP.length + 1))); }
    if (draft > 0 && s.phase === 'go') { if (key === 'speed') { cap *= (1 + 0.08 * draft) / Math.min(1, [0.87, 0.97, 1.08][tier]); s.speedDraftT += dt; }      // 고속 주회로: 앞차 뒤에 붙으면 떨림이 멎고 제 속도가 난다
      cap *= 1 + 0.1 * draft; gain(0.35 * dt); if (s.draftT < 0.4 && s.draftT + dt >= 0.4) { s.drafted++; pop('슬립스트림'); } s.draftT += dt; } else s.draftT = 0;
    if (s.phase === 'go' && pct > 0.9) gain(0.03 * dt);
    s.spin = Math.max(0, s.spin - dt);
    if (s.boostT > 0 || s.surge > 0) cap *= 1.3;
    if (key === 'bumps') cap *= [0.95, 0.98, 1.03][tier];
    if (off) cap = Math.min(cap, MAX * 0.5);
    s.braking = s.phase === 'go' && !s.bot && (keys.brake || tz.brake);
    const throttle = !manual || s.bot || keys.gas || boosting;
    s.speed = engine.drive(s.speed, cap, MAX, s.gauge2.acc, dt, throttle, s.braking, s.boostT > 0, s.spin > 0);
    if (!throttle && !s.braking && s.speed < 1 && s.time > 0.8 && s.popT <= 0) pop('↑ 또는 W를 눌러 가속');
    s.pos += s.speed * dt;
    s.skyX += seg.curve * pct * dt * 60;
    s.hitT = Math.max(0, s.hitT - dt); s.shakeT = Math.max(0, s.shakeT - dt);
    // 지나간 구간의 장애물·우박·벽 판정
    const nIdx = Math.floor((s.pos + PZ) / SEG);
    for (let i = s.lastIdx + 1; i <= nIdx && i < SEGS.length; i++) {
      const sg = SEGS[i];
      for (const o of sg.obs) {
        if (o.hit) continue;
        const near = Math.abs(s.x - o.off) < s.cw + o.ww / ROAD / 2 * 0.8;
        if (o.kind === 'drop') {
          o.hit = true; s.drops++;
          if (Math.abs(s.x - o.off) < s.cw + 0.16) {
            if (v.hail.tier === 2) { s.bounced++; gain(0.1); burst(W / 2, H * 0.62, '#e8f3f8', 8, 50); sfx('chime', 0.12); }
            else { s.dents++; hurt(v.hail.tier ? 0.4 : 0.75); s.speed *= v.hail.tier ? 0.8 : 0.6; s.hitT = v.hail.tier ? 0.2 : 0.35; burst(W / 2, H * 0.62, '#e8f3f8', 6, 30); sfx('thud', 0.45); }
          } else o.splash = 0.4;
          continue;
        }
        if (!near) { if (o.kind !== 'slush' && o.kind !== 'pothole' && Math.abs(s.x - o.off) < s.cw + o.ww / ROAD / 2 * 0.8 + 0.13) { o.hit = true; graze(); } continue; }
        o.hit = true; o.fly = 0.001;
        if (o.kind === 'cart') { const tr2 = v.side.tier; s.sideHits++; s.hitT = 0.5;
          if (tr2 === 2) { s.speed *= 0.96; gain(0.2); burst(W / 2, H * 0.68, YEL, 14, 90); sfx('chime', 0.3); pop('대차를 튕겨 냈어요'); }
          else { s.speed *= tr2 ? 0.65 : 0.35; s.vx += (o.from < 0 ? 1 : -1) * (tr2 ? 1.4 : 2.2); s.shakeT = tr2 ? 0.3 : 0.6; hurt(1); s.hits++; gain(-0.3); burst(W / 2, H * 0.68, YEL, 10); sfx('thud', 0.8); }
          continue; }
        if (o.kind === 'slush') { s.speed *= 0.82; burst(W / 2, H - 8, '#c9d4da', 10, 40); }
        else if (o.kind === 'pothole') { s.speed *= 0.72; s.shakeT = 0.3; sfx('thud', 0.35); }
        else { s.speed *= 0.45; hurt(1); s.hits++; s.hitT = 0.6; gain(-0.3); burst(W / 2, H * 0.68, YEL, 10); sfx('thud', 0.7); }
      }
      if (sg.ridge && !sg.ridge.hit) {      // 요철 턱: 끊긴 곳으로 지나면 그대로, 턱을 밟으면 소재에 따라 튄다
        sg.ridge.hit = true; const tb = v.bumps ? v.bumps.tier : 0;
        if (Math.abs(s.x - LANES[sg.ridge.gap]) > 0.3) { s.ridgeHits++; s.speed *= [0.7, 0.82, 0.95][tb]; s.shakeT = [0.45, 0.3, 0.12][tb]; if (tb === 0) hurt(0.25); burst(W / 2, H - 8, '#f6e7c4', 8, 40); sfx('thud', [0.6, 0.45, 0.2][tb]); }
        else { s.ridgeClean++; gain(0.12); }
      }
      if (sg.wall && !sg.wall.broken) {
        sg.wall.broken = true;
        wallHit(s, v.crash.tier);
      }
    }
    s.lastIdx = nIdx;
    // 구간 들어서기(컷인)와 검사 게이트
    STARTS.forEach((st, k2) => {
      if (!s.entered[k2] && nIdx >= st + 6) { s.entered[k2] = true; cutin(k2); }
      if (!s.gated[k2] && nIdx >= st + SEC_N - 1) {
        s.gated[k2] = true; const sec = SECS[k2], r = s.verdict[sec.key];
        s.results.push({sec, ...r}); $('bar').children[k2].className = CLS[r.tier];
        if (!(sec.key === 'crash')) banner(sec.name + ' 검사 · ' + TIER[r.tier], sec.test, CLS[r.tier]);
        gain([0, 0.1, 0.5][r.tier]);
        sfx(r.tier ? 'chime' : 'thud', [0.3, 0.3, 0.5][r.tier]);
      }
    });
    if (s.banner > 0 && (s.banner -= dt) <= 0) $('banner').hidden = true;
    if (s.cut > 0 && (s.cut -= dt) <= 0) $('cutin').hidden = true;
    // 부딪힘·제동까지 적용한 실제 속도로 변속하고 계기를 갱신한다.
    s.kmh = engine.metres(s.speed / SEG) * 3.6;
    s.peak = Math.max(s.peak, s.kmh);
    const gear = engine.gear(s.kmh, s.gear);
    s.shift = gear !== s.gear ? 0.11 : Math.max(0, s.shift - dt);
    s.gear = gear; s.rpm = engine.rpm(s.kmh, gear);
    s.pitch += ((s.braking ? -0.028 : boosting ? 0.013 : 0) - s.pitch) * Math.min(1, dt * 9);
    s.fx = s.fx.filter(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; return (p.life -= dt) > 0; });
    for (const sg of SEGS.slice(nIdx - 2, nIdx + DRAW)) for (const o of sg.obs) { if (o.kind === 'cart' && !o.hit && sg.i - nIdx < 95) o.off += clamp(o.to - o.off, -1.5 * dt, 1.5 * dt); if (o.fly) o.fly += dt; if (o.splash) o.splash = Math.max(0, o.splash - dt); }
    // 머리줄
    const ki = clamp(k, 0, 3);
    if (k >= 0) {
      const progress = clamp(Math.floor((nIdx - STARTS[k]) / SEC_N * 100), 0, 100);
      const bar = $('bar').children[k];
      if (bar.dataset.progress !== String(progress)) {
        bar.dataset.progress = progress;
        bar.style.setProperty('--passed', progress + '%');
      }
    }
    for (let i = 0; i < 4; i++) { const b = $('bar').children[i]; if (!b.classList.contains('pass') && !b.classList.contains('fair') && !b.classList.contains('ok')) b.className = i === ki && key !== 'lead' ? 'on' : ''; }
    const clock = fmt(s.time);
    if ($('clock').textContent !== clock) $('clock').textContent = clock;
    updateTurn(s, nIdx);
    { const txt = s.damage ? '손상 ' + Math.round(s.damage * 10) / 10 + ' · 최고 속도 −' + Math.round(s.damage) + '%' : '손상 없음'; if ($('dmg').textContent !== txt) { $('dmg').textContent = txt; $('dmg').classList.toggle('bad', s.damage >= 5); } }
    const where = key === 'lead' ? '출발' : key === 'tail' ? '도착' : SECS[k].name + ' · ' + SECS[k].test;
    if ($('where').textContent !== where) $('where').textContent = where;
    const speed = String(Math.round(s.kmh));
    if ($('spd').textContent !== speed) $('spd').textContent = speed;
    if ($('gear').textContent !== String(s.gear)) $('gear').textContent = s.gear;
    $('run').classList.toggle('boosting', boosting);
    $('run').classList.toggle('braking', s.braking);
    const full = Math.floor(s.gauge + 1e-6), btn = '부스트 ' + '■'.repeat(full) + '□'.repeat(BAR - full);
    if ($('boost').textContent !== btn) $('boost').textContent = btn;
    $('boost').disabled = !(s.phase === 'count' || s.phase === 'go' && s.gauge >= 1 && s.boostT <= 0);
    if (s.popT > 0 && (s.popT -= dt) <= 0) $('pop').hidden = true;
    s.lift += ((boosting ? 1 : s.draftT > 0.2 ? 0.35 : 0) - s.lift) * Math.min(1, dt * 8);
    if (s.phase === 'go') {
      const my = s.pos / SEG; while (s.rec.length * REC <= s.time) s.rec.push([+my.toFixed(1), +s.x.toFixed(2)]);
      const gh = s.ghost; while (s.gi < gh.length - 2 && gh[s.gi + 1][0] <= my) s.gi++;
      if ((s.gapT -= dt) <= 0) { s.gapT = 0.1; const a = gh[s.gi][0], b = gh[s.gi + 1][0], tg = (s.gi + (b > a ? clamp((my - a) / (b - a), 0, 1) : 0)) * REC, gap = s.time - tg;
        $('gap').textContent = (gap <= 0 ? '−' : '+') + Math.abs(gap).toFixed(1); $('gap').parentNode.className = 'race-gap ' + (gap <= 0 ? 'ahead' : 'behind'); }
    }
    if (nIdx >= GOAL && s.phase === 'go') finish();
  }

  // Read the approaching bend from the same track the driver sees. A red
  // cue means the centrifugal drift will exceed full steering at this pace.
  function updateTurn(s, idx) {
    const hint = $('turn');
    let text = '', slow = false;
    if (Math.abs(s.x) > 1 + s.cw * .4) {
      text = s.x > 0 ? '← 코스 복귀' : '코스 복귀 →';
      slow = true;
    } else {
      for (let i = idx; i < idx + 95; i++) {
        const {curve, sec} = SEGS[i];
        if (Math.abs(curve) < 2) continue;
        const ahead = engine.metres(i - idx);
        const bend = SEGS[i + 12].curve;
        const tier = s.verdict[sec].tier;
        const slide = sec === 'twist' && !s.apex ? [1.45, 1.3, 1][tier] : sec === 'salt' ? [1.3, 1.2, 1][tier] : 1;
        slow = ahead < 90 && (s.speed / MAX) ** 2 * Math.abs(bend) * CENT * slide > STEER;
        const action = slow ? '감속' : ahead < 5 ? '코너' : Math.ceil(ahead / 10) * 10 + ' m';
        text = curve > 0 ? action + ' ↱' : '↰ ' + action;
        break;
      }
    }
    if (text !== hint.textContent) hint.textContent = text;
    hint.classList.toggle('slow', slow);
  }
  function draw() {
    const s = state;
    circuit.draw(s, reduced);
    motor.update(s, manual && !keys.gas && s.boostT <= 0 && s.surge <= 0);
  }
  function loop(now) {
    const s = state;
    if (!s || s.paused || s.phase === 'done') return;
    s.accumulator += s.last ? clamp((now - s.last) / 1000, 0, 0.15) : 0;
    s.last = now;
    // Same fixed tick as ghost recording and the deterministic driving checks.
    while (s.accumulator >= 1 / 60 && s.phase !== 'done') {
      s.accumulator -= 1 / 60;
      step(1 / 60);
    }
    if (s.phase !== 'done') { draw(); raf = requestAnimationFrame(loop); }
  }
  function boost() {
    const s = state; if (!s || s.paused) return;
    if (s.phase === 'count') { if (s.launch == null) s.launch = s.countT; return; }     // 출발 신호에 맞추면 로켓 출발, 너무 이르면 헛바퀴
    if (s.phase !== 'go') return;
    if (s.time < 0.3 && !s.launched && s.launch == null) { s.launch = 3; rocket(); return; }
    if (s.gauge < 1 || s.boostT > 0) return;
    s.gauge -= 1; s.boosts++; s.boostT = BOOST_T; sfx('chime', 0.35);
  }
  const DID = {
    hail: (s, t) => t === 2 ? '우박 ' + s.bounced + '번을 맞고도 모두 튕겨 냈어요.' : s.dents ? '우박에 ' + s.dents + '번 패여 그때마다 ' + (t ? '조금 ' : '') + '느려졌어요.' : '우박 그림자를 모두 피해 패인 곳이 없어요.',
    side: (s, t) => !s.sideHits ? '튀어나온 대차를 모두 피했어요.' : t === 2 ? '대차에 ' + s.sideHits + '번 받히고도 튕겨 냈어요.' : '대차에 ' + s.sideHits + '번 받혀 ' + (t ? '조금' : '크게') + ' 밀렸어요.',
    salt: s => '마른 줄 위를 ' + s.dryT.toFixed(1) + '초 달렸어요.',
    crash: s => s.wall === 'pass' ? (s.wallBoost ? '부스트를 켜고 시험 벽을 깨끗이 뚫었어요.' : '시험 벽을 그대로 뚫고 가속했어요.') : s.wall === 'ok' ? (s.wallBoost ? '부스트로 뚫었지만 앞이 찌그러졌어요.' : '부스트 없이 받아 속도가 줄었어요.') : '부스트 없이 받아 거의 멈췄어요.',
    bumps: s => '턱 ' + (s.ridgeHits + s.ridgeClean) + '개 가운데 ' + s.ridgeClean + '개를 끊긴 곳으로 지났어요.',
    twist: s => '코스 전체에서 안쪽 라인을 ' + s.apexT.toFixed(1) + '초 탔어요.',
    climb: s => '오르막을 부스트로 ' + s.climbBoostT.toFixed(1) + '초 올랐어요.',
    speed: s => '앞차 뒤에 붙어 ' + s.speedDraftT.toFixed(1) + '초 달렸어요.'
  };
  // ── 주행 시작·멈춤·끝 ──
  function fit() {
    const rect = $('stage').getBoundingClientRect();
    const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2304000 / Math.max(1, rect.width * rect.height)));
    W = cv.width = Math.max(1, Math.round(rect.width * scale));
    H = cv.height = Math.max(1, Math.round(rect.height * scale));
    if (state) circuit.draw(state, reduced);
  }
  function showPane(name) {  $('go').hidden = name !== 'setup'; for (const id of ['setup', 'run', 'result']) $(id).hidden = id !== name; dialog.dataset.pane = name; }
  function start() {
    cancelAnimationFrame(raf);
    reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    resetControls();
    manual = !matchMedia('(pointer: coarse)').matches;
    state = newRun(); botMode = 'careful';
    $('hud-car').src = carImg(state.car.key);
    $('clock').textContent = '0:00.0'; $('spd').textContent = '0'; $('gear').textContent = '1';
    $('next').textContent = ''; $('dmg').textContent = '손상 없음'; $('dmg').classList.remove('bad');
    $('boost').textContent = '부스트 ■□□'; $('boost').disabled = false;
    $('run').classList.remove('braking', 'boosting');
    $('turn').textContent = '';
    for (const b of $('bar').children) { b.className = ''; b.removeAttribute('style'); delete b.dataset.progress; }
    $('banner').hidden = true; $('paused').hidden = true; $('cutin').hidden = true; $('pop').hidden = true; $('count').textContent = '';
    $('rank').replaceChildren(String(state.rank), el('small', '', '위/' + (RIVAL_GAP.length + 1)));
    $('gap').textContent = '±0.0'; $('gap').parentNode.className = 'race-gap'; $('gap-of').textContent = state.ghostMine ? '내 최고 기록' : '금 페이스';
    $('where').textContent = '출발 준비';
    showPane('run');
    $('count').textContent = '3';
    fit(); motor.start();
    $('stage').focus({preventScroll: true});
    raf = requestAnimationFrame(loop);
  }
  function resetControls() {
    touches.clear(); tz.reset();
    keys.left = keys.right = keys.brake = keys.gas = false;
  }
  function pause(on) {
    const s = state; if (!s || s.phase === 'done' || s.paused === on) return;
    s.paused = on; s.last = 0; $('paused').hidden = !on;
    resetControls();
    cancelAnimationFrame(raf);
    if (on) { motor.stop(); $('resume').focus({preventScroll: true}); }
    else { motor.start(); $('stage').focus({preventScroll: true}); raf = requestAnimationFrame(loop); }
  }
  function finish() {
    const s = state; s.phase = 'done'; cancelAnimationFrame(raf); motor.stop();
    const total = s.time, medal = medalOf(total);
    s.rec.push([+(s.pos / SEG).toFixed(1), +s.x.toFixed(2)]);
    const got = MISSIONS[COURSE.key].map(([, ok]) => !!ok(s)), bits = got.reduce((a, ok, i) => a | (ok ? 1 << i : 0), 0), had = s.best?.m || 0;
    s.missions = got;
    const saved = s.bot ? null : store.record(s.car.key, COURSE.key, total, s.rec, bits);
    const before = s.best?.t ?? null;
    $('missions').replaceChildren(...MISSIONS[COURSE.key].map(([text], i) => { const li = el('li', got[i] ? 'on' : had >> i & 1 ? 'had' : ''); li.append(el('i', '', got[i] || had >> i & 1 ? '✓' : '–'), el('span', '', text), el('b', '', got[i] ? (had >> i & 1 || s.bot ? '달성' : '새로 달성') : had >> i & 1 ? '전에 달성' : '')); return li; }));
    $('pop').hidden = true;
    $('sheet-title').textContent = COURSE.name + ' · ' + s.car.tag + ' · ' + s.car.body;
    $('total').textContent = fmt(total);
    $('detail').textContent = '순위 ' + s.rank + '위/' + (RIVAL_GAP.length + 1) + '대 · 최고 ' + Math.round(s.peak) + ' km/h · 추월 ' + s.passes + '대 · 스침 ' + s.grazes + '번 · 슬립스트림 ' + s.drafted + '번 · 부스트 ' + s.boosts + '번' + (s.launched ? ' · 로켓 출발' : '') + ' · 강판 ' + s.gauge2.name + ' · 부딪힘 ' + s.hits + '번 · 길 밖 ' + s.offT.toFixed(1) + '초' + ' · 손상 ' + Math.round(s.damage * 10) / 10 + '(최고 속도 −' + Math.round(s.damage) + '%) · 안쪽 라인 ' + s.apexT.toFixed(1) + '초';
    $('medal').replaceChildren(MEDAL_TEXT[medal], el('small', '', medal.toUpperCase() + ' · 소재 ' + s.results.reduce((a, r) => a + r.tier, 0) + '/8'));
    $('medal').dataset.medal = medal;
    $('lines').replaceChildren(...s.results.map(r => { const li = el('li'); li.append(el('b', '', r.sec.name + ' — ' + r.sec.test), el('i', CLS[r.tier], TIER[r.tier]), el('p', 'did', DID[r.sec.key](s, r.tier)), el('p', '', r.reason)); return li; }));
    $('best').textContent = s.bot ? '자동 조향 기록은 저장하지 않습니다.'
      : !saved.ok ? '기록을 저장하지 못했어요. 이 기기의 저장 공간을 확인해 주세요.'
      : before == null ? '이 차로 이 코스를 달린 첫 기록입니다.'
      : saved.improved ? '최고 기록을 ' + (before - total).toFixed(1) + '초 줄였어요. (이전 ' + fmt(before) + ')'
      : '이 차의 이 코스 최고 기록: ' + fmt(before);
    showPane('result'); $('result').scrollTop = 0; $('sheet-title').focus({preventScroll: true});
    sfx('car', 0.7);
  }
  function toSetup(focus) { cancelAnimationFrame(raf); motor.stop(); resetControls(); state = null; renderSetup(); showPane('setup'); (focus ? $(focus) : $('start')).focus({preventScroll: true}); }

  // ── 준비 화면: 코스와 보강 소재 ──
  const slotName = sec => SLOTS.find(s => s.key === sec.slot).name + (sec.also ? '·' + SLOTS.find(s => s.key === sec.also).name : '');
  const slotTests = key => SECS.filter(s => s.slot === key || s.also === key).map(s => s.name).join(' · ') || '이 코스에서는 쉬어요';
  const mark = medal => { const m = el('span', 'race-mark', medal ? MEDAL_TEXT[medal] : '–'); m.dataset.medal = medal || 'none'; return m; };
  function renderSetup() {
    const car = data.cars.find(c => c.key === carKey), have = owned();
    for (const s of SLOTS) if (PICKS[s.key] && !have[PICKS[s.key]]) PICKS[s.key] = '';       // 더는 도감에 없는 카드는 뺀다(진행 초기화 뒤)
    $('car-art').src = carImg(carKey);
    $('title').textContent = car.tag + ' · ' + car.body;
    $('trait').textContent = carTrait(car.body).note;
    $('course-name').textContent = COURSE.name;
    $('load').textContent = '강판 ' + GAUGE.name + ' · 보강 ' + Object.values(PICKS).filter(Boolean).length + '/3';
    $('courses').replaceChildren(...COURSES.map(co => {
      const best = store.best(carKey, co.key), on = co === COURSE;
      const b = button('', 'race-course', () => { COURSE = co; SECS = co.secs.map(k => SECTION[k]); renderSetup(); $('courses').querySelector('[aria-checked="true"]').focus({preventScroll: true}); });
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.dataset.course = co.key;
      const list = el('span', 'race-secs'); for (const k of co.secs) { const chip = el('span', '', SECTION[k].name); chip.append(el('i', '', slotName(SECTION[k]))); list.append(chip); }
      const rec = el('span', 'race-rec'); rec.append(mark(best ? best.medal : ''), el('span', '', best ? fmt(best.t) : '기록 없음'));
      const done = best?.m || 0; const stars = el('span', 'race-stars'); for (let i = 0; i < 3; i++) stars.append(el('i', done >> i & 1 ? 'on' : '')); rec.append(stars);
      b.append(el('strong', '', co.name), el('small', '', co.note), list, rec);
      b.setAttribute('aria-label', co.name + ' · ' + co.secs.map(k => SECTION[k].name).join(', ') + ' · ' + (best ? '최고 기록 ' + fmt(best.t) + ' ' + MEDAL_TEXT[best.medal] + '메달' + ' · 과제 ' + [0, 1, 2].filter(i => done >> i & 1).length + '/3' : '기록 없음'));
      return b;
    }));
    { const done = store.best(carKey, COURSE.key)?.m || 0; $('todo').replaceChildren(...MISSIONS[COURSE.key].map(([text], i) => { const li = el('li', done >> i & 1 ? 'on' : ''); li.append(el('i', '', done >> i & 1 ? '✓' : '–'), el('span', '', text), el('b', '', done >> i & 1 ? '달성' : '')); return li; })); }
    {
      const v = judge(data, roles, PICKS), tiers = SECS.map(sec => v[sec.key].tier);
      $('gauges').replaceChildren(...GAUGES.map(g => {
        const on = g === GAUGE, b = button('', 'race-gauge', () => { GAUGE = g; renderSetup(); $('gauges').querySelector('[aria-checked="true"]').focus({preventScroll: true}); });
        b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.dataset.gauge = g.key;
        const nums = el('span', 'race-secs'); for (const [k, val] of [['최고 속도', g.top === 1 ? '그대로' : (g.top > 1 ? '+' : '−') + Math.round(Math.abs(g.top - 1) * 100) + '%'], ['가속', g.acc === 1 ? '그대로' : (g.acc > 1 ? '+' : '−') + Math.round(Math.abs(g.acc - 1) * 100) + '%'], ['손상', g.key === 'thin' ? '소재에 따라' : g.dmg[0] === 1 ? '그대로' : '−' + Math.round((1 - g.dmg[0]) * 100) + '%']]) { const chip = el('span', '', k); chip.append(el('i', '', val)); nums.append(chip); }
        b.append(el('strong', '', g.name), el('small', '', g.line), nums); b.setAttribute('aria-label', '강판 ' + g.name + ' · ' + g.line);
        return b;
      }));
      $('gauge-note').replaceChildren(...SECS.map((sec, i) => { const li = el('li'), k = GAUGE.dmg[tiers[i]]; li.append(el('span', '', sec.name), el('i', CLS[tiers[i]], TIER[tiers[i]]), el('b', k > 1 ? 'bad' : k < 1 ? 'good' : '', '손상 ×' + k)); return li; }));
    }
    $('slots').replaceChildren(...SLOTS.map(slot => {
      const c = pickCard(PICKS[slot.key]), row = el('div', 'race-slot'), text = el('div');
      const pic = el('span', 'race-thumb'); if (c) { const im = el('img'); im.alt = ''; im.src = thumb(c.id); pic.append(im); }
      text.append(el('b', '', slot.name + ' 칸 · ' + label(c)), el('span', '', slotTests(slot.key)));
      const pick = tagged(button(c ? '바꾸기' : '고르기', 'secondary race-pick', () => openPicker(slot.key)), 'pick-' + slot.key);
      pick.setAttribute('aria-label', slot.name + ' 칸 소재 ' + (c ? '바꾸기 · 지금 ' + label(c) : '고르기 · 지금 표준 강판'));
      row.append(pic, text, pick); return row;
    }));
    cache.delete('pick-body'); cache.delete('pick-frame'); cache.delete('pick-chassis');
  }
  function openPicker(slotKey) {
    picking = slotKey;
    const slot = SLOTS.find(s => s.key === slotKey), have = owned(), box = $('picker'), inner = el('div', 'race-picker-body');
    const cards = data.cards.filter(c => c.family !== 'qp' || have[c.id]), count = cards.filter(c => have[c.id]).length;
    const title = el('h3', '', slot.name + ' 칸에 꽂을 소재'); title.tabIndex = -1; title.id = 'race-picker-title';
    inner.append(title, el('p', 'muted', slotTests(slotKey) + ' · 도감에 있는 소재 ' + count + '종 가운데 고릅니다. 재고는 쓰지 않습니다.'));
    for (const fam of [...new Set(cards.map(c => c.family))]) {
      const group = cards.filter(c => c.family === fam), grid = el('div', 'race-tiles');
      inner.append(el('h4', '', group[0].familyName + ' · ' + group[0].familyKind));
      for (const c of group) {
        const has = !!have[c.id], b = button('', 'race-tile' + (PICKS[slotKey] === c.id ? ' on' : ''), () => { if (!has) return; PICKS[slotKey] = c.id; closePicker(); });
        if (has) { const im = el('img'); im.alt = ''; im.loading = 'lazy'; im.src = thumb(c.id); b.append(im, el('span', '', c.grade)); b.setAttribute('aria-label', label(c) + ' · ' + c.use + (PICKS[slotKey] === c.id ? ' · 지금 꽂은 소재' : '')); b.dataset.card = c.id; }
        else { b.append(el('span', 'race-unknown', '?'), el('span', '', '미발견')); b.setAttribute('aria-label', '아직 발견하지 않은 소재'); b.setAttribute('aria-disabled', 'true'); b.classList.add('locked'); }
        grid.append(b);
      }
      inner.append(grid);
    }
    const acts = el('div', 'race-picker-acts');
    acts.append(button('표준 강판으로 (꽂지 않음)', 'secondary', () => { PICKS[slotKey] = ''; closePicker(); }), button('돌아가기', 'secondary', () => closePicker()));
    box.replaceChildren(inner, acts); box.hidden = false; $('go').hidden = true; $('setup').inert = true;
    title.focus({preventScroll: true});
  }
  function closePicker() {
    const slotKey = picking; picking = '';
    $('picker').hidden = true; $('go').hidden = false; $('picker').replaceChildren(); $('setup').inert = false;
    renderSetup(); $('pick-' + slotKey)?.focus({preventScroll: true});
  }

  // ── 창 만들기(한 번) ──
  function build() {
    const close = button('닫기', 'close-button', () => dialog.close());
    const head = el('div', 'dialog-head'), lab = el('span', 'dialog-label'); lab.append(micro('STEEL CIRCUIT'), '1인칭 주행 시험장'); head.append(lab, close);
    // 준비
    const setup = tagged(el('section', 'race-setup'), 'setup');
    const top = el('div', 'race-car'), carArt = tagged(el('img'), 'car-art'), names = el('div'); carArt.alt = '';
    const title = tagged(el('h2'), 'title'); title.id = 'race-title'; title.tabIndex = -1;
    names.append(el('p', 'section-label', '시험할 차'), title, tagged(el('p', 'muted'), 'trait')); top.append(carArt, names);
    const courses = tagged(el('div', 'race-courses'), 'courses'); courses.setAttribute('role', 'radiogroup'); courses.setAttribute('aria-label', '코스');
    const go = tagged(el('div', 'race-go'), 'go');
    const summary = el('div');
    summary.append(tagged(el('b'), 'course-name'), tagged(el('small'), 'load'));
    go.append(summary, tagged(button('출발', 'primary', start), 'start'));
    const help = el('details', 'race-help');
    help.append(el('summary', '', '조작법과 주행 팁'),
      el('p', '', '↑ 가속 · ↓ 제동 · ← → 조향 · Space 부스트 · Esc 멈춤. WASD로도 달릴 수 있어요.'),
      el('p', '', '터치는 자동 가속해요. 조작판에서 좌우로 끌어 조향하고 아래로 당겨 제동하세요. 위로 튕기면 부스트가 켜져요.'),
      el('p', '', '출발 신호에 맞춰 부스트를 쓰면 로켓 출발! 코너 안쪽과 앞차 뒤를 타면 게이지가 차요. 눈길은 마른 줄을, 요철은 턱이 끊긴 곳을 노리세요. 시험 벽 앞에서는 부스트를 쓰세요.'));
    const todo = tagged(el('ul', 'race-missions'), 'todo'), rivals = el('ul', 'race-rivals');
    const gauges = tagged(el('div', 'race-gauges'), 'gauges'), gaugeNote = tagged(el('ul', 'race-gauge-note'), 'gauge-note'); gauges.setAttribute('role', 'radiogroup'); gauges.setAttribute('aria-label', '강판 두께');
    for (const p of PERSONA.slice().reverse()) { const li = el('li'), chip = el('i'); chip.style.background = p.col; li.append(chip, el('b', '', p.who + ' · ' + p.name + '형'), el('span', '', p.line)); rivals.append(li); }
    const guide = el('p', 'race-guide', matchMedia('(pointer: coarse)').matches ?
      '자동 가속 · 좌우로 조향 · 위로 부스트 · 아래로 제동' :
      '↑ 가속　↓ 제동　← → 조향　Space 부스트　Esc 멈춤');
    setup.append(top, guide, help, el('h3', '', '코스'), courses,
      el('h3', '', '이 코스의 과제'), el('p', 'muted', '달성하면 표시가 남아요. 보상은 없어요.'), todo,
      el('h3', '', '보강 소재'), el('p', 'muted', '도감에서 소재를 골라 차를 보강하세요. 재고는 그대로예요.'), tagged(el('div', 'race-slots'), 'slots'),
      el('h3', '', '강판 두께'), el('p', 'muted', '강한 강판은 얇게 써도 버텨요. 소재가 구간에 맞으면 얇게 가도 손상이 늘지 않아요.'), gauges, gaugeNote,
      el('h3', '', '경쟁 차 다섯 대'), el('p', 'muted', '앞선 순서대로예요. 추월해도 다시 붙을 수 있어요.'), rivals);
    const picker = tagged(el('section', 'race-picker'), 'picker'); picker.hidden = true; picker.setAttribute('aria-labelledby', 'race-picker-title');
    // 주행
    const run = tagged(el('section', 'race-run'), 'run'); run.hidden = true; run.setAttribute('aria-label', '주행');
    const hud = el('div', 'race-hud'), hudCar = tagged(el('img'), 'hud-car'), now = el('p', 'race-now'), gap = el('p', 'race-gap'), spd = el('p', 'race-spd'); hudCar.alt = '';
    const where = tagged(el('span', '', '출발 준비'), 'where'); where.setAttribute('role', 'status');
    now.append(tagged(el('b', '', '0:00.0'), 'clock'), where);
    gap.setAttribute('aria-hidden', 'true'); gap.append(tagged(el('b', '', '±0.0'), 'gap'), tagged(el('small', '', '금 페이스'), 'gap-of'));
    spd.setAttribute('aria-hidden', 'true'); spd.append(tagged(el('b', '', '0'), 'spd'), el('small', '', 'KM/H'), tagged(el('b', '', '1'), 'gear'));
    const pauseBtn = tagged(button('Ⅱ', 'secondary race-pause', () => pause(true)), 'pause'); pauseBtn.setAttribute('aria-label', '멈춤');
    hud.append(hudCar, now, gap, spd, pauseBtn);
    const bar = tagged(el('div', 'race-bar'), 'bar'); bar.setAttribute('aria-hidden', 'true'); for (let i = 0; i < 4; i++) bar.append(el('i'));
    const stage = tagged(el('div', 'race-stage'), 'stage'); stage.tabIndex = -1;
    cv = tagged(el('canvas'), 'cv'); cv.setAttribute('aria-label', '1인칭 콕핏에서 보는 도로. 좌우로 조향해 장애물을 피하고 앞차를 추월합니다.'); cv.setAttribute('role', 'img');
    circuit = createCircuit(cv, engine, {SEG, MAX, PZ, REC, ROAD, PERSONA});
    const cut = tagged(el('div', 'race-cutin'), 'cutin'), cutImg = tagged(el('img'), 'cut-img'), cutText = el('p'); cut.hidden = true; cut.setAttribute('role', 'status'); cutImg.alt = '';
    cutText.append(tagged(el('em'), 'cut-tag'), tagged(el('b'), 'cut-title'), tagged(el('span'), 'cut-line')); cut.append(cutImg, cutText);
    const rank = tagged(el('p', 'race-rank'), 'rank'), next = tagged(el('p', 'race-next'), 'next'), popN = tagged(el('p', 'race-pop'), 'pop'), count = tagged(el('p', 'race-count'), 'count'), ban = tagged(el('p', 'race-banner'), 'banner');
    rank.setAttribute('aria-hidden', 'true'); next.setAttribute('aria-hidden', 'true'); popN.setAttribute('aria-hidden', 'true'); popN.hidden = true; count.setAttribute('aria-live', 'assertive'); ban.hidden = true; ban.setAttribute('role', 'status');
    const paused = tagged(el('div', 'race-paused'), 'paused'); paused.hidden = true;
    paused.append(el('b', '', '멈춤'), tagged(button('계속 달리기', 'primary', () => pause(false)), 'resume'), button('처음부터', 'secondary', start), button('준비 화면으로', 'secondary', () => toSetup()));
    const turn = tagged(el('p', 'race-turn'), 'turn');
    stage.append(cv, cut, rank, next, popN, count, ban, turn, paused);
    { const dmg = tagged(el('p', 'race-dmg', '손상 없음'), 'dmg'); dmg.setAttribute('aria-hidden', 'true'); stage.append(dmg); }
    const pads = el('div', 'race-pads'), boostBtn = tagged(button('부스트', 'primary pad-boost', boost), 'boost');
    pads.append(boostBtn);
    run.append(hud, bar, stage, pads);
    // 성적서
    const result = tagged(el('section', 'race-result'), 'result'); result.hidden = true; result.setAttribute('aria-labelledby', 'race-sheet-title');
    const sheet = el('div', 'race-sheet'), sh = el('header'), st = tagged(el('b'), 'sheet-title'); st.id = 'race-sheet-title'; st.tabIndex = -1;
    sh.append(micro('ROAD TEST REPORT'), el('span', 'race-sheet-label', '주행 시험 성적서'), st);
    const time = el('div', 'race-time'); time.append(tagged(el('b'), 'total'), tagged(el('span'), 'detail'));
    const acts = el('div', 'race-acts');
    acts.append(tagged(button('다시 달리기', 'primary', start), 'again'), button('코스·소재 바꾸기', 'secondary', () => toSetup()), button('차 상세로', 'secondary', () => dialog.close()));
    const mis = tagged(el('ul', 'race-missions'), 'missions'); mis.setAttribute('aria-label', '이 코스의 과제');
    sheet.append(sh, tagged(el('div', 'race-medal'), 'medal'), time, tagged(el('ul', 'race-lines'), 'lines'), el('h4', 'race-sub', '과제'), mis, tagged(el('p', 'race-best'), 'best'), acts);
    result.append(sheet);
    dialog.replaceChildren(head, setup, go, picker, run, result);
    // 누르고 있는 동안 조향: 버튼·화면 반쪽 모두 손가락(pointerId)마다 방향을 기억한다.
    const hold = (node, dirOf) => {
      node.addEventListener('pointerdown', e => { e.preventDefault(); touches.set(e.pointerId, dirOf(e)); node.setPointerCapture?.(e.pointerId); if (node.tagName === 'BUTTON') node.classList.add('down'); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(ev, e => { touches.delete(e.pointerId); node.classList.remove('down'); });
      node.addEventListener('contextmenu', e => e.preventDefault());
    };
    {
      const zone = tagged(el('div', 'race-zone'), 'zone'), knob = el('i'), REACH = 52; let pid = null, ox = 0, oy = 0, flicked = false;
      zone.append(knob, el('span', '', '좌우 조향 · ↑ 부스트 · ↓ 제동'));
      zone.setAttribute('aria-label', '한 손 조작 영역: 좌우로 끌어 조향, 위로 튕겨 부스트, 아래로 당겨 제동');
      tz.reset = () => { pid = null; tz.on = tz.brake = false; tz.x = 0; zone.classList.remove('on'); knob.style.translate = ''; };
      const end = e => { if (e.pointerId === pid) tz.reset(); };
      zone.addEventListener('pointerdown', e => { e.preventDefault(); if (pid != null || state?.paused) return; pid = e.pointerId; ox = e.clientX; oy = e.clientY; flicked = false; tz.on = true; tz.x = 0; zone.classList.add('on'); try { zone.setPointerCapture(e.pointerId); } catch {} const r = zone.getBoundingClientRect(); knob.style.left = (e.clientX - r.left) + 'px'; knob.style.top = (e.clientY - r.top) + 'px'; });
      zone.addEventListener('pointermove', e => {
        if (e.pointerId !== pid) return;
        let dx = e.clientX - ox; if (Math.abs(dx) > REACH) { ox = e.clientX - Math.sign(dx) * REACH; dx = Math.sign(dx) * REACH; }      // 끝까지 끈 뒤 되돌리면 바로 반응하도록 기준점이 따라온다
        tz.x = Math.abs(dx) < 6 ? 0 : dx / REACH;
        const dy = e.clientY - oy; tz.brake = dy > 30; if (dy < -44 && !flicked) { flicked = true; boost(); } else if (dy > -14) flicked = false;
        knob.style.translate = Math.round(dx) + 'px ' + Math.round(clamp(dy, -44, 44)) + 'px';
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(ev, end);
      zone.addEventListener('contextmenu', e => e.preventDefault());
      pads.append(zone);
    }
    pads.addEventListener('pointerdown', () => { manual = false; }, true); cv.addEventListener('pointerdown', () => { manual = false; }, true);
    hold(cv, e => { const r = cv.getBoundingClientRect(); return e.clientX - r.left < r.width / 2 ? -1 : 1; });
    built = true;
  }
  const running = () => !!state && state.phase !== 'done' && dialog.dataset.pane === 'run';
  const KEYMAP = {ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowDown: 'brake', s: 'brake', S: 'brake', ArrowUp: 'gas', w: 'gas', W: 'gas'};
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' && picking) { e.preventDefault(); closePicker(); return; }
    if (!running()) return;
    if (KEYMAP[e.key]) { e.preventDefault(); keys[KEYMAP[e.key]] = true; manual = true; }
    else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (!e.repeat) boost(); }
    else if (['Escape', 'p', 'P'].includes(e.key)) { e.preventDefault(); pause(!state.paused); }
  });
  dialog.addEventListener('keyup', e => { if (KEYMAP[e.key]) keys[KEYMAP[e.key]] = false; });
  // Esc가 창을 닫으려 할 때: 소재 창이 열려 있으면 그것만 닫고, 달리는 중이면 닫지 않고 멈춘다.
  dialog.addEventListener('cancel', e => { if (picking) { e.preventDefault(); closePicker(); } else if (running()) { e.preventDefault(); if (!state.paused) pause(true); } });
  dialog.addEventListener('close', () => {
    cancelAnimationFrame(raf); motor.stop(); resetControls(); state = null; picking = '';
    const closed = carKey; carKey = '';
    if (built) { $('picker').hidden = true; $('setup').inert = false; }
    onDismiss(closed);
  });
  window.addEventListener('resize', () => { if (built && dialog.open && dialog.dataset.pane === 'run') fit(); });
  window.addEventListener('blur', resetControls);
  document.addEventListener('visibilitychange', () => { if (document.hidden && running() && !state.paused) pause(true); });

  raceProbe.state = () => state && {course: COURSE.key, car: state.car.key, phase: state.phase, paused: state.paused, time: state.time, idx: Math.floor((state.pos + PZ) / SEG), goal: GOAL, x: state.x, speed: state.speed / MAX, kmh: state.kmh, gear: state.gear, rpm: state.rpm, peak: state.peak,
    gauge: state.gauge, rank: state.rank, next: state.nextText, rivals: state.traffic.filter(c => c.rival).map(c => c.gone ? 0 : c.rank), passes: state.passes, hits: state.hits, boosts: state.boosts, tiers: SECS.map(sec => state.verdict[sec.key].tier), results: state.results.map(r => r.tier), bot: state.bot,
    thick: state.gauge2.key, dmgK: state.dmgK, missions: state.missions || null, rivalV: state.traffic.filter(c => c.rival).map(c => +(c.v / MAX).toFixed(4)), fight: state.traffic.filter(c => c.rival).map(c => Math.ceil((c.fightT || 0) * 100) / 100), fin: state.traffic.filter(c => c.rival).map(c => +(c.fin || 0).toFixed(1)), damage: state.damage, wall: state.wall, wallBoost: state.wallBoost, apexT: state.apexT, dryT: state.dryT, ridges: [state.ridgeClean, state.ridgeHits], braking: !!state.braking, size: [W, H]};
  // 시험용: 지금 코스의 벽·턱·마른 줄 자리(구간 번호)와, 차를 정해진 자리·상태에 놓기(규칙 하나씩 따로 확인하려고). 놓은 판은 자동 조향처럼 저장하지 않는다.
  raceProbe.course = () => state && {wall: WALL, lanes: LANES, ridges: SEGS.filter(sg => sg.ridge).map(sg => [sg.i, sg.ridge.gap]), dry: SEGS.filter(sg => sg.dry != null && sg.i % 20 === 0).map(sg => [sg.i, sg.dry])};
  raceProbe.put = ({idx, x, speed, gauge, boostT, damage} = {}) => {
    if (!state) return null;
    state.bot = true; state.hold = true;                                   // hold: 조향·부스트 없이 곧게 가속만 한다
    if (idx != null) { state.pos = idx * SEG - PZ; state.lastIdx = idx; }
    if (x != null) { state.x = x; state.vx = 0; }
    if (speed != null) state.speed = speed * MAX;
    if (gauge != null) state.gauge = gauge;
    if (boostT != null) state.boostT = boostT;
    if (damage != null) state.damage = damage;
    return raceProbe.state();
  };
  raceProbe.seed = (n = 0) => { SEED = Number.isInteger(n) && n >= 0 ? n : 0; return SEED; };      // 다음 출발부터 적용
  raceProbe.advance = (sec = 1, {auto = false, mode = ''} = {}) => {
    if (!state) return null;
    if (auto) state.bot = true;
    if (mode === 'careful' || mode === 'reckless') botMode = mode;
    if (state.paused) { state.paused = false; $('paused').hidden = true; raf = requestAnimationFrame(loop); }
    for (let i = 0; i < sec * 60 && state && state.phase !== 'done'; i++) step(1 / 60);
    if (state && state.phase !== 'done') draw();
    return raceProbe.state();
  };

  return {
    // 보유한 차만 연다. 열면 준비 화면부터.
    open(key) {
      if (!data.cars.some(c => c.key === key)) return false;
      if (!built) build();
      carKey = key; state = null;
      renderSetup(); showPane('setup');
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = $('setup').scrollTop = 0;
      $('title').focus({preventScroll: true});
      return true;
    },
    close() { if (dialog.open) dialog.close(); },
    isOpen: () => dialog.open
  };
}
