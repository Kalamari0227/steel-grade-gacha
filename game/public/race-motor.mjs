// A variable-rate combustion pulse and filtered air noise. No sound until
// the user enables effects. Nodes are disconnected on pause, exit or finish.
export function createMotor(enabled) {
  let ctx, motor, intake, wind, air, filter, level;
  function stop() {
    if (!ctx) return;
    const old = ctx;
    ctx = null;
    level.gain.setTargetAtTime(0, old.currentTime, .01);
    setTimeout(() => old.close().catch(() => {}), 65);
  }
  function start() {
    stop();
    if (!enabled() || !window.AudioContext || document.hidden) return;
    try {
      ctx = new AudioContext();
      level = ctx.createGain(); level.gain.value = 0; level.connect(ctx.destination);
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
      wind=ctx.createBufferSource(); wind.buffer=buffer; wind.loop=true;
      air=ctx.createGain(); air.gain.value=0;
      const flow=ctx.createBiquadFilter(); flow.frequency.value=1450; flow.Q.value=.35;
      wind.connect(flow).connect(air).connect(level); wind.start();
      motor=ctx.createOscillator();
      motor.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(13),
        Float32Array.from([0,.4,.23,.84,.08,.19,.5,.17,.06,.23,.04,.015,.05])));
      intake=ctx.createGain(); intake.gain.value=0;
      filter=ctx.createBiquadFilter(); filter.Q.value=.4;
      motor.connect(filter).connect(intake).connect(level); motor.start();
      const started = ctx;
      started.resume().catch(() => { if (ctx === started) stop(); });
    } catch { ctx?.close().catch(() => {}); ctx=null; }
  }
  function update(s, coasting) {
    if (!ctx) return;
    if (!enabled() || document.hidden || s.paused || s.phase === 'done') return stop();
    const time=ctx.currentTime, loaded=!coasting && !s.braking && s.phase==='go';
    level.gain.setTargetAtTime(.32,time,.04);
    motor.frequency.setTargetAtTime(s.rpm/60 + Math.sin(s.time*37)*1.8,time,.023);
    filter.frequency.setTargetAtTime(loaded ? s.rpm*.24 : 680,time,.04);
    intake.gain.setTargetAtTime((loaded ? .26 : .10)*(s.shift > .05 ? .36:1),time,.012);
    air.gain.setTargetAtTime(.00045*s.kmh + .08*s.lift,time,.06);
  }
  return {start,stop,update};
}
