const retry = new URL(import.meta.url).search;
const [artwork, {createCockpit}] = await Promise.all([
  import('./race-art.mjs' + retry), import('./race-cockpit.mjs' + retry)
]);
const {clamp, gradient, line, makeArt, oval, palette, panorama, poly, random, rect} = artwork;

const DEPTH = 224;
const ink = '#101c2b', gold = '#ffbf17', white = '#eef4f7';
const wrap = (x, n) => ((x % n) + n) % n;
const mix = (x,y,t) => x+(y-x)*t;
const at = (p,off) => p.x+p.w*off;

// Vertical billboard surfaces run parallel to the road. Draw the farther
// edge first, then the near edge; positions are in units of half a road.
function panel(g, color, a, b, off, bottom, top) {
  const x=at(a,off), u=at(b,off);
  poly(g,color,x,a.y-bottom*a.w,x,a.y-top*a.w,u,b.y-top*b.w,u,b.y-bottom*b.w);
}
function ribbon(g, color, a, b, left, right, endLeft=left, endRight=right) {
  // Extend along the projected edge (rather than vertically) so sloping
  // kerbs stay smooth and the antialiased seam never exposes the grass.
  const lt=at(a,left), rt=at(a,right), lb=at(b,endLeft), rb=at(b,endRight);
  const dy=a.y-b.y, bleed=Math.min(1.1,dy*.85), ext=bleed/dy;
  poly(g,color,lt,a.y,rt,a.y,rb+(rb-rt)*ext,b.y-bleed,lb+(lb-lt)*ext,b.y-bleed);
}

function track(g, a, b, sg, next, t, near, w) {
  const i=sg.i, snow=sg.sec==='salt', side=Math.sign(sg.curve);
  const band=i%8<4, kerb=band?'#e93629':'#fffaff';
  if(a.y<=b.y || b.y>=a.clip) return;
  // Run-off, edge paint, striped kerbs, asphalt, braking traces and dashed lines.
  rect(g,t[5],0,b.y-.45,w,a.y-b.y+1);
  if(band) rect(g,'#14213112',0,b.y-.5,w,a.y-b.y+.8);
  ribbon(g,snow?'#b9d0d8':'#299c8b',a,b,-1.28,1.28);
  ribbon(g,'#e8f2ef',a,b,-1.17,1.17);
  ribbon(g,kerb,a,b,-1.15,1.15);
  ribbon(g,'#1e2835',a,b,-1.026,1.026);
  ribbon(g,t[6],a,b,-1,1);
  if(near>82) return;
  const light=(i*17%31)*.0009;
  ribbon(g,'rgba(221,238,255,'+(light+.045)+')',a,b,-1,1);
  for(const d of [-1,1]){
    const e=d*.965;
    ribbon(g,white,a,b,e-.013,e+.013);
    if(near<45) {
      ribbon(g,'#121a2936',a,b,d*1.03,d*1.065);
      ribbon(g,'#27303b2b',a,b,d*.73,d*.68);
      ribbon(g,'#0c16201c',a,b,d*.69,d*.68);
      ribbon(g,'#050e1e24',a,b,d*.18,d*.12);
      ribbon(g,'#09162c22',a,b,d*.58,d*.50);
      if(i%6===0) ribbon(g,'#f2fbffab',a,b,d*1.07,d*1.15);
    }
    if(i%9<4) ribbon(g,'#e1e8ebc7',a,b,d*.315-.009,d*.315+.009);
  }
  if(near<36) {
    // Directional surface grain. Fixed to the course so it accelerates with the player.
    for(let j=0;j<16;j++) {
      const off=wrap(i*.227+j*.779+Math.sin(j+i)*.32,1.96)-.98;
      ribbon(g,j%2?'#10172410':'#e3edff0b',a,b,off,off+.002+j%4*.003);
    }
    if(i%25===7) line(g,'#15223640',1.25,at(a,-1),a.y,at(b,1),b.y);
    if(sg.sec==='lead' && i%12===5) {
      const x=i%24===5?-.56:.56;
      ribbon(g,'#f4f8ffc9',a,b,x-.28,x-.256);
      ribbon(g,'#f4f8ffc9',a,b,x+.256,x+.28);
      line(g,'#f4f8ffc9',a.w*.022,at(b,x-.28),b.y,at(b,x+.28),b.y);
    }
  }
  if(Math.abs(sg.curve)>=2) ribbon(g,'#ffc52690',a,b,side*.91,side*.945);
  if(sg.dry!=null) {
    const end=next.dry??sg.dry;
    ribbon(g,'#485a6c',a,b,sg.dry-.24,sg.dry+.24,end-.24,end+.24);
    for(const d of [-1,1]) ribbon(g,'#151f2b45',a,b,sg.dry+d*.16,sg.dry+d*.09,end+d*.16,end+d*.09);
  }
  if(sg.ridge) {
    for(let l=0;l<3;l++) {
      if(l===sg.ridge.gap) continue;
      const x=(l-1)*.62;
      ribbon(g,ink,a,b,x-.31,x+.31);
      for(let j=-3;j<=3;j++) ribbon(g,gold,a,b,x+j*.083-.04,x+j*.083,x+j*.083,x+j*.083+.04);
      line(g,white,Math.max(1,a.w*.009),at(b,x-.31),b.y,at(b,x+.31),b.y);
    }
  }
  if(sg.line || next.line) for(let j=-10;j<10;j++) ribbon(g,(j+Number(sg.line||0))%2?white:ink,a,b,j*.1,(j+1)*.1);
  if(i%40<3 && !snow) ribbon(g,'#0b19341b',a,b,-1.4,.55,-1.4,.45);
  if((i+4)%234<4 || sg.gate!=null) ribbon(g,'#030e2240',a,b,-1.4,1.4);
}

// A banked spectator stand with a cantilever roof, steel trusses and seating.
function stands(g,a,b,d,i,detail) {
  const off=d*2.04;
  panel(g,'#29374b',a,b,off,0,1.12);
  panel(g,'#708094',a,b,off,.84,1.08);
  panel(g,'#151e2f',a,b,off,.87,.93);
  const A=at(a,off),B=at(b,off),X=at(a,1.62*d),Y=at(b,1.62*d);
  if(detail) {
    const colors=['#c04236','#1e869d','#ebc478','#e9f3f8','#171f30','#f24f2d','#99b1c5'];
    for(let row=0;row<5;row++){
      const h=.37+.098*row;
      for(let j=0;j<9;j++){
        const v=j/9,scale=mix(a.w,b.w,v),x=mix(A,B,v),y=mix(a.y,b.y,v)-scale*h;
        rect(g,colors[(i*13+row*7+j*17+row*j)%colors.length],x,y,(B-A)/11,scale*.07);
        rect(g,'#1d2737',x,y-scale*.032,(B-A)/19,scale*.03);
      }
    }
  }
  poly(g,'#152130',A,a.y-a.w*1.1,B,b.y-b.w*1.1,Y,b.y-b.w*1.27,X,a.y-a.w*1.27);
  panel(g,'#d9e4e6',a,b,d*1.62,1.26,1.32);
  panel(g,i%32<16?'#ed432d':'#183449',a,b,d*1.63,1.234,1.258);
  line(g,'#9aabb5',a.w*.023,A,a.y-.19*a.w,A,a.y-1.09*a.w,X,a.y-1.265*a.w);
  line(g,'#8797a7',a.w*.016,A,a.y-.94*a.w,X,a.y-1.26*a.w);
}

function pit(g,a,b,d,i) {
  const off=1.98*d;
  panel(g,'#c9d7de',a,b,off,0,1.24);
  panel(g,'#647e92',a,b,off,.75,1.18);
  panel(g,'#2d4359',a,b,off,.77,.95);
  panel(g,'#233144',a,b,off,.1,.53);
  panel(g,i%32===0?gold:'#df4433',a,b,off,.55,.663);
  panel(g,'#f9fcff',a,b,1.93*d,1.2,1.31);
  panel(g,'#192533',a,b,1.93*d,1.17,1.22);
  const x=at(a,off);
  rect(g,'#e2ebee',x,a.y-1.18*a.w,a.w*.058,a.w*1.15);
  rect(g,'#748697',x,a.y-.57*a.w,a.w*.07,a.w*.58);
}

function lamp(g,x,y,w,d) {
  const h=w*1.32;
  line(g,'#343e4a',.024*w,x,y,x,y-h,x-d*w*.12,y-h-w*.08,x-d*w*.32,y-h-w*.08);
  line(g,'#b7cad4',.009*w,x-2,y,x-2,y-h);
  rect(g,'#202c34',x-d*w*.25-.135*w,y-h-.11*w,.27*w,.065*w);
  rect(g,'#fff8dc',x-d*w*.25-.125*w,y-h-.062*w,.25*w,.024*w);
}

function fence(g,a,b,d,i,detail) {
  const off=1.53*d,ax=at(a,off),bx=at(b,off);
  panel(g,'#384859',a,b,off,0,.196);
  panel(g,'#ecf0ed',a,b,off,.025,.18);
  panel(g,i%32<16?'#173044':'#da372c',a,b,off,.036,.152);
  panel(g,'#2737474d',a,b,off,.19,.64);
  const n=detail?6:2;
  for(let j=0;j<=n;j++) {
    const y=.2+j*.44/n;
    line(g,j===n?'#263c51':'#202d3e80',j===n?Math.max(.8,a.w*.009):.7,ax,a.y-a.w*y,bx,b.y-b.w*y);
  }
  if(detail) {
    for(let j=0;j<8;j++) {
      const u=j/8, x=mix(ax,bx,u), y=mix(a.y,b.y,u), w=mix(a.w,b.w,u);
      line(g,'#12283750',.75,x,y-.19*w,x,y-.64*w);
    }
    for(let j=0;j<2;j++){
      const u=.38+j*.25, x=mix(ax,bx,u), y=mix(a.y,b.y,u), w=mix(a.w,b.w,u);
      poly(g,'#ffffffc9',x,y-w*.055,x-d*w*.04,y-w*.055,x+d*w*.016,y-w*.133,x+d*w*.055,y-w*.133);
    }
  }
  line(g,'#2e4251',Math.max(1,a.w*.016),ax,a.y-.18*a.w,ax,a.y-.64*a.w,ax-.085*a.w*d,a.y-.73*a.w);
}

function bridge(g,p,sign,start,count) {
  const {x,y,w}=p;
  for(const d of [-1,1]) {
    const k=x+d*w*1.465;
    rect(g,ink,k-w*.068,y-w*1.22,w*.136,w*1.22);
    rect(g,'#738090',k-w*.05,y-w*1.21,w*.024,w*1.21);
    for(let i=0;i<3;i++) rect(g,gold,k-w*.062,y-w*(.15+i*.14),w*.124,w*.05);
  }
  rect(g,'#152431',x-1.5*w,y-1.28*w,w*3,w*.37);
  g.drawImage(sign,x-w*1.5,y-1.29*w,w*3,w*.34);
  if (start) {
    rect(g,'#101b27',x-w*.44,y-w*.96,w*.88,w*.22,w*.02);
    for(let j=-2;j<=2;j++){
      const color=count>=3?'#36ef90':count>=(j+2)*.56?'#ff3c26':'#41202a';
      oval(g,color,x+j*.16*w,y-.85*w,.056*w,.056*w);
    }
  }
}

function hazard(g,p,o,sg,art,s,n,road) {
  if(o.hit && (!o.fly || o.fly>.46)) return;
  const x=at(p,o.off),y=p.y,w=o.ww/road*p.w;
  if (o.kind==='slush'||o.kind==='pothole') {
    oval(g,'#a2b6c6',x,y,w*.51,w*.104);oval(g,o.kind==='slush'?'#667f96':'#192634',x,y,w*.49,w*.089);
    return;
  }
  if(o.kind==='drop' && n>74) return;
  const lift=o.kind==='drop'?Math.max(0,n-1)*w*.31:0;
  const fly=o.fly||0;
  oval(g,'#09192d8f',x,y,w*.62,w*.123);
  if(o.kind==='drop') {
    g.beginPath();g.ellipse(x,y,w*.7,w*.16,0,0,Math.PI*2);g.lineWidth=Math.max(1.3,w*.056);
    g.strokeStyle=n<32?'#ff6240':gold;g.stroke();
  }
  g.drawImage(art.hazards[o.kind],x-w/2+Math.sign(o.off-s.x)*w*fly*2,y-w-lift-w*fly*5,w,w);
  if(o.kind==='cart' && Math.abs(o.off-o.to)>.05 && n<130 && Math.floor(s.time*6)%2) {
    oval(g,'#ff7828',x,y-w*.92,w*.17,w*.17);oval(g,'#fffac8',x,y-w*.92,w*.09,w*.09);
  }
}

function drawCar(g, a, b, c, f, art, s, ghost, w) {
  // Interpolate inverse projected width (depth) for cars between two samples.
  const t=f*a.w/(b.w+(a.w-b.w)*f), scale=mix(a.w,b.w,t);
  const x=mix(a.x,b.x,t)+scale*c.off, y=mix(a.y,b.y,t);
  const width=scale*.44, h=width*.684, top=y-h, left=x-width/2;
  if(left>w || left+width<0 || top>=a.clip || width<2) return;
  g.save();
  if(y>a.clip) {g.beginPath();g.rect(0,0,w,a.clip);g.clip();}
  if(ghost) g.globalAlpha=clamp(.32-width/w*.7,0,.32);
  else oval(g,'#08142188',x,y-width*.015,width*.61,width*.078);
  g.drawImage(art.cars[c.spr],left,top,width,h);
  if(!ghost && c.blink>0 && Math.floor(s.time*6)%2) {
    const u=x+c.dir*width*.36;
    oval(g,'#ff991f',u,y-h*.39,width*.065,width*.065);
    oval(g,'#fff4b4',u,y-h*.39,width*.045,width*.035);
  }
  if(c.rival && c.rank && width>=w*.019 && s.phase==='go') {
    const size=clamp(w*.013,11,22),r=top-size*1.45;
    rect(g,'#0c1828df',x-size,r,size*2,size*1.22,2);
    rect(g,gold,x-size,r,size*.18,size*1.22);
    g.font='bold '+size+'px "Barlow Condensed",sans-serif';g.textAlign='center';g.textBaseline='middle';
    g.fillStyle=white;g.fillText('P'+c.rank,x+size*.05,r+size*.55);
  }
  g.restore();
}

function effects(g,s,w,h,section,rate,specks) {
  if(section==='hail'||section==='salt') {
    const snow=section==='salt';
    for (const [a,b,c] of specks) {
      const x=wrap(a-s.time*(.025+c*.06)-s.x*.095,1)*w;
      const y=wrap(b+s.time*(snow ? .18+c*.25 : 1.1+c),1)*h;
      if(snow) oval(g,'#ffffffc5',x,y,c*2+1,c*2+1);
      else line(g,'#d6f4ff87',1+c,x,y,x-w*.005,y+h*.025*c);
    }
  }
  if(rate>.68) {
    const k=(rate-.68)*.75+s.lift*.72;
    g.globalAlpha=clamp(k,0,1);
    for (const [a,b,c] of specks.slice(0,48)) {
      const angle=a*Math.PI*2, r=.25+wrap(b+s.pos/3600,.41);
      const x=Math.cos(angle)*w,y=Math.sin(angle)*h, len=.025+c*k*.23;
      line(g,'#eaf8ff9a',c*1.7+.4,w*.5+x*r,h*.4+y*r,w*.5+x*(r+len),h*.4+y*(r+len));
    }
    g.globalAlpha=1;
  }
  for (const p of s.fx) rect(g,p.col,p.x,p.y,p.sz*2,p.sz*2);
  if(s.hitT>0||s.lift>.1) {
    const edge=g.createLinearGradient(0,0,w,0);
    const c=s.hitT>0?'#ff4f31':'#00d8ff';
    edge.addColorStop(0,c+'99');edge.addColorStop(.16,c+'00');edge.addColorStop(.84,c+'00');edge.addColorStop(1,c+'99');
    g.globalAlpha=clamp(s.hitT*1.5+s.lift*.45,0,.75);rect(g,edge,0,0,w,h);g.globalAlpha=1;
  }
}

export function createCircuit(canvas, engine, {SEG, MAX, PZ, REC, ROAD, PERSONA}) {
  const g=canvas.getContext('2d',{alpha:false});
  const art=makeArt(PERSONA), cockpit=createCockpit(), panoramas=new Map();
  const points=Array.from({length:DEPTH},()=>({x:0,y:0,w:0,clip:0}));
  const rand=random(128), specks=Array.from({length:110},()=>[rand(),rand(),rand()]);
  const movers=Array.from({length:DEPTH},()=>[]);
  let segments, tail, projected;
  function setCourse(track,course) {
    if(track.length>4608) throw Error('코스가 투영 버퍼보다 깁니다.');
    const input=new Float32Array(engine.memory.buffer,engine.course(),track.length*2);
    segments=track;tail=course.secs.at(-1);
    for(const sg of track) {
      sg.bridge=sg.i===25 || sg.gate!=null || (sg.i>0 && sg.i%234===0 && !track.slice(sg.i-40,sg.i+40).some(q=>q.gate!=null));
      input[sg.i*2]=sg.curve;
      input[sg.i*2+1]=sg.p1.wy/SEG;
    }
  }
  function draw(s,reduced) {
    const w=canvas.width,h=canvas.height,player=(s.pos+PZ)/SEG,base=Math.floor(player);
    const section=segments[base].sec==='tail'?tail:segments[base].sec;
    const t=palette(section),rate=s.speed/MAX;
    const shake=reduced?0:s.shakeT*.038+(Math.abs(s.x)>1.055 ? .006*rate : 0)
      +(section==='bumps'?[.006,.003,.001][s.verdict.bumps.tier]*s.trait.shake*rate:0);
    const yaw=reduced?0:s.vx*.019+shake*Math.sin(s.time*78);
    const pitch=reduced?0:s.pitch+shake*Math.cos(s.time*47);
    const address=engine.project(segments.length,player,s.x,w,h,reduced?0:rate,reduced?0:s.lift,yaw,pitch);
    if(!address) throw Error('운전석 투영 범위를 벗어났습니다.');
    projected??=new Float32Array(engine.memory.buffer,address,DEPTH*4);
    for(let j=0;j<DEPTH;j++) {
      const p=points[j],off=j*4;
      p.x=projected[off];p.y=projected[off+1];p.w=projected[off+2];p.clip=projected[off+3];movers[j].length=0;
    }
    if(!panoramas.has(t)) panoramas.set(t,panorama(t));
    const sky=panoramas.get(t),skyW=Math.max(w*1.64,h*2.1),skyH=skyW*sky.height/sky.width;
    const y=points.at(-1).clip+4;
    g.save();
    if (!reduced) {
      // Small roll into the bend. Keep the cockpit and the instruments steady.
      const roll=clamp((s.vx*.004+segments[base].curve*.003)*rate,-.025,.025);
      const margin=1+Math.abs(roll)*Math.max(w/h,h/w);
      g.translate(w/2,h/2);g.rotate(roll);g.scale(margin,margin);g.translate(-w/2,-h/2);
    }
    rect(g,t[0],0,0,w,h);
    for(let u=-wrap(s.skyX*.00154*skyW*.33+yaw*w*.5+skyW*.18,skyW);u<w;u+=skyW)
      g.drawImage(sky,Math.round(u),y-skyH,Math.ceil(skyW)+1,skyH);
    rect(g,t[5],0,y-1,w,h-y+1);
    for(let n=DEPTH-2;n>=0;n--) {
      const a=points[n],b=points[n+1];
      if(a.y<=b.y || b.y>=a.clip || b.y>h) continue;
      const sg=segments[base+n];
      track(g,a,b,sg,segments[base+n+1],palette(sg.sec==='tail'?tail:sg.sec),n,w);
    }
    // At portrait FOV a sliver of ground can be visible closer to the eye
    // than the first course sample. Continue the same projected road to it.
    const front=points[0];
    if(front.y<h && base>0) {
      const next=points[1], u=(h+1-front.y)/Math.max(1,front.y-next.y);
      const edge={x:front.x+(front.x-next.x)*u,y:h+1,w:front.w+(front.w-next.w)*u,clip:h+2};
      track(g,edge,front,segments[base-1],segments[base],t,0,w);
    }
    // Atmospheric perspective and asphalt highlights.
    const haze=gradient(g,0,y-1,0,y+h*.075,t[1]+'a0',t[1]+'24',t[1]+'00');
    rect(g,haze,0,y-1,w,h*.075);
    const traffic=(c,z,ghost=false)=>{
      const n=Math.floor(z)-base;
      if(n>=0 && n<DEPTH-1 && z>=player-.45) movers[n].push({c,f:z-Math.floor(z),ghost});
    };
    for(const c of s.traffic) if(!c.gone) traffic(c,c.z/SEG);
    if(s.phase==='go') {
      const time=s.time/REC, i=Math.floor(time), a=s.ghost[i],b=s.ghost[i+1];
      if(a&&b) traffic({spr:7,off:mix(a[1],b[1],time-i)},mix(a[0],b[0],time-i)+PZ/SEG,true);
    }
    for(let n=DEPTH-10;n>=0;n--) {
      const i=base+n,sg=segments[i],p=points[n];
      if(p.y-p.w*2.6>p.clip) continue;
      const stand=sg.sec==='lead'||sg.sec==='speed'||sg.sec==='side'||sg.sec==='crash'||i<168||sg.sec==='tail';
      if(n>90) g.globalAlpha=clamp((DEPTH-10-n)/124,.08,1);
      if(p.y>p.clip) {g.save();g.beginPath();g.rect(-w,0,w*3,p.clip);g.clip();}
      for(const d of [-1,1]) {
        if(stand && (i%8===0 || n===0)) {
          const end=points[n+8-i%8];
          if(d===1 && (i<180 || sg.sec==='crash')) pit(g,p,end,d,i-i%8);
          else stands(g,p,end,d,i-i%8,n<52);
        }
        if(!stand && (i%5===(d===1?2:0))) {
          const tree=art.trees[sg.sec==='salt'?2:i%2], width=p.w*(.71+wrap(i*.392,1)*.7);
          const x=at(p,d*(2.2+wrap(i*.317,1)*1.9));
          if(x+width>0 && x-width<w) g.drawImage(tree,x-width*.5,p.y-width*1.875,width,width*1.875);
        }
      }
      if(p.y>p.clip) g.restore();
      if(n>90) g.globalAlpha=1;
    }
    // Keep the barriers in front of every stand, including a partial span
    // directly beside the driver. Clip trackside furniture behind crests.
    for(let n=DEPTH-10;n>=0;n--) {
      const i=base+n,sg=segments[i],p=points[n];
      if(p.y-p.w*1.5>p.clip) continue;
      const behindCrest=p.y>p.clip;
      if(behindCrest) {g.save();g.beginPath();g.rect(-w,0,w*3,p.clip);g.clip();}
      if(n>90) g.globalAlpha=clamp((DEPTH-10-n)/124,.08,1);
      for(const d of [-1,1]) {
        if(i%24===8) lamp(g,at(p,d*1.62),p.y,p.w,d);
        if((i%4===0 || n===0) && n<155) fence(g,p,points[n+4-i%4],d,i-i%4,n<25);
        if(Math.abs(sg.curve)>1 && Math.sign(sg.curve)===-d && i%13===0) {
          const x=at(p,d*1.535),u=p.w*.085,top=p.y-u*4.1;
          rect(g,ink,x-u,top,2*u,2*u);
          line(g,gold,.38*u,x+d*u*.35,top+.3*u,x-d*u*.36,top+u,x+d*u*.35,top+u*1.7);
        }
      }
      if(sg.bridge) {
        bridge(g,p,art.signs[sg.gate==='goal'?2:sg.gate!=null?1:0],i===25,s.countT);
      }
      if(behindCrest) g.restore();
      if(n>90) g.globalAlpha=1;
      if(p.y<=p.clip+p.w*.4) {
        for (const o of sg.obs) hazard(g,p,o,sg,art,s,n,ROAD);
        for (const {c,f,ghost} of movers[n]) drawCar(g,p,points[n+1],c,f,art,s,ghost,w);
        if(sg.wall && !sg.wall.broken) {
          rect(g,ink,p.x-p.w*1.1,p.y-p.w*.43,p.w*2.2,p.w*.43);
          for(let j=-6;j<=5;j++) {
            const x=p.x+p.w*j*.17, z=p.w*.085;
            poly(g,gold,x,p.y,x+z,p.y,x+z*2,p.y-p.w*.43,x+z,p.y-p.w*.43);
          }
        }
      }
    }
    g.restore();
    if(!reduced) effects(g,s,w,h,section,rate,specks);
    cockpit(g,w,h,s,t,art.cars,player,SEG,reduced);
  }
  return {setCourse,draw};
}
