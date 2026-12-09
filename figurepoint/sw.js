/* offline: keep this version's files. Pages and code (html, js, css, json) come from the network first, so a page and its
   scripts are always the same version when online (18 Oct 2026: an installed app ran a new page on old cached kit
   scripts and an invisible layer covered the screen); the kept copy offline. Fonts, images and media from the cache.
   Anything from another site from the network first. A file that fails to download does not stop the install. */
const V="figurepoint-6c6517f39c",FILES=["./accrue.js","./airdraw.js","./claude-web.js","./cloudexport.js","./demo-figure.js","./icon-maskable.svg","./icon.svg","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-192.png","./icons/icon-maskable-512.png","./icons/icon.svg","./index.html","./manifest.webmanifest","./moves.js","./phone-camera.js","./states.js","./surface/chrome.js","./surface/marks.js","./surface/sections.js","./vendor/mediapipe/LICENSE","./vendor/mediapipe/README.md","./vendor/mediapipe/hand_landmarker.task","./vendor/mediapipe/pose_landmarker_lite.task","./vendor/mediapipe/vision_bundle.mjs","./vendor/mediapipe/wasm/vision_wasm_internal.js","./vendor/mediapipe/wasm/vision_wasm_internal.wasm","./vendor/mediapipe/wasm/vision_wasm_nosimd_internal.js","./vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm","./vendor/three/LICENSE","./vendor/three/build/three.module.js","./vendor/three/examples/jsm/controls/OrbitControls.js","./vendor/three/examples/jsm/lines/Line2.js","./vendor/three/examples/jsm/lines/LineGeometry.js","./vendor/three/examples/jsm/lines/LineMaterial.js","./vendor/three/examples/jsm/lines/LineSegments2.js","./vendor/three/examples/jsm/lines/LineSegmentsGeometry.js","./vendor/three/examples/jsm/lines/Wireframe.js","./vendor/three/examples/jsm/lines/WireframeGeometry2.js"];
self.addEventListener("install",e=>e.waitUntil(caches.open(V).then(c=>Promise.all(FILES.map(f=>fetch(f,{cache:"no-cache"}).then(r=>{if(r.ok)return c.put(f,r)}).catch(()=>{})))).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith("figurepoint-")&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
/* a network that hangs (a venue's wifi) is not offline: after 3 s the kept copy answers, and the network still fills the
   cache when it arrives (22 Oct) */
const wait=(p,ms)=>new Promise(r=>{const t=setTimeout(()=>r(null),ms);p.then(x=>{clearTimeout(t);r(x)},()=>{clearTimeout(t);r(null)})});
const kept=(q)=>caches.match(q,{ignoreSearch:true}).then(r=>r||(q.mode==="navigate"?caches.match("./index.html"):null));
const fresh=(e)=>{const net=fetch(e.request,{cache:"no-cache"}).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open(V).then(x=>x.put(e.request,c)))}return r});
 e.respondWith(wait(net,3000).then(r=>r||kept(e.request).then(k=>k||net)).catch(()=>kept(e.request).then(k=>k||Response.error())))};
/* other sites: only the libraries and fonts a page loads (versioned, public) are kept for offline; everything else
   (databases, counters, short links) goes straight to the network and is never stored (22 Oct) */
const KEEP=/^(cdnjs.cloudflare.com|cdn.jsdelivr.net|unpkg.com|fonts.googleapis.com|fonts.gstatic.com)$/;
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method!=="GET")return;
 if(u.origin===location.origin&&u.pathname.endsWith("/version.json"))return;
 if(u.origin===location.origin&&(e.request.mode==="navigate"||/[.](html|m?js|css|json|webmanifest)$|[/]$/.test(u.pathname)))fresh(e);
 else if(u.origin===location.origin)e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)));
 else if(KEEP.test(u.hostname))e.respondWith(caches.match(e.request).then(k=>{const net=fetch(e.request).then(r=>{if(r.ok||r.type==="opaque"){const c=r.clone();e.waitUntil(caches.open(V).then(x=>x.put(e.request,c)))}return r});return k?wait(net,3000).then(r=>r||k):net}));});
