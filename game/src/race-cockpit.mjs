const {surface, gradient, rect, line, oval, poly, clamp} = await import('./race-art.mjs' + new URL(import.meta.url).search);

function path(g, color, d) {
  g.fillStyle=color; g.fill(new Path2D(d));
}
function both(g, draw) {
  for (const side of [-1,1]) { g.save(); g.scale(side,1); draw(side); g.restore(); }
}
const metal = ['#111923','#687988','#e6f2fb','#50606c','#0d141c'];
const carbon = ['#060b10','#212c36','#141e29','#090e14'];
function weave(g) {
  const tile=surface(12,12,c=>{
    rect(c,'#0e151f',0,0,12,12);
    for(const [x,y] of [[0,0],[6,6]]) rect(c,gradient(c,x,y,x+6,y+6,'#13202c','#303b46','#131e28'),x,y,6,6);
  });
  return g.createPattern(tile,'repeat');
}

function tyre() {
  return surface(204,290,g=>{
    const rubber = gradient(g,8,0,196,0,'#060b11','#29323c','#141921','#1e242c','#353d46','#10141a','#070b10');
    path(g,rubber,'M8 289 Q-5 140 19 43 C30 3 52 4 101 4 C152 4 176 7 185 43 Q210 148 195 289Z');
    path(g,gradient(g,0,4,0,235,'#a8c4d283','#51607128','#00000000','#020409a0'),'M14 276 Q1 150 23 43 Q31 4 98 5 Q176 4 182 43 Q206 174 188 276Z');
    for(const x of [32,43,78,109,145,162]) {
      const curve=(x-100)*.23;
      const p=new Path2D('M'+x+' 254 Q'+x+' 23 '+(x-curve)+' 9');
      g.lineWidth=2;g.strokeStyle='#060b1655';g.stroke(p);
    }
    path(g,'#06070c','M27 274 Q9 156 27 79 Q35 70 44 158 L54 276 Z');
    path(g,'#da3029','M26 252 Q13 112 28 105 Q23 152 34 252Z');
    path(g,'#d4dfed80','M135 9 Q185 11 183 87 Q175 23 135 9Z');
  });
}

function shell(color) {
  return surface(1440,430,g=>{
    g.translate(720,-380);
    const fibre=weave(g);
    both(g,()=>{
      // Double wishbones and steering rods
      for (const [ax,ay,bx,by,r] of [[95,575,365,576,18],[87,612,364,578,12],[118,685,375,614,23],[105,638,363,620,10]]) {
        line(g,'#070a0e',r,ax,ay,bx,by);
        line(g,'#29323f',r*.48,ax,ay-r*.2,bx,by-r*.2);
        line(g,'#8996a1',1.8,ax,ay-r*.46,bx,by-r*.46);
      }
      // Mirror stalk, lower sidepod, painted rim and cockpit padding.
      path(g,'#080f16','M293 692 L494 598 535 516 551 524 524 616 365 730Z');
      path(g,'#455767','M360 662 L499 601 533 525 527 569 506 605Z');
      path(g,gradient(g,477,618,553,783,color,'#485c69','#162530','#090e15'),'M292 810 L384 688 Q544 616 735 550 L735 810 Z');
      path(g,'#eef7ff','M391 686 Q543 620 728 555 L728 565 454 690 Z');
      path(g,'#0a131e','M359 742 L720 588 720 636 442 755Z');
      path(g,'#ef4833','M456 714 L720 595 720 604Z');
      path(g,fibre,'M411 758 L720 657 720 810 340 810Z');
    });
    // Nose and front bodywork in the selected garage car's sampled finish.
    path(g,gradient(g,-220,0,220,0,'#202d39',color,'#c9e0ef',color,'#2c3945'),'M-258 730 L-86 534 Q-76 513 -53 512 L53 512 Q76 513 86 534 L258 730Z');
    path(g,'#142433','M-63 515 L63 515 110 634 -110 634Z');
    path(g,'#ed432c','M-37 515 L37 515 63 634 -63 634Z');
    path(g,'#ffad65','M-34 515 L34 515 36 523 -36 523Z');
    both(g,()=>{
      poly(g,'#ffffffd0',72,526,86,538,145,636,112,620);
      poly(g,'#111e29',87,556,166,597,234,698,139,640);
      path(g,gradient(g,0,586,0,742,'#394a5a','#0c141e','#02050b'),'M-1 584 Q233 573 388 681 L640 810 -1 810 Z');
      path(g,fibre,'M-1 591 Q213 577 371 684 L568 810 -1 810 Z');
      path(g,'#8a9bab','M-1 586 Q201 575 336 655 Q191 585 -1 590Z');
      path(g,'#070c12','M0 617 Q269 597 447 810 L-1 810 Z');
      path(g,gradient(g,422,678,390,750,'#354452','#0b1017','#25313b'),'M225 635 Q310 626 472 722 L664 809 436 810 Q374 687 225 635Z');
      path(g,'#96a9b557','M268 644 Q344 661 463 725 L563 780 452 729 Z');
      for(let i=0;i<4;i++) {
        const x=229+i*14,y=619+i*5;
        poly(g,i===0?'#ff5137':'#f6f8fb',x,y,x+8,y+3,x+20,y+19,x+12,y+16);
      }
      // Streamlined mirror housing.
      path(g,'#070c14','M493 472 Q496 454 516 455 L672 443 Q697 443 690 480 L676 528 Q665 543 645 543 L502 536 Q483 529 493 472Z');
      path(g,gradient(g,0,441,0,539,'#fe8669','#e53824','#811711'),'M492 484 Q488 458 511 453 L667 441 Q699 440 688 480 L681 495 682 464 Q682 452 660 453 L514 463 Q500 464 492 484Z');
      path(g,'#e6faffb5','M508 456 L660 444 594 452Z');
    });
  });
}

function steeringWheel() {
  return surface(790,470,g=>{
    g.translate(395,235);
    const fibre=weave(g);
    both(g,()=>{
      const handle=new Path2D('M107 -94 L241 -126 Q290 -135 304 -84 L322 69 Q321 124 279 132 L153 114');
      g.lineJoin='round';g.lineWidth=64;g.strokeStyle='#070c13';g.stroke(handle);
      g.lineWidth=49;g.strokeStyle='#263440';g.stroke(handle);
      g.lineWidth=31;g.strokeStyle='#111923';g.stroke(handle);
      rect(g,'#81909b',215,-123,36,13,6);
    });
    path(g,'#050a10','M-203 -105 L-125 -163 125 -163 203 -105 193 82 146 133 -146 133 -193 82Z');
    path(g,fibre,'M-201 -100 L-121 -157 121 -157 201 -100 189 81 140 124 -140 124 -189 81Z');
    line(g,'#566570',3,-197,-102,-121,-157,121,-157,197,-102);
    rect(g,'#070c13',-143,-116,286,168,17);
    rect(g,gradient(g,0,-107,0,48,'#233947','#09202a','#111c29'),-135,-108,270,152,12);
    rect(g,'#0a0f15',-123,-151,246,29,12);
    both(g,side=>{
      for (const [x,y,c] of [[172,-75,side<0?'#ef3b29':'#14ced8'],[172,-22,side<0?'#f7b909':'#4bb270'],[162,32,'#516678']]) {
        oval(g,'#03060a',x,y,22,22);oval(g,'#8d9ca2',x,y-2,19,19);
        oval(g,'#161e26',x,y-1,18,18);oval(g,c,x,y-2,14,14);
        oval(g,'#ffffff57',x,y-9,9,4);
      }
      // Fireproof glove, thumb around the grip, piping and wrist fastening.
      path(g,'#060b10','M205 196 Q184 106 207 69 Q226 10 204 -32 Q193 -64 210 -85 Q237 -101 260 -73 Q281 -95 321 -79 Q379 -46 353 40 L383 212Z');
      path(g,gradient(g,203,0,358,0,'#273544','#526071','#24323f','#101822'),'M211 186 Q199 118 212 78 Q238 23 216 -31 Q206 -62 217 -72 Q239 -90 257 -58 L273 -70 Q315 -92 341 -46 Q358 -19 341 45 L372 194Z');
      path(g,'#e8402c','M215 68 L237 19 Q281 68 343 24 L349 67 Q308 106 215 68Z');
      path(g,'#fcf5e2','M231 36 L235 21 Q292 65 344 16 L341 32 Q285 78 231 36Z');
      path(g,'#f5f7f3','M257 -59 Q293 -98 328 -60 Q311 -70 286 -53 L282 -20 Z');
      path(g,'#09121b','M211 89 Q260 132 352 85 L363 136 205 148Z');
      path(g,'#697381','M221 -63 Q238 -80 250 -50 L260 10 Q223 -7 221 -63Z');
      path(g,'#161f28','M219 -59 Q224 -3 268 15 L274 31 Q224 14 219 -59Z');
      line(g,'#8e939a',3,308,-61,326,-40,332,-12);
      for (let i=0;i<3;i++) {
        const x=274+i*13;
        poly(g,'#fff8eb',x,-3,x+9,-5,x+17,11,x+8,13);
      }
    });
  });
}

function mirror(g, side, s, p, cars, player, unit) {
  g.save(); g.translate(587,493); g.transform(1,-.026,-.12,1,0,0);
  g.beginPath(); g.roundRect(-85,-27,170,60,9); g.clip();
  rect(g,gradient(g,0,-27,0,11,p[0],p[1]),-85,-28,170,61);
  rect(g,p[4],-85,-6,170,50);
  poly(g,'#596471',-16,-5,-130,33,121,33,12,-5);
  poly(g,'#f1f4f2',-14,-5,-100,33,-85,33);
  poly(g,'#f1f4f2',10,-5,92,33,106,33);
  for (const c of s.traffic) {
    const d = player-c.z/unit;
    if(c.gone || d<0 || d>90 || side*(c.off-s.x)<-.1) continue;
    const w=clamp(330/(d+4),5,90);
    const u=side*(c.off-s.x)*w*1.6;
    g.drawImage(cars[c.spr],u-w/2,-6-w*.26,w,w*.68);
    // Headlights in the reflection, with a blind-spot indicator as the car draws level.
    for(const lamp of [-1,1]) rect(g,'#fffce4',u+lamp*w*.28-w*.14,-6+w*.11,w*.28,w*.082);
    if(d<8 && Math.abs(c.off-s.x)>.24) poly(g,'#ffcc2c',58,-17,69,2,47,2);
  }
  poly(g,'#ffffff28',-90,33,-50,-28,-12,-28,-54,33);
  g.restore();
}

export function createCockpit() {
  const wheel=steeringWheel(), tyreArt=tyre();
  let body, finish;
  return (g,w,h,s,p,cars,player,seg,reduced)=>{
    if (!body || finish!==s.color) { finish=s.color; body=shell(finish); }
    const sx=w/1440, sy=Math.min(h/810,sx*1.72);
    g.save();
    g.translate(w*.5,h-810*sy);
    g.scale(sx,sy);
    both(g,side=>{
      g.save();g.translate(378,488);
      g.transform(1,0,-side*s.wheel*.16,1,side*s.wheel*10,0);
      g.drawImage(tyreArt,-102,0);
      if(!reduced && s.kmh>8) {
        g.globalAlpha=.05;
        for(let k=0;k<3;k++) {
          const y=20+((s.pos/4+k*75)%225);
          rect(g,'#e2ecf1',-67,y,132,5+y*.03,3);
        }
        g.globalAlpha=1;
      }
      g.restore();
    });
    g.drawImage(body,-720,380);
    both(g,side=>mirror(g,side,s,p,cars,player,seg));
    g.restore();

    const size=Math.min(h/795,w/1010);
    g.save();g.translate(w*.5,h-size*29);
    g.scale(size,size);g.rotate(s.wheel * (reduced ? .055 : .225));
    g.drawImage(wheel,-395,-235);
    const rev=clamp((s.rpm-7200)/6150,0,1);
    for(let i=0;i<15;i++) {
      const c=i<5?'#39ed85':i<10?'#ff4435':'#57cafa',x=-106+i*15.1;
      if(i<rev*15) { oval(g,c+'4f',x,-136,10,10);oval(g,c,x,-136,5.9,5.9);oval(g,'#ffffffe0',x,-137,3,3); }
      else oval(g,'#25313c',x,-136,5,5);
    }
    const accent=s.braking?'#ff6246':s.lift>.45?'#45f6ff':'#fed137';
    rect(g,accent,-122,-96,69,85,7);
    g.textAlign='center';g.textBaseline='middle';
    g.fillStyle='#0c1822'; g.font='bold 76px "Barlow Condensed", sans-serif'; g.fillText(s.gear,-88,-58);
    g.fillStyle='#f3fcff'; g.font='bold 75px "Barlow Condensed", sans-serif'; g.fillText(Math.round(s.kmh),12,-58,110);
    g.font='bold 15px Arial';g.fillStyle='#c3ced8';g.fillText('KM/H',99,-39);
    g.fillStyle=accent;g.fillText(s.braking?'BRK':s.lift>.45?'BST':'SPD',99,-69);
    for(let i=0;i<3;i++) {
      rect(g,'#394756',-122+83*i,0,77,12,2);
      rect(g,accent,-122+83*i,0,77*clamp(s.gauge-i,0,1),12,2);
    }
    g.restore();
  };
}
