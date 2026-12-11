/* Surface · Wave rhythm — a rhythm read off a sum of waves (CONVENTIONS.md › Wave rhythm).

   After Steffen Krebber's Sinusoidal Run Rhythm (Wolke Verlag): cosine waves that start together and run at whole-number
   ratios are summed, w(x) = Σ cos(2π·rᵢ·x) over one cycle x = 0…1, and scaled to 0…1. The crests of the sum are the hits:
   a crest's height is its velocity, and its time falls where the waves put it, a little off any grid. That is the groove.
   Built from the formula; devstermarts' PD-srr (Pure Data) is a sister implementation.

   Plain script, no dependencies, no audio: it only does the arithmetic, so a sequencer, a light show or a toolpath can read it.
   Load it before the tool's own script and use window.SurfaceWaveRhythm.

   THE CALLS
     SurfaceWaveRhythm.value(r, x, o)     the curve at x (cycles, any real number), 0…1. r: ratios [2,3]. o.ph: phase in cycles,
                                         added to x; o.flip: a list of partial indices played upside down (the speaker trick below)
     SurfaceWaveRhythm.peaks(r, o)        one cycle's crests, sorted: [{x, h}] with x in 0…1 and h the height 0…1.
                                         o.th: the least height that counts (default .5); o.res: samples per cycle (default 2048);
                                         o.ph and o.flip as for value(). Memoised: a scheduler may call it every tick.
     SurfaceWaveRhythm.grid(pk, steps)    each crest's nearest step of a grid of `steps` per cycle, and how far off it is:
                                         [{x, h, step, off}] with off in steps (−.5….5). This is the groove, as a number.
     SurfaceWaveRhythm.PRESETS            [{n, r, T, th, about}]: T is the cycle in bars, th the threshold
     SurfaceWaveRhythm.preset(name)       one of them, by name

   SPEAKERS: give every speaker the same ratios and its own o.ph (a share of the cycle, k/N for N speakers) and the crests walk round
   the room. A partial in o.flip is turned upside down on that speaker, so two speakers can disagree about which crests are tall:
   the stereo case, one channel in opposite phase, carried to any number of speakers. */
(function(){
  'use strict';
  const TAU=Math.PI*2;
  function value(r,x,o){if(!r||!r.length)return 0;const ph=(o&&o.ph)||0,fl=(o&&o.flip)||null;let s=0;
    for(let i=0;i<r.length;i++){const c=Math.cos(TAU*r[i]*(x+ph));s+=fl&&fl.indexOf(i)>=0?-c:c}return (s/r.length+1)/2}
  const memo=new Map();
  function peaks(r,o){o=o||{};const th=o.th==null?.5:+o.th,res=Math.max(64,o.res|0||2048),ph=+o.ph||0,fl=o.flip||null;
    const key=r.join(':')+'|'+th+'|'+res+'|'+ph+'|'+(fl?fl.join(','):'');if(memo.has(key))return memo.get(key);
    const v=new Float64Array(res);for(let i=0;i<res;i++)v[i]=value(r,i/res,{ph,flip:fl});const out=[];
    for(let i=0;i<res;i++){const a=v[(i-1+res)%res],b=v[i],c=v[(i+1)%res];if(!(b>a&&b>=c))continue;
      /* the crest between samples: a parabola through the three */
      const d=a-2*b+c,p=d?.5*(a-c)/d:0,h=b-.25*(a-c)*p;if(h<th)continue;out.push({x:(((i+p)/res)%1+1)%1,h:Math.min(1,h)})}
    out.sort((p,q)=>p.x-q.x);if(memo.size>256)memo.clear();memo.set(key,out);return out}
  function grid(pk,steps){steps=Math.max(1,steps|0);return pk.map(p=>{const f=p.x*steps,s=Math.round(f);return{x:p.x,h:p.h,step:s%steps,off:f-s}})}
  const PRESETS=[
    {n:'2:3',r:[2,3],T:.5,th:.42,about:'A hemiola: two against three, twice a bar.'},
    {n:'3:4',r:[3,4],T:.5,th:.42,about:'Three against four, twice a bar.'},
    {n:'2:3:5',r:[2,3,5],T:1,th:.35,about:'Three waves a bar; the crests bunch and thin out.'},
    {n:'3:5:7',r:[3,5,7],T:1,th:.45,about:'Odd ratios: no crest lands on a straight beat but the first.'},
    {n:'4:5:6',r:[4,5,6],T:1,th:.45,about:'Close ratios beat against each other: a swell, then a gap.'}];
  const preset=n=>PRESETS.find(p=>p.n===n)||null;
  window.SurfaceWaveRhythm={value,peaks,grid,PRESETS,preset};
})();
