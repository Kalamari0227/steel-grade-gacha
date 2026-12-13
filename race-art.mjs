// Original procedural circuit artwork. Static detail is painted once and reused.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function surface(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  return c;
}
export function gradient(g, x, y, u, v, ...colors) {
  const grad = g.createLinearGradient(x, y, u, v);
  colors.forEach((color, i) => grad.addColorStop(i / (colors.length - 1), color));
  return grad;
}
export function poly(g, color, ...xy) {
  g.fillStyle = color; g.beginPath(); g.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) g.lineTo(xy[i], xy[i+1]);
  g.closePath(); g.fill();
}
export function line(g, color, width, ...xy) {
  g.strokeStyle = color; g.lineWidth = width; g.beginPath(); g.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) g.lineTo(xy[i], xy[i+1]);
  g.stroke();
}
export function oval(g, color, x, y, rx, ry) {
  g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
}
export function rect(g, color, x, y, w, h, radius = 0) {
  g.fillStyle = color;
  if (!radius) g.fillRect(x, y, w, h);
  else { g.beginPath(); g.roundRect(x, y, w, h, radius); g.fill(); }
}
export function random(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}

// Zenith, haze, distant ridge, rock face, trees, run-off, tarmac, reflected light
const palettes = {
  day: ['#1676c5','#d5f1fa','#99bdce','#688e9e','#246754','#72a958','#3b4452','#a1a9b4'],
  hail: ['#1b3555','#d4e3ed','#9aafbd','#586f82','#244c4a','#699587','#364252','#99acbe'],
  salt: ['#4575b4','#f3fcff','#bad4e4','#809eb6','#466975','#def2ff','#788d9d','#ddeaf2'],
  dusk: ['#415990','#ffdcc4','#d8a598','#865d73','#473d54','#a47655','#444253','#b9a2a2'],
  climb: ['#274584','#f5ccac','#b59fb1','#6d6c91','#324260','#697966','#3b4057','#a494a3']
};
export function palette(key) {
  return palettes[key] || (key === 'bumps' ? palettes.dusk : palettes.day);
}

export function panorama(p) {
  return surface(2048, 640, (g, w, h) => {
    const rand = random(430);
    rect(g, gradient(g,0,0,0,h,p[0],p[0],p[1]),0,0,w,h);
    const storm = p === palettes.hail, snow = p === palettes.salt;
    const sun = g.createRadialGradient(1370,443,0,1370,443,370);
    sun.addColorStop(0,'#fffcefe0'); sun.addColorStop(.26,'#ffefcc60'); sun.addColorStop(1,'#fffafa00');
    if (!storm) { rect(g,sun,990,40,760,600); oval(g,'#fffef1',1370,443,32,32); }
    // Sunlit cumulus and high, wind-swept bands.
    for (let i=0; i<26; i++) {
      const x = rand()*w, y = 80 + rand()*380, r = rand()*73+18;
      for (const offset of [-w,0,w]) {
        if (x+offset < -3*r || x+offset > w+3*r) continue;
        g.save(); g.translate(x+offset,y); g.scale(r,r);
        g.globalAlpha = storm ? .45 : .77;
        const c=gradient(g,0,-.85,0,.3,...(storm ? ['#42617d','#263e56'] : ['#fff','#ffffffed','#c0daea70']));
        for (let j=-4;j<5;j++) {
          const t=1-Math.abs(j)/5;
          oval(g,c,j*.39,-t*t*.27,.72,t*(.4+Math.cos(j*i)*.14));
        }
        oval(g,c,0,.12,2.7,.12); oval(g,c,.42,.31,1.6,.025); g.restore();
      }
    }
    for (let i=0; i<24; i++) {
      const x=rand()*w,y=rand()*450;
      poly(g,'#ffffff35',x,y,x+140,y-15,x+60,y-4,x-110,y+15);
    }
    // Repeatable ridgelines, with sunlit facets and snowfields on the peaks.
    for (let layer=0;layer<3;layer++) {
      const peaks = Array.from({length:65},(_,i)=>{
        const a=i/64*Math.PI*2;
        return [i*32, 533 + layer*36 - (Math.cos(7*a+layer)*28 + Math.sin(3*a)*36 + rand()*49)*(1-.21*layer)];
      });
      peaks[64][1]=peaks[0][1];
      for (let i=0;i<64;i++) {
        const [x,y]=peaks[i],[u,v]=peaks[i+1];
        poly(g,p[2+layer],x,y,u+1,v,u+1,h,x,h);
        if (v>y) poly(g,'#132b5129',x,y,u,v,u+32,h,x+8,y+34,x+22,y+76);
        else poly(g,'#ffe9d528',u,v,x,y,x-18,h,u-4,v+24,u-17,v+38);
        if (layer<2 && (snow || y<466)) {
          const size=snow ? 37:14;
          poly(g,'#f4faffab',x,y,u,v,u,v+size*.3,x+21,y+size,x+18,y+size*.52,x+7,y+size*1.15,x,y+size*.4);
        }
      }
    }
    // The steelworks beyond the back straight.
    for (let i=0;i<25;i++) {
      const x=rand()*w,y=550+rand()*62,b=28+rand()*64;
      rect(g,p[3],x,y,b,100); rect(g,'#cddce055',x,y,b,3);
      for(let j=3;j<b-5;j+=9) rect(g,'#ffedb88c',x+j,y+7,6,3);
      if(i%2) {
        const top=y-39-rand()*57;
        rect(g,p[3],x+6,top,10,y-top);
        for(let j=0;j<2;j++) rect(g,'#e2e5de',x+6,top+3+j*11,10,5);
        rect(g,'#da6549',x+6,top,10,3);
        rect(g,'#e5f8ff59',x+6,top,2,y-top);
      }
    }
    for(let i=0;i<670;i++) {
      const x=i*3.1,hgt=14+rand()*35;
      poly(g,p[4],x,h-hgt,x+11,h,x-12,h);
    }
  });
}

function pine(snow, seed) {
  return surface(160,300,g=>{
    const rand=random(seed);
    rect(g,'#493d37',74,150,12,150);
    for(let i=0;i<8;i++) {
      const y=260-i*29,r=78-i*8.5;
      poly(g,snow?'#3b5761':'#123e35',80,y-77,80-r,y,80,y-7,80+r,y+3);
      for(let k=-2;k<=2;k++) {
        const x=80+k*r*.36;
        poly(g,snow?'#7091a4':'#205548',80,y-67,x-r*.29,y-2-rand()*24,x+r*.36,y-rand()*21);
        poly(g,snow?'#effaff':k>0?'#479061':'#2c7151',80,y-79,x-14,y-16-rand()*20,x+6,y-27,x+14,y-15-rand()*18);
      }
    }
  });
}
function billboard(text, primary, secondary, light) {
  return surface(864,98,g=>{
    rect(g,gradient(g,0,0,0,98,primary,secondary),0,0,864,98);
    rect(g,'#ffffff5a',0,0,864,4); rect(g,'#00000060',0,93,864,5);
    for(const sign of [-1,1]) {
      g.save(); if(sign<0) {g.translate(864,0); g.scale(-1,1);}
      for(let j=0;j<4;j++) {
        const x=24+j*38;
        poly(g,j===3?'#f8be0a':light,x,10,x+22,10,x-17,88,x-39,88);
      }
      g.restore();
    }
    g.fillStyle=light;g.font='italic 1000 60px Arial, sans-serif';g.textAlign='center';
    g.fillText(text,432,70,524);
  });
}
function opponent(color, i) {
  return surface(300,205,g=>{
    const tall = i===2 || i>=5, low=i===3, top=tall ? 9 : low? 60 : 35;
    const body=gradient(g,0,top,0,184,'#eef8ff',color,color,'#131c2a');
    for(const x of [24,230]) rect(g,'#0a111a',x,131,46,72,7);
    rect(g,'#111822',23,138,254,52,14);
    poly(g,body,9,163,10,111,25,94,48,top+14,72,top,228,top,252,top+14,275,94,290,111,291,163,272,177,28,177);
    poly(g,gradient(g,0,top,0,95,'#173351','#6795aa','#192636'),34,94,59,top+16,75,top+10,225,top+10,241,top+16,266,94);
    poly(g,'#f1ffff41',65,top+14,179,top+14,103,93,40,93);
    for(const x of [1,273]) rect(g,color,x,83,26,14,5);
    rect(g,'#0d151e',17,108,266,32,8);
    rect(g,'#323c49',21,108,258,3);
    for (const d of [-1,1]) {
      g.save(); g.translate(150,0);g.scale(d,1);
      rect(g,'#ff2f31',52,115,73,14,5);rect(g,'#ffb991',58,116,63,4,2);
      rect(g,'#0a1119',35,159,85,18,5);
      rect(g,'#d3d4d3',72,164,32,7,3);rect(g,'#19212c',75,166,27,4);
      rect(g,'#ffffff96',88,97,47,3);
      g.restore();
    }
    rect(g,'#222e3c',95,139,110,26,3);
    rect(g,'#cedade',113,142,74,18,2);
    rect(g,'#111723',121,145,58,11);
    if (i<5) {
      rect(g,'#0b1520',61,79,9,29);rect(g,'#0b1520',230,79,9,29);
      rect(g,'#0e1a27',17,75,266,10,2);rect(g,color,15,74,270,4);
      rect(g,'#f8b61e',130,87,40,4);
    } else rect(g,'#ff9d16',115,0,70,10,3);
  });
}
function hazard(kind) {
  return surface(120,120,g=>{
    if(kind==='cone') {
      rect(g,'#323840',5,99,110,18,4);
      poly(g,gradient(g,19,0,104,0,'#b42b00','#ff651c','#ffac4e','#e6470a','#8c2c0c'),16,104,53,8,67,8,104,104);
      for(const [y,w] of [[40,20],[74,33]]) poly(g,'#fff9db',60-w,y,60+w,y,65+w,y+14,55-w,y+14);
    } else if(kind==='ice'||kind==='drop') {
      poly(g,'#487196',2,83,20,25,74,6,116,54,98,106,33,114);
      poly(g,'#a3d8f5',2,83,20,25,74,6,116,54,70,92,33,114);
      poly(g,'#f5feff',2,83,20,25,74,6,57,40,18,64);
      poly(g,'#d5ffff',57,40,74,6,116,54,89,41,70,92);
    } else if(kind==='tires') {
      for(let y=81;y>=5;y-=38) {
        rect(g,gradient(g,2,0,118,0,'#0e1821','#576170','#263241','#0e1821'),2,y,116,36,8);
        rect(g,'#1c2637',3,y+9,114,3);rect(g,'#1c2637',3,y+25,114,3);
      }
      rect(g,'#ffb700',54,5,12,112);
    } else if(kind==='cart') {
      rect(g,'#14181d',9,69,20,51);rect(g,'#14181d',91,69,20,51);
      rect(g,'#222936',0,44,120,58);rect(g,'#fabc0b',2,47,116,42);
      for(let i=0;i<4;i++) poly(g,'#172332',i*29,89,i*29+15,89,i*29+33,47,i*29+18,47);
      rect(g,'#ff6b24',46,28,28,15);
    } else {
      rect(g,gradient(g,5,0,115,0,'#7a1e08','#ff5d0b','#ff9744','#eb420d','#971402'),8,4,104,112,11);
      for(const y of [26,66]) rect(g,'#fcf4e8',8,y,104,18);
      rect(g,'#212835',9,106,102,10);
    }
  });
}

export function makeArt(personas) {
  const trees=[pine(false,18),pine(false,52),pine(true,75)];
  const cars=[...personas.map(p=>p.col),'#6f8496','#a7b5bf','#baf5fb'].map(opponent);
  const signs=[billboard('STEEL CIRCUIT','#263548','#0e1825','#fff'),
    billboard('STEEL  //  MOTORSPORT','#ffe15e','#efa409','#151b29'),billboard('FINISH','#e93831','#b21019','#fff')];
  const hazards=Object.fromEntries(['cone','ice','drop','barrel','tires','cart'].map(key=>[key,hazard(key)]));
  return {trees,cars,signs,hazards};
}
