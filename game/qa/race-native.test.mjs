import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const bytes = await readFile(new URL('../src/drive.wasm', import.meta.url));
const module = await WebAssembly.compile(bytes);
const {exports: drive} = await WebAssembly.instantiate(module);
const dt = 1 / 60, max = 12000;

test('the public cockpit uses the self-contained native build and is included in the offline shell', async () => {
  const published = await readFile(new URL('../public/drive.wasm', import.meta.url));
  assert.deepEqual(published, bytes);
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  const sw = await readFile(new URL('../public/sw.mjs', import.meta.url), 'utf8');
  const shell = JSON.parse(sw.match(/^const SC_SHELL=(.+);$/m)[1]);
  for (const name of ['drive.wasm', 'race.mjs', 'race-art.mjs', 'race-cockpit.mjs', 'race-circuit.mjs', 'race-motor.mjs']) {
    const data = await readFile(new URL('../public/' + name, import.meta.url));
    const sha = Buffer.from(await crypto.subtle.digest('SHA-256', data)).toString('hex');
    assert.equal(shell.find(row => row.path === name)?.sha256, sha, name);
  }
});

test('Rust drivetrain reaches nominal speed, shifts up, coasts, boosts and stops under braking', () => {
  let speed = 0, gear = 1;
  const gears = new Set();
  for (let i=0; i<220; i++) {
    speed = drive.drive(speed, max, max, 1, dt, true, false, false, false);
    const kmh = drive.metres(speed / 200) * 3.6;
    gear = drive.gear(kmh, gear);
    const rpm = drive.rpm(kmh, gear);
    assert.ok(rpm >= 3100 && rpm <= 14500);
    gears.add(gear);
  }
  assert.deepEqual([...gears], [1,2,3,4,5,6,7,8]);
  assert.equal(speed, max);
  assert.ok(Math.abs(drive.metres(speed / 200) * 3.6 - 302.4) < 1e-9);
  assert.equal(drive.gear(291, 8), 8);
  assert.equal(drive.gear(280, 8), 7);
  const coast = drive.drive(speed, max, max, 1, dt, false, false, false, false);
  const boosted = drive.drive(speed, max * 1.3, max, 1, dt, true, false, true, false);
  assert.ok(coast < speed && boosted > speed);
  assert.ok(drive.drive(speed, max, max, 1, dt, true, true, false, false) < coast);
  for (let i=0; i<90; i++) speed = drive.drive(speed, max, max, 1, dt, true, true, true, false);
  assert.equal(speed, 0);
});

test('steering retains v2 grip, direction, centrifugal drift and run-off limits', () => {
  const dry = drive.lateral_velocity(0, 1, 1, 16, dt);
  const icy = drive.lateral_velocity(0, 1, 1, 2.6, dt);
  assert.ok(dry > icy && icy > 0);
  assert.equal(drive.lateral_velocity(0, -1, 1, 16, dt), -dry);
  assert.equal(drive.lateral_position(0, 0, 1, 4, 1, dt), -dt * 4 * .45);
  assert.equal(drive.lateral_position(2.3, dry, 1, 0, 1, dt), 2.3);
});

test('C++ camera projects the driver in lane, changes FOV, bends both ways and clips a crest', () => {
  const size = 4400, samples = new Float32Array(drive.memory.buffer, drive.course(), size * 2);
  const frame = (x, speed, boost, pos = 10.25) => {
    const ptr = drive.project(size, pos, x, 1280, 800, speed, boost, 0, 0);
    assert.ok(ptr > 0);
    return new Float32Array(drive.memory.buffer, ptr, 224 * 4).slice();
  };
  samples.fill(0);
  const grid = frame(0,0,0), fast = frame(0,1,0), boost = frame(0,1,1);
  assert.equal(grid[0], 640);
  assert.ok(grid[2] > fast[2] && fast[2] > boost[2]);
  assert.ok(grid[2] > grid[6] && grid[1] > grid[5]);
  assert.ok(frame(.65, 1, 0)[0] < 640);
  for (const direction of [-1,1]) {
    for (let i=0; i<size; i++) samples[i*2] = direction * 4;
    assert.ok(direction * (frame(0, 1, 0)[300] - 640) > 0);
  }
  samples.fill(0);
  for (let i=30; i<90; i++) samples[i*2+1] = 28 * Math.sin((i-30)*Math.PI/60);
  const hill = frame(0, 1, 0);
  assert.ok(hill[401] > hill[403]);
  for (const pos of [4.19, 118.999, 4019.8]) assert.ok(frame(2.3, 1.4, 1, pos).every(Number.isFinite));
  for (const pos of [-1, NaN, size-200]) assert.equal(drive.project(size,pos,0,1280,800,1,0,0,0), 0);
});

test('a delayed engine resume failure cannot mute a later run', async () => {
  const {createMotor} = await import('../src/race-motor.mjs');
  const contexts = [];
  const node = () => ({
    gain: {setTargetAtTime() {}}, frequency: {}, Q: {},
    connect(next) { return next; }, start() {}, setPeriodicWave() {}
  });
  class Audio {
    constructor() { this.sampleRate=64; contexts.push(this); }
    createBuffer() { return {getChannelData: () => new Float32Array(64)}; }
    createGain = node;
    createOscillator = node;
    createBufferSource = node;
    createBiquadFilter = node;
    createPeriodicWave() {}
    resume() { return new Promise((resolve,reject) => { this.reject = reject; }); }
    async close() { this.closed = true; }
  }
  globalThis.window = {AudioContext: Audio};
  globalThis.AudioContext = Audio;
  globalThis.document = {hidden: false};
  const motor = createMotor(() => true);
  try {
    motor.start(); motor.stop(); motor.start();
    contexts[0].reject(new Error('interrupted'));
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(contexts[0].closed, true);
    assert.equal(contexts[1].closed, undefined);
  } finally {
    motor.stop();
    delete globalThis.window; delete globalThis.AudioContext; delete globalThis.document;
  }
});
