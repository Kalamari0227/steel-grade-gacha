import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createEngine} from '../src/engine.mjs';

// 확장 A(주행 시험장, 관문 4): 차 상세의 입구, 준비 화면(코스·가진 소재만), 주행 조작·멈춤, 성적서와 기록, 본편 세이브 불변, 넘침.
// 저장은 미리 심는다(stage2.spec.mjs와 같은 방식). 주행은 race.mjs가 내보내는 시험용 손잡이(raceProbe)로 고정 간격만큼 앞으로 돌린다.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const key='sgg_game_save_v1', raceKey='sgg_game_race_v2', oldRaceKey='sgg_game_race_v1';   // 2판: 기록은 새 칸에. 옛 칸은 그대로 둔다
const fresh=createEngine({storage:{getItem:()=>null,setItem(){}}}).state();
const data=JSON.parse(await fs.readFile(path.join(root,'public/data.json'),'utf8'));
const CARS=data.cars;
const OWNED=['ga-270C','poo-PHS','ssial-270D'];
const state=(extra={})=>({...fresh,owned:Object.fromEntries(OWNED.map(id=>[id,true])),cars:CARS.slice(0,2).map((c,i)=>({k:c.key,at:1700000000000+i*3600000})),...extra});
async function open(page,{seed=state(),motion='reduce',fixed=false}={}){
  if(fixed) await fixedClock(page);
  await page.emulateMedia({reducedMotion:motion});
  if(seed) await page.addInitScript(({key,raw})=>{if(sessionStorage.getItem('race-seeded'))return;sessionStorage.setItem('race-seeded','1');localStorage.setItem(key,raw);},{key,raw:JSON.stringify(seed)});
  await page.goto('/#garage');
  await expect(page.locator('main h1')).toBeVisible();
}
const card=(page,k)=>page.locator(`.garage-card[data-car-key="${k}"]`);
const race=page=>page.locator('#race-dialog');
const r=(page,id)=>page.locator(`#race-dialog [data-r="${id}"]`);
const probe=(page,fn,...args)=>page.evaluate(async({fn,args})=>{const m=await import(new URL('./race.mjs',document.baseURI).href);return m.raceProbe[fn](...args);},{fn,args});
// These cases compare observations across several browser round trips. Advance only
// through the probe, so an intervening animation frame cannot move a rival or the car.
async function fixedClock(page) {
  const time = Date.UTC(2026, 11, 13, 3);
  await page.clock.install({time});
  await page.clock.pauseAt(time + 1000);
}
const stored=(page,k)=>page.evaluate(k=>localStorage.getItem(k),k);
async function toSetup(page,k=CARS[0].key){
  await card(page,k).click();
  await page.locator('#car-race').click();
  await expect(race(page)).toHaveAttribute('data-pane','setup');
  await expect(r(page,'title')).toBeFocused();
}
const overflow=page=>page.evaluate(()=>{const d=document.querySelector('#race-dialog');return Math.max(document.documentElement.scrollWidth-innerWidth,d.scrollWidth-d.clientWidth,...[...d.querySelectorAll('section:not([hidden])')].map(s=>s.scrollWidth-s.clientWidth));});

test('entry: only owned cars offer the test drive; the race code loads on first use; opening writes nothing',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const asked=[];page.on('request',q=>{if(/race\.mjs/.test(q.url()))asked.push(q.url());});
  await open(page);
  const before=await stored(page,key);
  await expect(card(page,CARS[0].key).locator('.garage-medals .race-mark')).toHaveCount(4);
  await expect(card(page,CARS[0].key).locator('.race-mark[data-medal="none"]')).toHaveCount(4);
  await expect(card(page,CARS[0].key)).toHaveAttribute('aria-label',CARS[0].tag+' 자세히 보기');
  await expect(card(page,CARS[5].key).locator('.garage-medals')).toHaveCount(0);
  await card(page,CARS[5].key).click();
  await expect(page.locator('#car-dialog')).toContainText('미보유');
  await expect(page.locator('#car-race')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await card(page,CARS[0].key).click();
  await expect(page.locator('.car-race-record')).toContainText('아직 기록이 없어요');
  await expect(page.locator('#car-dialog .primary')).toHaveCount(1);
  expect(asked).toEqual([]);
  await page.locator('#car-race').click();
  await expect(race(page)).toHaveAttribute('data-pane','setup');
  expect(asked.length).toBe(1);
  await expect(r(page,'title')).toHaveText(CARS[0].tag+' · '+CARS[0].body);
  await expect(r(page,'title')).toBeFocused();
  await expect(race(page).locator('.race-course')).toHaveCount(4);
  await expect(race(page).locator('.race-course[aria-checked="true"]')).toHaveAttribute('data-course','base');
  await expect(race(page).locator('.race-slot')).toHaveCount(3);
  expect(await stored(page,key)).toBe(before);
  expect(await stored(page,raceKey)).toBeNull();
  expect(errors).toEqual([]);
});

test('setup: courses change what each slot covers; the picker offers only discovered materials; focus returns to the slot',async({page})=>{
  await open(page);await toSetup(page);
  await expect(race(page).locator('.race-slot').nth(0)).toContainText('우박 구간 · 염수 눈길');
  await race(page).locator('.race-course[data-course="oval"]').click();
  await expect(race(page).locator('.race-course[data-course="oval"]')).toHaveAttribute('aria-checked','true');
  await expect(race(page).locator('.race-course[data-course="oval"]')).toBeFocused();
  await expect(race(page).locator('.race-slot').nth(0)).toContainText('염수 눈길');
  await expect(race(page).locator('.race-slot').nth(1)).toContainText('비틀림 굽잇길');
  await expect(race(page).locator('.race-slot').nth(2)).toContainText('고속 주회로 · 염수 눈길 · 급경사 언덕');
  await race(page).locator('.race-course[data-course="base"]').click();
  await r(page,'pick-frame').click();
  const picker=r(page,'picker');
  await expect(picker.locator('h3')).toBeFocused();
  await expect(picker.locator('h3')).toHaveText('프레임 칸에 꽂을 소재');
  await expect(picker.locator('.race-tile')).toHaveCount(44);                       // 선행개발 QP는 개발 전이라 없다
  await expect(picker.locator('.race-tile:not(.locked)')).toHaveCount(OWNED.length);
  await expect(picker.locator('.race-tile.locked').first()).toHaveAttribute('aria-disabled','true');
  expect((await picker.locator('.race-tile.locked').allTextContents()).every(t=>t==='?미발견')).toBe(true);
  await picker.locator('.race-tile.locked').first().click({force:true});                       // 못 가진 소재는 눌러도 그대로
  await expect(picker).toBeVisible();
  await page.keyboard.press('Escape');                                               // Esc는 소재 창만 닫는다
  await expect(picker).toBeHidden();await expect(race(page)).toHaveAttribute('open','');
  await expect(r(page,'pick-frame')).toBeFocused();
  await r(page,'pick-frame').click();
  await picker.locator('.race-tile[data-card="poo-PHS"]').click();
  await expect(picker).toBeHidden();
  await expect(race(page).locator('.race-slot').nth(1)).toContainText('프레임 칸 · 포오 PHS');
  await expect(r(page,'pick-frame')).toBeFocused();
  await expect(r(page,'pick-frame')).toHaveText('바꾸기');
  await r(page,'pick-frame').click();
  await expect(picker.locator('.race-tile.on')).toHaveAttribute('data-card','poo-PHS');
  await picker.getByRole('button',{name:'표준 강판으로 (꽂지 않음)'}).click();
  await expect(race(page).locator('.race-slot').nth(1)).toContainText('프레임 칸 · 표준 강판');
  expect(await stored(page,raceKey)).toBeNull();
});

test('run: keys steer, boost and pause; Escape and a hidden tab pause instead of closing; a finished run writes only the race record',async({page})=>{
  test.setTimeout(120000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await open(page,{fixed:true});await toSetup(page);
  const before=await stored(page,key);
  for(const [slot,id] of [['body','ga-270C'],['frame','poo-PHS'],['chassis','poo-PHS']]){await r(page,'pick-'+slot).click();await r(page,'picker').locator(`.race-tile[data-card="${id}"]`).click();}
  await r(page,'start').click();
  await expect(race(page)).toHaveAttribute('data-pane','run');
  await expect(race(page).locator('.dialog-head')).toBeHidden();
  await expect(r(page,'stage')).toBeFocused();
  let s=await probe(page,'advance',3.2);
  expect([s.phase,s.course,s.car,s.bot]).toEqual(['go','base',CARS[0].key,false]);
  expect(s.tiers).toEqual([1,2,2,2]);                                                // 우박 통함, 염수·충돌 벽·요철 최적
  // 2판: 키보드는 ↑(또는 W)를 누르는 동안만 가속한다. 누르지 않으면 서 있고, ↑는 부스트가 아니다.
  expect(s.speed).toBe(0);expect(s.size[0]).toBeGreaterThanOrEqual(200);
  s=await probe(page,'advance',1.5);
  expect(s.speed).toBe(0);
  await expect(r(page,'pop')).toHaveText('↑ 또는 W를 눌러 가속');
  await page.keyboard.down('ArrowUp');s=await probe(page,'advance',1.5);
  expect(s.speed).toBeGreaterThan(0.3);expect(s.boosts).toBe(0);
  await page.keyboard.down('ArrowDown');const fast=s.speed;s=await probe(page,'advance',0.4);await page.keyboard.up('ArrowDown');   // ↓는 브레이크
  expect(s.braking).toBe(true);expect(s.speed).toBeLessThan(fast);
  s=await probe(page,'advance',1);expect(s.braking).toBe(false);
  await page.keyboard.down('ArrowLeft');s=await probe(page,'advance',0.6);await page.keyboard.up('ArrowLeft');
  expect(s.x).toBeLessThan(-0.2);
  await page.keyboard.down('d');s=await probe(page,'advance',1.2);await page.keyboard.up('d');
  expect(s.x).toBeGreaterThan(0);
  await page.keyboard.press(' ');
  expect((await probe(page,'state')).boosts).toBe(1);
  await page.keyboard.press(' ');                                                     // 게이지가 없으면 더 쓰지 못한다
  expect((await probe(page,'state')).boosts).toBe(1);
  await page.keyboard.press('Escape');
  await expect(r(page,'paused')).toBeVisible();await expect(race(page)).toHaveAttribute('open','');
  await expect(r(page,'resume')).toBeFocused();
  expect((await probe(page,'state')).paused).toBe(true);
  await r(page,'resume').click();
  await expect(r(page,'paused')).toBeHidden();
  await page.keyboard.up('ArrowUp');s=await probe(page,'advance',3);const coasting=s.speed;       // 멈춤이 키를 풀었다: 부스트가 끝난 뒤에는 가속을 떼면 서서히 느려진다
  s=await probe(page,'advance',1);expect(s.speed).toBeLessThan(coasting);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;});
  await expect(r(page,'paused')).toBeVisible();
  await page.keyboard.down('w');                                                      // 멈춤이 키를 풀었으니 가속을 다시 누른다
  s=await probe(page,'advance',900);                                                  // 조향 없이 끝까지(길 밖으로 밀려 느리다)
  expect(s.phase).toBe('done');
  await expect(race(page)).toHaveAttribute('data-pane','result');
  await expect(r(page,'sheet-title')).toBeFocused();
  await expect(r(page,'sheet-title')).toHaveText('기본 시험로 · '+CARS[0].tag+' · '+CARS[0].body);
  await expect(r(page,'lines').locator('li')).toHaveCount(4);
  expect(await r(page,'lines').locator('li i').allTextContents()).toEqual(['통함','최적','최적','최적']);
  await expect(r(page,'medal')).toContainText('소재 7/8');
  await expect(r(page,'best')).toHaveText('이 차로 이 코스를 달린 첫 기록입니다.');
  const rec=JSON.parse(await stored(page,raceKey));
  expect(Object.keys(rec.best)).toEqual([CARS[0].key+':base']);
  expect(rec.best[CARS[0].key+':base'].t).toBeGreaterThan(60);
  expect(rec.best[CARS[0].key+':base'].ghost.length).toBeGreaterThan(200);
  expect(await stored(page,key)).toBe(before);                                        // 본편 세이브는 바이트까지 그대로
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('sgg_game_')).sort())).toEqual([raceKey,key].sort());
  // 다시 달려 더 느리면 기록은 그대로다
  await r(page,'again').click();
  await probe(page,'advance',3.2);await page.keyboard.down('w');await probe(page,'advance',40);await page.keyboard.up('w');   // 중간에 가속을 떼어 더 느린 판
  await probe(page,'advance',20);await page.keyboard.down('w');await probe(page,'advance',1200);await page.keyboard.up('w');
  await expect(r(page,'best')).toContainText('이 차의 이 코스 최고 기록');
  expect(JSON.parse(await stored(page,raceKey)).best[CARS[0].key+':base'].t).toBe(rec.best[CARS[0].key+':base'].t);
  // 닫으면 차 상세로: 기록 줄과 초점, 뒤로 가기, 차고 선반의 메달
  await race(page).getByRole('button',{name:'차 상세로'}).click();
  await expect(race(page)).not.toHaveAttribute('open','');
  await expect(page.locator('#car-dialog')).toHaveAttribute('open','');
  await expect(page.locator('#car-race')).toBeFocused();
  await expect(page.locator('.car-race-record')).toContainText('가장 빠른 기록');
  await page.locator('#car-race').click();
  await expect(race(page)).toHaveAttribute('data-pane','setup');
  await expect(race(page).locator('.race-course[data-course="base"] .race-mark')).not.toHaveAttribute('data-medal','none');
  await page.goBack();
  await expect(race(page)).not.toHaveAttribute('open','');
  await expect(page.locator('#car-dialog')).toHaveAttribute('open','');
  await page.goBack();
  await expect(page.locator('#car-dialog')).not.toHaveAttribute('open','');
  await expect(card(page,CARS[0].key).locator('.race-mark[data-medal="none"]')).toHaveCount(3);
  await expect(card(page,CARS[0].key)).toHaveAttribute('aria-label',/시험 주행 메달/);
  expect(await stored(page,key)).toBe(before);
  expect(errors).toEqual([]);
});

test('an automatic test drive is never saved, and the best picks win the base course',async({page})=>{
  test.setTimeout(90000);
  await open(page,{fixed:true});await toSetup(page,CARS[1].key);
  for(const [slot,id] of [['body','ga-270C'],['frame','poo-PHS'],['chassis','poo-PHS']]){await r(page,'pick-'+slot).click();await r(page,'picker').locator(`.race-tile[data-card="${id}"]`).click();}
  await r(page,'start').click();
  await probe(page,'advance',3.2);
  const mid=await probe(page,'advance',30,{auto:true});
  expect(mid.bot).toBe(true);expect(mid.speed).toBeGreaterThan(0.3);
  expect((await probe(page,'advance',300,{auto:true})).phase).toBe('done');
  await expect(race(page)).toHaveAttribute('data-pane','result');
  await expect(r(page,'best')).toHaveText('자동 조향 기록은 저장하지 않습니다.');
  const total=await r(page,'total').textContent(), [m,sec]=total.split(':');
  expect(Number(m)*60+Number(sec)).toBeLessThan(73);
  expect(await stored(page,raceKey)).toBeNull();
});

test('rank display: only rivals carry a rank, the gap to the next rival is shown, and passing rivals raises the rank',async({page})=>{
  test.setTimeout(90000);
  await open(page,{fixed:true});await toSetup(page,CARS[1].key);
  for(const [slot,id] of [['body','ga-270C'],['frame','poo-PHS'],['chassis','poo-PHS']]){await r(page,'pick-'+slot).click();await r(page,'picker').locator(`.race-tile[data-card="${id}"]`).click();}
  await r(page,'start').click();
  await expect(r(page,'next')).toHaveAttribute('aria-hidden','true');
  await expect(r(page,'next')).toHaveText('');
  const first=await probe(page,'advance',3.6);
  expect(first.rank).toBe(6);expect(first.rivals).toEqual([5,4,3,2,1]);
  expect(first.next).toMatch(/^5위 차까지 \d+m$/);
  await expect(r(page,'next')).toHaveText(first.next);
  await expect(r(page,'rank')).toHaveText('6위/6');
  let seen=6;
  for(let i=0;i<40&&seen>1;i++){const st=await probe(page,'advance',2,{auto:true});if(st.phase!=='go')break;expect(st.rank).toBeLessThanOrEqual(seen);seen=st.rank;expect(st.rivals.filter(n=>n>0&&n<st.rank).length).toBe(st.rank-1);expect(st.next).toMatch(st.rank===1?/^선두$/:new RegExp('^'+(st.rank-1)+'위 차(까지 \\d+m| 도착)$'));}
  expect(seen).toBe(1);
  await expect(r(page,'next')).toHaveText('선두');
  await expect(r(page,'rank')).toHaveText('1위/6');
  expect(await stored(page,raceKey)).toBeNull();
});

// ── 2판(2026-11-29) 규칙·조작 ──
test('second edition rules: the careful automatic run saves a boost for the wall and takes less damage than the reckless one',async({page})=>{
  test.setTimeout(120000);
  await open(page,{fixed:true});await toSetup(page,CARS[1].key);                                  // 소재는 표준 강판(세 칸 모두 보통)
  await r(page,'start').click();
  await expect(r(page,'dmg')).toHaveText('손상 없음');
  await probe(page,'advance',3.2);
  const careful=await probe(page,'advance',400,{auto:true,mode:'careful'});
  expect(careful.phase).toBe('done');expect(careful.tiers).toEqual([0,0,0,0]);
  expect([careful.wall,careful.wallBoost]).toEqual(['ok',true]);                     // 보통 소재: 부스트를 켜고 들어가 뚫었다
  expect(careful.ridges[0]).toBeGreaterThan(careful.ridges[1]);                      // 턱은 끊긴 곳으로 더 많이
  expect(careful.dryT).toBeGreaterThan(5);expect(careful.apexT).toBeGreaterThan(3);
  await expect(r(page,'detail')).toContainText('손상 '+Math.round(careful.damage*10)/10+'(최고 속도 −'+Math.round(careful.damage)+'%)');
  await expect(r(page,'lines').locator('.did').nth(2)).toHaveText('부스트로 뚫었지만 앞이 찌그러졌어요.');
  await r(page,'again').click();
  await probe(page,'advance',3.2);
  const reckless=await probe(page,'advance',400,{auto:true,mode:'reckless'});
  expect(reckless.phase).toBe('done');
  expect(reckless.damage).toBeGreaterThan(careful.damage);
  expect(reckless.damage).toBeLessThanOrEqual(10);
  expect(reckless.ridges[1]).toBeGreaterThan(careful.ridges[1]);
  expect(await stored(page,raceKey)).toBeNull();                                     // 자동 조향은 저장하지 않는다
});

test('second edition rules one by one: wall with and without boost, ridge gap, dry line, damage caps top speed',async({page})=>{
  test.setTimeout(60000);
  await open(page,{fixed:true});await toSetup(page,CARS[1].key);                                  // 표준 강판(보통)
  await r(page,'start').click();
  await probe(page,'advance',3.2);
  const co=await probe(page,'course');
  expect(co.wall).toBeGreaterThan(0);expect(co.ridges.length).toBeGreaterThan(8);expect(co.dry.length).toBeGreaterThan(20);
  // 벽: 부스트 없이 받으면 거의 멈추고 손상 3
  await probe(page,'put',{idx:co.wall-30,x:0,speed:0.9,gauge:0,boostT:0,damage:0});
  let s=await probe(page,'advance',0.8);
  expect([s.wall,s.wallBoost,s.damage]).toEqual(['fair',false,3]);expect(s.speed).toBeLessThan(0.35);
  await expect(r(page,'dmg')).toHaveText('손상 3 · 최고 속도 −3%');
  // 벽: 부스트를 켜고 들어가면 뚫고 손상 1
  await r(page,'pause').click();await race(page).getByRole('button',{name:'처음부터'}).click();
  await probe(page,'advance',3.2);
  await probe(page,'put',{idx:co.wall-30,x:0,speed:0.9,gauge:0,boostT:2,damage:0});
  s=await probe(page,'advance',0.8);
  expect([s.wall,s.wallBoost,s.damage]).toEqual(['ok',true,1]);expect(s.speed).toBeGreaterThan(0.5);
  // 턱: 끊긴 곳은 그대로, 다른 차선은 느려지고 손상 0.25
  await r(page,'pause').click();await race(page).getByRole('button',{name:'처음부터'}).click();
  await probe(page,'advance',3.2);
  const [ri,gap]=co.ridges[0], other=(gap+1)%3;
  await probe(page,'put',{idx:ri-20,x:co.lanes[gap],speed:0.8,damage:0});
  s=await probe(page,'advance',0.6);
  expect(s.ridges).toEqual([1,0]);expect(s.damage).toBe(0);
  const [ri2]=co.ridges.find(([i,g2])=>i>s.idx+10&&g2!==other)||co.ridges[1];
  await probe(page,'put',{idx:ri2-20,x:co.lanes[other],speed:0.8,damage:0});
  const fast=(await probe(page,'state')).speed;
  s=await probe(page,'advance',0.6);
  expect(s.ridges[1]).toBe(1);expect(s.damage).toBe(0.25);expect(s.speed).toBeLessThan(fast);
  // 마른 줄 위에서는 시간이 쌓인다
  const [di,dx]=co.dry.find(([i])=>co.dry.some(([j,x2])=>j===i+40&&x2===co.dry.find(([k])=>k===i)[1]));
  await probe(page,'put',{idx:di,x:dx,speed:0.7});
  const d0=(await probe(page,'state')).dryT;
  s=await probe(page,'advance',0.2);                                                   // 조향 없이 굽은 길에 밀리기 전의 짧은 동안
  expect(s.dryT-d0).toBeGreaterThan(0.15);
  await probe(page,'put',{idx:di,x:dx>0?dx-0.62:dx+0.62,speed:0.7});                   // 줄 밖(옆 차선)에서는 쌓이지 않는다
  const d1=(await probe(page,'state')).dryT;
  s=await probe(page,'advance',0.2);
  expect(s.dryT).toBe(d1);
  // 손상 10이면 최고 속도가 10% 깎인다(출발 직선)
  await r(page,'pause').click();await race(page).getByRole('button',{name:'처음부터'}).click();
  await probe(page,'advance',3.2);
  await probe(page,'put',{idx:20,x:0,speed:0,gauge:0,damage:10});
  s=await probe(page,'advance',1.4);
  expect(s.speed).toBeGreaterThan(0.2);expect(s.speed).toBeLessThanOrEqual(0.9+1e-6);
  await probe(page,'put',{idx:20,x:0,speed:1.2,gauge:0,damage:10});
  s=await probe(page,'advance',0.8);
  expect(s.speed).toBeLessThanOrEqual(0.9+1e-6);
  expect(await stored(page,raceKey)).toBeNull();
});

test('one thumb: dragging the pad steers by how far it is dragged, a flick up boosts, pulling down brakes and releasing resumes auto-throttle',async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width:390,height:844});
  await open(page,{fixed:true});await toSetup(page);
  await r(page,'start').click();
  await expect(race(page).locator('.race-pads button:visible')).toHaveCount(1);       // 버튼은 부스트 하나. 브레이크 버튼은 없다
  const zone=r(page,'zone'), box=await zone.boundingBox(), cx=box.x+box.width/2, cy=box.y+box.height/2;
  const fire=(type,x,y)=>zone.evaluate((n,{type,x,y})=>n.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:5,clientX:x,clientY:y})),{type,x,y});
  await probe(page,'advance',3.2);
  await fire('pointerdown',cx,cy);
  let s=await probe(page,'advance',3);
  expect(s.speed).toBeGreaterThan(0.5);expect(Math.abs(s.x)).toBeLessThan(0.3);        // 손을 대기만 하면 알아서 가속하고 곧게 간다
  await fire('pointermove',cx+20,cy);const a=(await probe(page,'advance',0.5)).x;
  await fire('pointermove',cx,cy);await probe(page,'advance',0.3);const mid=(await probe(page,'state')).x;
  await fire('pointermove',cx+52,cy);const b=(await probe(page,'advance',0.5)).x-mid;
  expect(a).toBeGreaterThan(0.05);expect(b).toBeGreaterThan(a*1.5);                    // 많이 끌수록 많이 꺾인다
  await fire('pointermove',cx-60,cy);s=await probe(page,'advance',1.2);
  expect(s.x).toBeLessThan(mid);
  await fire('pointerup',cx,cy);
  // Isolate the flick from the first obstacles. A collision correctly consumes boost charge.
  await r(page,'pause').click();
  await race(page).getByRole('button',{name:'처음부터'}).click();
  await probe(page,'advance',3.2);
  await fire('pointerdown',cx,cy);
  s=await probe(page,'advance',1.5);
  expect(s.gauge).toBeGreaterThanOrEqual(1);
  const before=s.boosts;
  await fire('pointermove',cx-60,cy-60);s=await probe(page,'advance',0.1);
  expect(s.boosts).toBe(before+1);                                                     // 위로 튕기면 부스트
  await fire('pointermove',cx-60,cy-70);expect((await probe(page,'advance',0.1)).boosts).toBe(before+1);   // 한 번 튕기면 한 번만
  const fast=await probe(page,'state');
  await fire('pointermove',cx,cy+42);
  const slow=await probe(page,'advance',.25);
  expect(slow.braking).toBe(true);expect(slow.speed).toBeLessThan(fast.speed);
  await fire('pointerup',cx,cy);
  expect((await probe(page,'advance',.25)).speed).toBeGreaterThan(slow.speed);
  await expect(zone).toHaveClass('race-zone');
  expect((await probe(page,'state')).braking).toBe(false);
});

test('first edition records in the old slot are left alone and not shown',async({page})=>{
  const old=JSON.stringify({v:1,best:{[CARS[0].key+':base']:{t:66,ghost:[[0,0],[10,0]]}}});
  await page.addInitScript(({k,raw})=>{if(!sessionStorage.getItem('old-seeded')){sessionStorage.setItem('old-seeded','1');localStorage.setItem(k,raw);}},{k:oldRaceKey,raw:old});
  await open(page);
  await expect(card(page,CARS[0].key).locator('.race-mark[data-medal="none"]')).toHaveCount(4);
  await toSetup(page);
  await expect(race(page).locator('.race-course[data-course="base"] .race-rec')).toContainText('기록 없음');
  expect(await stored(page,oldRaceKey)).toBe(old);
  expect(await stored(page,raceKey)).toBeNull();
});

// ── 5단계(2026-12-01): 살아 있는 경쟁 차와 코스별 과제 ──
test('live rivals: each has its own pace, slows in bends, and chases for a while after being passed',async({page})=>{
  test.setTimeout(90000);
  await open(page,{fixed:true});await toSetup(page,CARS[1].key);
  await expect(race(page).locator('.race-rivals li')).toHaveCount(5);
  await expect(race(page).locator('.race-rivals li').first()).toContainText('노랑 세단 · 공격형');
  await expect(race(page).locator('.race-rivals li').last()).toContainText('파랑 세단 · 초보형');
  await r(page,'start').click();
  let s=await probe(page,'advance',3.4);
  expect(s.rivalV.length).toBe(5);
  expect(new Set(s.rivalV).size).toBe(5);                                            // 다섯 대의 속도가 모두 다르다
  const lo=[9,9,9,9,9], hi=[0,0,0,0,0], calm=[0,0,0,0,0], bend=[9,9,9,9,9];let chased=false, best=6;
  for(let i=0;i<120;i++){
    s=await probe(page,'advance',0.5,{auto:true});if(s.phase!=='go')break;
    s.rivalV.forEach((v,k)=>{if(v>0){lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);if(s.fight[k]===0){calm[k]=Math.max(calm[k],v);if(s.rivals[k]>0&&s.rivals[k]<s.rank)bend[k]=Math.min(bend[k],v);}}});      // bend: 내 앞에서 제 속도로 달릴 때의 가장 느린 속도(내 뒤에 붙어 내 속도에 맞춘 때는 뺀다)
    if(s.rank<best){best=s.rank;if(s.fight.some(f=>f>5))chased=true;}                // 방금 추월한 차가 따라붙기 시작한다(6초)
    expect(s.rivals.filter(n=>n>0&&n<s.rank).length).toBe(s.rank-1);                 // 순위는 늘 내 앞의 경쟁 차 수 + 1
  }
  for(let k=0;k<5;k++) expect(hi[k]-lo[k]).toBeGreaterThan(0.005);                    // 일정한 속도로 달리는 차는 없다
  expect(Math.max(...calm)).toBe(calm[3]);                                           // 따라붙는 중이 아닐 때, 곧은 길에서는 직선형(보라)이 가장 빠르다
  expect(bend[3]/calm[3]).toBeLessThan(bend[1]/calm[1]);                                     // 굽은 길에서 직선형이 코너형보다 많이 줄인다
  expect(best).toBeLessThan(6);expect(chased).toBe(true);
  expect(await stored(page,raceKey)).toBeNull();
});

test('course missions: three per course on the setup screen, marked on the report, stored with the record and shown again',async({page})=>{
  test.setTimeout(120000);
  await open(page,{fixed:true});await toSetup(page);
  await expect(r(page,'todo').locator('li')).toHaveCount(3);
  expect(await r(page,'todo').locator('li span').allTextContents()).toEqual(['3위 안으로 도착','손상 3 이하로 도착','시험 벽을 뚫고 지나가기']);
  await expect(race(page).locator('.race-stars i')).toHaveCount(12);
  await expect(race(page).locator('.race-stars i.on')).toHaveCount(0);
  await race(page).locator('.race-course[data-course="oval"]').click();
  expect(await r(page,'todo').locator('li span').allTextContents()).toEqual(['3위 안으로 도착','고속 주회로에서 앞차 뒤에 4초 넘게 붙기','안쪽 라인을 8초 넘게 타기']);
  await race(page).locator('.race-course[data-course="base"]').click();
  for(const [slot,id] of [['body','ga-270C'],['frame','poo-PHS'],['chassis','poo-PHS']]){await r(page,'pick-'+slot).click();await r(page,'picker').locator(`.race-tile[data-card="${id}"]`).click();}
  // 자동 조향: 성적서에는 나오지만 저장하지 않는다
  await r(page,'start').click();await probe(page,'advance',3.2);
  let s=await probe(page,'advance',400,{auto:true});
  expect(s.phase).toBe('done');expect(s.missions.length).toBe(3);
  await expect(r(page,'missions').locator('li')).toHaveCount(3);
  expect(await r(page,'missions').locator('li i').allTextContents()).toEqual(s.missions.map(ok=>ok?'✓':'–'));
  expect(await stored(page,raceKey)).toBeNull();
  // 사람이 달린 판(가속만 누르고 조향 없이): 달성한 과제가 기록 줄에 쌓이고 준비 화면에 다시 보인다
  await r(page,'again').click();await probe(page,'advance',3.2);
  await page.keyboard.down('w');s=await probe(page,'advance',900);await page.keyboard.up('w');
  expect(s.phase).toBe('done');expect(s.bot).toBe(false);
  const bits=s.missions.reduce((a,ok,i)=>a|(ok?1<<i:0),0), row=JSON.parse(await stored(page,raceKey)).best[CARS[0].key+':base'];
  expect(row.m||0).toBe(bits);
  expect(s.missions[2]).toBe(true);                                                  // 범퍼 빔 소재(최적)라 벽은 그냥 뚫는다
  expect(await r(page,'missions').locator('li b').allTextContents()).toEqual(s.missions.map(ok=>ok?'새로 달성':''));
  await race(page).getByRole('button',{name:'코스·소재 바꾸기'}).click();
  await expect(race(page).locator('.race-course[data-course="base"] .race-stars i.on')).toHaveCount(s.missions.filter(Boolean).length);
  await expect(r(page,'todo').locator('li.on')).toHaveCount(s.missions.filter(Boolean).length);
  await expect(race(page).locator('.race-course[data-course="oval"] .race-stars i.on')).toHaveCount(0);
  await expect(race(page).locator('.race-course[data-course="base"]')).toHaveAttribute('aria-label',new RegExp('과제 '+s.missions.filter(Boolean).length+'/3'));
});

for (const file of ['race.mjs','race-art.mjs','drive.wasm']) test('load failure '+file+': the car detail says so and a second try works',async({page})=>{
  await open(page);
  let fail=true;
  await page.route('**/'+file+'*',route=>fail?route.abort():route.continue());
  await card(page,CARS[0].key).click();
  await page.locator('#car-race').click();
  await expect(page.locator('.car-race-status')).toHaveText('주행 시험장을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
  await expect(page.locator('#car-race')).toBeFocused();
  await expect(race(page)).not.toHaveAttribute('open','');
  fail=false;
  await page.locator('#car-race').click();
  await expect(race(page)).toHaveAttribute('data-pane','setup');
  await expect(page.locator('.car-race-status')).toHaveText('');
});

for(const [w,h] of [[320,640],[390,844],[1280,800]]) test(`layout ${w}×${h}: setup, picker, run and report fit without sideways scroll; controls are at least 44px`,async({page})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:w,height:h});
  await open(page,{fixed:true});await toSetup(page);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const small=()=>page.evaluate(()=>[...document.querySelectorAll('#race-dialog button')].filter(b=>b.offsetParent&&!b.closest('[inert]')&&(b.getBoundingClientRect().width<44||b.getBoundingClientRect().height<44)).map(b=>b.textContent.slice(0,12)));
  expect(await small()).toEqual([]);
  await r(page,'pick-body').click();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  expect(await small()).toEqual([]);
  await r(page,'picker').locator('.race-tile[data-card="ga-270C"]').click();
  await r(page,'start').click();
  await probe(page,'advance',3.2);await probe(page,'advance',8,{auto:true});
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  expect(await small()).toEqual([]);
  const box=await r(page,'stage').boundingBox(), pads=await race(page).locator('.race-pads').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(w);
  expect(pads.y+pads.height).toBeLessThanOrEqual(h);                                  // 도로와 조작 버튼이 한 화면에
  await probe(page,'advance',300,{auto:true});
  await expect(race(page)).toHaveAttribute('data-pane','result');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  expect(await small()).toEqual([]);
});

// ── 6단계(2026-12-03): 출발 전 선택 — 강판 두께 ──
test('sheet thickness: three choices before the start change top speed, acceleration and how fast damage builds',async({page})=>{
  test.setTimeout(90000);
  await open(page,{fixed:true});await toSetup(page,CARS[1].key);                                  // 표준 강판(보통)
  const g=k=>race(page).locator(`.race-gauge[data-gauge="${k}"]`), note=race(page).locator('.race-gauge-note li');
  await expect(race(page).locator('.race-gauge')).toHaveCount(3);
  await expect(g('std')).toHaveAttribute('aria-checked','true');                     // 기본은 표준(본편과 같다)
  await expect(note).toHaveCount(4);
  for(let i=0;i<4;i++) await expect(note.nth(i)).toContainText('손상 ×1');
  await g('thin').click();
  await expect(g('thin')).toHaveAttribute('aria-checked','true');await expect(g('std')).toHaveAttribute('aria-checked','false');
  for(let i=0;i<4;i++) await expect(note.nth(i)).toContainText('보통');
  for(let i=0;i<4;i++) await expect(note.nth(i)).toContainText('손상 ×1.6');             // 소재가 안 맞으면 얇게는 손상이 더 쌓인다
  await r(page,'pick-frame').click();await race(page).locator('.race-tile[data-card="poo-PHS"]').click();
  await expect(note.nth(2)).toContainText('충돌 시험 벽');await expect(note.nth(2)).toContainText('최적');
  await expect(note.nth(2)).toContainText('손상 ×1');await expect(note.nth(2)).not.toContainText('×1.6');   // 맞는 소재는 얇게 써도 버틴다
  await g('thick').click();
  for(let i=0;i<4;i++) await expect(note.nth(i)).toContainText('손상 ×0.6');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await r(page,'pick-frame').click();await race(page).getByRole('button',{name:'표준 강판으로 (꽂지 않음)'}).click();
  // 달리기: 같은 자리에서 같은 속도로 놓고 두께만 바꿔 잰다(표준 강판, 벽은 부스트 없이)
  const out={};
  for(const k of ['thin','std','thick']){
    await g(k).click();await r(page,'start').click();
    await probe(page,'advance',3.2);
    const co=await probe(page,'course');
    await probe(page,'put',{idx:20,x:co.lanes[0],speed:0.3,gauge:0,boostT:0,damage:0});
    const a=await probe(page,'advance',0.4);
    await probe(page,'put',{idx:20,x:co.lanes[0],speed:1,gauge:0,boostT:0,damage:0});
    const b=await probe(page,'advance',0.4);
    await probe(page,'put',{idx:co.wall-30,x:0,speed:0.9,gauge:0,boostT:0,damage:0});
    const c=await probe(page,'advance',0.8);
    out[k]={thick:a.thick,acc:a.speed,top:b.speed,wall:c.damage};
    await r(page,'pause').click();await race(page).getByRole('button',{name:'준비 화면으로'}).click();
  }
  expect([out.thin.thick,out.std.thick,out.thick.thick]).toEqual(['thin','std','thick']);
  expect(out.thin.acc).toBeGreaterThan(out.std.acc+0.01);expect(out.std.acc).toBeGreaterThan(out.thick.acc+0.01);
  expect(out.thin.top/out.std.top).toBeCloseTo(1.02,2);expect(out.thick.top/out.std.top).toBeCloseTo(0.98,2);
  expect(out.std.wall).toBe(3);expect(out.thin.wall).toBeCloseTo(4.8,5);expect(out.thick.wall).toBeCloseTo(1.8,5);
  expect(await stored(page,raceKey)).toBeNull();
});

// ── 7단계(2026-12-05): 기준 주행용 씨앗 손잡이. 본편은 늘 씨앗 0이다 ──
test('baseline seed: the same seed replays the same run, another seed changes the traffic, and the game itself stays on seed 0',async({page})=>{
  test.setTimeout(60000);
  await open(page);await toSetup(page,CARS[1].key);
  // 출발과 앞으로 돌리기를 한 번에 한다(사이에 실제 화면 프레임이 끼면 걸음 수가 달라진다)
  const run=async()=>{const s=await page.evaluate(async()=>{const m=await import(new URL('./race.mjs',document.baseURI).href);document.querySelector('#race-dialog [data-r="start"]').click();return m.raceProbe.advance(40,{auto:true});});await r(page,'pause').click();await race(page).getByRole('button',{name:'준비 화면으로'}).click();return JSON.stringify([s.idx,s.x,s.speed,s.rank,s.hits,s.damage,s.rivalV]);};
  expect(await probe(page,'seed')).toBe(0);
  const a=await run(), b=await run();
  expect(b).toBe(a);                                                                 // 같은 씨앗이면 같은 주행
  expect(await probe(page,'seed',3)).toBe(3);
  const c=await run();
  expect(c).not.toBe(a);                                                             // 다른 씨앗이면 시험 차량이 달라진다
  expect(await probe(page,'seed',-1)).toBe(0);                                       // 잘못된 값은 0으로
  expect(await run()).toBe(a);
  expect(await stored(page,raceKey)).toBeNull();
});

