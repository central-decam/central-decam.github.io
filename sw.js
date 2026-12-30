const CACHE='central-decam-v7';
const ESTATICOS=['./','./index.html','./agenda-semanal.html','./icon.svg','./manifest.webmanifest','./rv-workbook.css?v=2027-2','./rv-workbook.js?v=2027-2','./decam-design.css?v=2027-4','./cio-pdca.css?v=2027-2','./cio-pdca.js?v=2027-1','./decam-experience.css?v=2027-1','./decam-experience.js?v=2027-1','./assets/decam-operacao.webp','./assets/decam-frota.webp','./assets/logo-decam.webp','./assets/logo-decam-transparente.webp','./assets/logo-expresso-negativo.webp','./assets/logo-expresso-positivo.webp'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ESTATICOS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE&&k.startsWith('central-decam-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=='GET'||url.origin!==location.origin) return;
  // Não armazena respostas de autenticação ou Firestore (origens externas).
  if(e.request.mode==='navigate'||url.pathname.endsWith('.html')){
    e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copia=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copia));}return r;}).catch(async()=>await caches.match(e.request)||Response.error()));
    return;
  }
  e.respondWith(caches.match(e.request).then(c=>c||fetch(e.request).then(r=>{if(r.ok){const copia=r.clone();caches.open(CACHE).then(cc=>cc.put(e.request,copia));}return r;})));
});
