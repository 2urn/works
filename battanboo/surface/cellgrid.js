/* Surface · Cell grid: a drawn grid a screen reader can play (Dimitry, 5-6 Dec 2026; Battanboo had it first, 0.9.176-
   0.9.184, his "-> sys": the pattern belongs to every tool that draws a grid of cells on a canvas).

   A canvas cannot be reached by assistive technology, so an invisible grid of cells lies over it, each on its own
   square (the W3C WAI-ARIA grid pattern: role grid, rows, gridcells, one cell in the tab order). It takes no touches:
   the pointer still plays the canvas. Arrow keys, or VoiceOver swipes, move from cell to cell; each cell says where it
   is and what it holds, and can sound as it is reached, panned by its column, so the layout is learnt by ear.
   A screen reader's activation (VoiceOver's double tap, which WebKit delivers as a click on the element itself) opens
   the cell's menu, a modal dialog in the kit's pop-up chrome (pop.js), so a cell can be edited without a keyboard.
   The playhead can be asked for (P) or read out as it moves (an option, off by default, at least 1.4 s apart).

   The tool keeps its own model and words; the kit keeps the grid, the keys, the menu, focus and the announcements.

     const grid = SurfaceCellGrid.mount({
       canvas,                the drawn grid; it becomes aria-hidden (the grid speaks for it)
       host,                  the positioned element the grid lies in (default: the canvas's parent)
       id,                    base id: the grid is #id, its menu #id-menu (default 'scg'; unique per mount)
       label,                 the grid's name: a string or a function (the kit adds how to use it)
       help,                  the tool's own keys, read after the kit's ('1 to 8 colour; Delete empties'); string or function
       size(),                -> {rows, cols, rowName:'Row', colName:'Column'}, or null to hide the grid
       rect(r, c),            -> {x, y, w, h}: the cell's square in the canvas's own CSS pixels
       words(r, c),           -> what the cell holds ('E flat 5, colour 2 pad, held'); the kit puts 'Row 3, column 5: '
                                 in front. '' reads as empty
       signature(),           any string that changes when some cell's words would; the kit relabels only then
       geometry(),            any string that changes when cells move (default: the canvas's size and place)
       hear(r, c, pan),       sound the cell; pan -1 (left) .. 1 (right) by column
       hearOnMove(),          true: moving onto a cell sounds it (default true)
       keys(e, r, c),         the tool's own keys on a cell (colour, shape...); return true when handled
       menu(r, c),            -> {status, sections:[{label?, items:[{key, label, pressed?, disabled?}]}]}
       choose(key, r, c),     a menu item was chosen; the menu redraws, focus stays on that item
       playhead(),            -> words for where the playhead is ('Column 4', 'The playhead is stopped.'); omit = no P key
       readout,               the playhead read-out is on at start (default false)
       onReadout(on),         the read-out was switched (Shift+P or readout()); the tool keeps it
       announce(text),        default: the kit's own polite live region
       chip,                  class for the menu's buttons (default 'chip')
     })
     grid.sync()             re-measure and relabel now (it also runs every 500 ms and on resize)
     grid.focus(r, c, hear)  move to a cell     grid.at() -> {r, c}
     grid.openMenu(r, c) / grid.closeMenu()     grid.say(text)
     grid.moved()            call when the playhead reaches a new step (at the moment it sounds); read out if on
     grid.readout(on?)       get or set the playhead read-out
     grid.el                 the role=grid element

   Keys on a cell: arrows; Home/End (Shift: first/last row); PageUp/PageDown (first/last row); Enter sounds it;
   E, the context-menu key or Shift+F10 open its menu; P says where the playhead is, Shift+P switches the read-out.
   Everything else goes to the tool's keys(). Plain script, window.SurfaceCellGrid, no dependencies (pop.js if present). */
(function(){
  if(window.SurfaceCellGrid)return;
  const STYLE='.scg{position:absolute;z-index:4;pointer-events:none}.scg[hidden]{display:none}.scg-r{display:block;height:0}'+
    '.scg-c{position:absolute;box-sizing:border-box;border-radius:3px}.scg-c:focus{outline:none}'+
    '.scg-c:focus-visible{outline:2px solid #fff;outline-offset:-2px;box-shadow:0 0 0 4px rgba(0,0,0,.65)}'+
    '.scg-menu{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:3000;width:min(340px,92vw);max-height:86vh;overflow:auto;box-sizing:border-box}'+
    '.scg-menu[hidden]{display:none!important}.scg-mb{padding:4px 14px 14px}.scg-ms{margin:0 0 10px;font-size:13px;line-height:1.4}'+
    '.scg-ml{margin:12px 0 6px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;opacity:.7}'+
    '.scg-mg{display:flex;flex-wrap:wrap;gap:6px}.scg-mg+.scg-mg{margin-top:12px}'+
    '.scg-menu [aria-pressed=true]{outline:2px solid currentColor;outline-offset:1px}.scg-menu [aria-disabled=true]{opacity:.45}'+
    '.scg-live{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}';
  let styled=false,live=null;
  function style(){if(styled)return;styled=true;const s=document.createElement('style');s.id='surface-cellgrid-css';s.textContent=STYLE;document.head.appendChild(s)}
  function liveRegion(){if(live)return live;live=document.createElement('div');live.className='scg-live';live.setAttribute('aria-live','polite');live.setAttribute('role','status');document.body.appendChild(live);return live}
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

  function mount(o){
    style();const cv=o.canvas,host=o.host||cv.parentElement,id=o.id||'scg',chip=o.chip||'chip';
    const el=document.createElement('div');el.id=id;el.className='scg';el.setAttribute('role','grid');host.appendChild(el);
    let R=0,C=0,cells=[],geo='',lab='',at={r:0,c:0},names={row:'Row',col:'Column'},menu=null,phOn=!!o.readout,phSaid=0;
    const say=t=>{if(o.announce){o.announce(t);return}const a=liveRegion();a.textContent='';setTimeout(()=>{a.textContent=t},30)};
    const where=(r,c)=>names.row+' '+(r+1)+', '+names.col.toLowerCase()+' '+(c+1);
    const text=(r,c)=>{let w='';try{w=o.words(r,c)||''}catch(e){}return where(r,c)+': '+(w||'empty')};
    const pan=c=>C>1?c/(C-1)*2-1:0;
    const hear=(r,c)=>{try{o.hear&&o.hear(r,c,pan(c))}catch(e){}};
    const onMove=()=>{try{return o.hearOnMove?!!o.hearOnMove():true}catch(e){return true}};
    function name(){const n=typeof o.label==='function'?o.label():(o.label||'The grid');
      return n+', '+R+' '+names.row.toLowerCase()+'s by '+C+' '+names.col.toLowerCase()+'s. Arrow keys move; Enter plays; double tap, or E, for the cell menu'+(o.playhead?'; P says where the playhead is':'')+(o.help?'; '+(typeof o.help==='function'?o.help():o.help):'')}
    function build(){el.textContent='';cells=[];el.setAttribute('aria-rowcount',R);el.setAttribute('aria-colcount',C);
      for(let r=0;r<R;r++){const row=document.createElement('div');row.setAttribute('role','row');row.setAttribute('aria-rowindex',r+1);row.className='scg-r';cells[r]=[];
        for(let c=0;c<C;c++){const d=document.createElement('div');d.setAttribute('role','gridcell');d.setAttribute('aria-colindex',c+1);d.className='scg-c';d.tabIndex=-1;d.dataset.r=r;d.dataset.c=c;cells[r][c]=d;row.appendChild(d)}
        el.appendChild(row)}
      at.r=Math.min(at.r,R-1);at.c=Math.min(at.c,C-1);cells[at.r][at.c].tabIndex=0;lab='';el.setAttribute('aria-label',name())}
    function place(){const sx=cv.offsetWidth;el.style.left=cv.offsetLeft+'px';el.style.top=cv.offsetTop+'px';el.style.width=sx+'px';el.style.height=cv.offsetHeight+'px';
      for(let r=0;r<R;r++)for(let c=0;c<C;c++){let q=null;try{q=o.rect(r,c)}catch(e){}if(!q)continue;
        cells[r][c].style.cssText='left:'+q.x.toFixed(1)+'px;top:'+q.y.toFixed(1)+'px;width:'+q.w.toFixed(1)+'px;height:'+q.h.toFixed(1)+'px'}}
    function relabel(){for(let r=0;r<R;r++)for(let c=0;c<C;c++){const t=text(r,c),d=cells[r][c];if(d.getAttribute('aria-label')!==t)d.setAttribute('aria-label',t)}el.setAttribute('aria-label',name())}
    function sync(){try{const z=o.size&&o.size(),hide=!z||!z.rows||!z.cols||cv.offsetWidth<10;if(el.hidden!==hide)el.hidden=hide;if(hide)return;
        names={row:z.rowName||'Row',col:z.colName||'Column'};
        if(z.rows!==R||z.cols!==C){R=z.rows;C=z.cols;build();geo=''}
        const g=(o.geometry?o.geometry():'')+'|'+[cv.offsetLeft,cv.offsetTop,cv.offsetWidth,cv.offsetHeight].join();if(g!==geo){geo=g;place()}
        const s=o.signature?o.signature():String(Math.random());if(s!==lab){lab=s;relabel()}}catch(e){}}
    function focus(r,c,h){r=clamp(r,0,R-1);c=clamp(c,0,C-1);const d=cells[r]&&cells[r][c];if(!d)return;
      cells[at.r]&&cells[at.r][at.c]&&(cells[at.r][at.c].tabIndex=-1);at={r,c};d.tabIndex=0;d.focus({preventScroll:true});if(h&&onMove())hear(r,c)}
    el.addEventListener('focusin',e=>{const d=e.target.closest('.scg-c');if(!d)return;const r=+d.dataset.r,c=+d.dataset.c;
      if(r!==at.r||c!==at.c){cells[at.r]&&cells[at.r][at.c]&&(cells[at.r][at.c].tabIndex=-1);at={r,c};d.tabIndex=0;if(onMove())hear(r,c)}});
    el.addEventListener('click',e=>{const d=e.target.closest('.scg-c');if(d)openMenu(+d.dataset.r,+d.dataset.c)});
    el.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;if(!e.target.closest('.scg-c'))return;const k=e.key,stop=()=>{e.preventDefault();e.stopPropagation()};
      let r=at.r,c=at.c,mv=true;
      if(k==='ArrowRight')c++;else if(k==='ArrowLeft')c--;else if(k==='ArrowDown')r++;else if(k==='ArrowUp')r--;
      else if(k==='Home'){c=0;if(e.shiftKey)r=0}else if(k==='End'){c=C-1;if(e.shiftKey)r=R-1}else if(k==='PageUp')r=0;else if(k==='PageDown')r=R-1;else mv=false;
      if(mv){stop();r=clamp(r,0,R-1);c=clamp(c,0,C-1);if(r===at.r&&c===at.c){hear(r,c);return}focus(r,c,true);return}
      if(k==='Enter'){stop();hear(at.r,at.c);return}
      if(o.keys){let h=false;try{h=o.keys(e,at.r,at.c)}catch(x){}if(h){stop();return}}
      if(k==='e'||k==='E'||k==='ContextMenu'||(k==='F10'&&e.shiftKey)){stop();openMenu(at.r,at.c);return}
      if(o.playhead&&k==='p'){stop();say(phText());return}
      if(o.playhead&&k==='P'){stop();readout(!phOn);say(phOn?'The playhead is read out as it moves':'The playhead is quiet');return}});
    /* THE CELL MENU */
    function fill(){if(!menu)return;let m=null;try{m=o.menu(at.r,at.c)}catch(e){}m=m||{sections:[]};
      menu.querySelector('.scg-mt').textContent=where(at.r,at.c);menu.querySelector('.scg-ms').textContent=m.status||'';
      const b=menu.querySelector('.scg-mb .scg-sec');b.textContent='';let n=0;
      for(const s of m.sections||[]){if(s.label){const p=document.createElement('p');p.className='scg-ml';p.id=id+'-l'+n;p.textContent=s.label;b.appendChild(p)}
        const g=document.createElement('div');g.className='scg-mg';if(s.label){g.setAttribute('role','group');g.setAttribute('aria-labelledby',id+'-l'+n)}n++;
        for(const it of s.items||[]){const x=document.createElement('button');x.type='button';x.className=chip;x.dataset.key=it.key;x.textContent=it.label;
          if(typeof it.pressed==='boolean')x.setAttribute('aria-pressed',String(it.pressed));if(it.disabled)x.setAttribute('aria-disabled','true');g.appendChild(x)}
        b.appendChild(g)}}
    function closeMenu(){if(!menu||menu.hidden)return;menu.hidden=true;focus(at.r,at.c,false)}
    function openMenu(r,c){if(!o.menu)return;sync();if(!cells[r]||!cells[r][c])return;cells[at.r]&&cells[at.r][at.c]&&(cells[at.r][at.c].tabIndex=-1);at={r,c};cells[r][c].tabIndex=0;
      if(!menu){menu=document.createElement('div');menu.id=id+'-menu';menu.className='scg-menu';menu.setAttribute('role','dialog');menu.setAttribute('aria-modal','true');
        menu.setAttribute('aria-labelledby',id+'-t');menu.setAttribute('aria-describedby',id+'-s');menu.hidden=true;
        menu.innerHTML='<div class="scg-mh"><span class="scg-mt" id="'+id+'-t"></span><button type="button" class="scg-x" aria-label="Close the cell menu">\u00d7</button></div><div class="scg-mb"><p class="scg-ms" id="'+id+'-s"></p><div class="scg-sec"></div></div>';
        document.body.appendChild(menu);menu.querySelector('.scg-x').addEventListener('click',closeMenu);
        try{window.SurfacePop&&SurfacePop.dress(menu,{head:'.scg-mh',close:'.scg-x',label:'Close the cell menu'})}catch(e){}
        menu.addEventListener('click',e=>{const b=e.target.closest('button[data-key]');if(!b)return;if(b.getAttribute('aria-disabled')==='true')return;const key=b.dataset.key;
          try{o.choose&&o.choose(key,at.r,at.c)}catch(x){}sync();fill();const f=menu.querySelector('button[data-key="'+CSS_.escape(key)+'"]');f&&f.focus()});
        menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeMenu();return}
          if(e.key==='Tab'){const f=[...menu.querySelectorAll('button')].filter(b=>b.offsetParent);if(f.length){const a=f[0],z=f[f.length-1];
            if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}}}
          e.stopPropagation()})}
      fill();menu.hidden=false;const f=menu.querySelector('.scg-sec button:not([aria-disabled=true])');f&&f.focus()}
    const CSS_=window.CSS&&window.CSS.escape?window.CSS:{escape:s=>String(s).replace(/["\\]/g,'\\$&')};
    /* THE PLAYHEAD */
    function phText(){try{return o.playhead()||''}catch(e){return''}}
    function moved(){if(!phOn||!o.playhead)return;const t=performance.now();if(t-phSaid<1400)return;phSaid=t;const w=phText();if(w)say(w)}
    function readout(on){if(on===undefined)return phOn;on=!!on;if(on!==phOn){phOn=on;try{o.onReadout&&o.onReadout(on)}catch(e){}}return phOn}
    cv.setAttribute('aria-hidden','true');
    const tick=setInterval(()=>{if(!document.hidden)sync()},500);const rs=()=>{geo='';setTimeout(sync,60)};addEventListener('resize',rs);setTimeout(sync,300);
    return{el,sync,focus,at:()=>({r:at.r,c:at.c}),openMenu,closeMenu,say,moved,readout,
      destroy(){clearInterval(tick);removeEventListener('resize',rs);el.remove();menu&&menu.remove();cv.removeAttribute('aria-hidden')}}}
  window.SurfaceCellGrid={mount,version:'1.1.0'};
})();
