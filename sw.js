// Şifreli dosyaları cihazda çözer. Sunucuda yalnızca şifreli içerik durur.
importScripts('ortak.js')
const CACHE = 'ga-katalog-sifreli'
const BASE = new URL('./', self.location)
const LIST = new URL('d/liste.bin', BASE).href
let list = null // { yol: [şifreli dosya adı, içerik türü] }
let checked = 0

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))

/** İçerik listesi: önce internetten, yoksa cihazdaki kopyadan. Şifre değişmişse null döner. */
async function readList(key, fresh) {
  if (list && !(fresh && Date.now() - checked > 60_000)) return list
  const cache = await caches.open(CACHE)
  const old = await cache.match(LIST)
  let res = null
  if (!old || fresh) res = await fetch(LIST + '?' + Date.now(), { cache: 'no-cache', signal: AbortSignal.timeout(old ? 4000 : 30_000) }).catch(() => null)
  if (res && !res.ok) res = null
  if (!res && !old) throw new Error('liste yok')
  const copy = res?.clone()
  try {
    list = JSON.parse(new TextDecoder().decode(await decrypt(key, await (res ?? old).arrayBuffer())))
  } catch {
    list = null
    await forgetKey()
    return null
  }
  if (copy) { checked = Date.now(); await cache.put(LIST, copy) }
  return list
}

async function encrypted(name) {
  const url = new URL('d/' + name, BASE).href, cache = await caches.open(CACHE)
  const hit = await cache.match(url)
  if (hit) return hit
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} ${name}`)
  await cache.put(url, res.clone())
  return res
}

async function serve(path, request) {
  const key = await readKey().catch(() => null)
  if (!key) { list = null; return fetch(request) }
  const files = await readList(key, request.mode === 'navigate' && path === 'index.html')
  const entry = files?.[path]
  if (!entry) return files && request.mode === 'navigate' && !path.includes('.') ? serve('index.html', request) : fetch(request)
  const body = await decrypt(key, await (await encrypted(entry[0])).arrayBuffer())
  return new Response(body, { headers: { 'content-type': entry[1], 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' } })
}

const OPEN = new Set(['sw.js', 'ortak.js', 'giris.js', 'anahtar.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png'])
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== BASE.origin || !url.pathname.startsWith(BASE.pathname)) return
  const path = decodeURIComponent(url.pathname.slice(BASE.pathname.length)) || 'index.html'
  if (OPEN.has(path) || path.startsWith('d/')) return
  e.respondWith(serve(path, e.request))
})

/** Resimleri arka planda indirir (uygulama internetsiz de açılsın), artık kullanılmayanları siler. PDF'ler açıldıkça iner. */
async function prepare() {
  const key = await readKey().catch(() => null), files = key && await readList(key, false)
  if (!files) return
  const wanted = Object.entries(files).filter(([path]) => !path.startsWith('docs/')).map(([, [name]]) => name)
  const known = new Set([LIST, ...Object.values(files).map(([name]) => new URL('d/' + name, BASE).href)])
  const cache = await caches.open(CACHE), have = new Set((await cache.keys()).map(r => r.url))
  for (const url of have) if (!known.has(url)) await cache.delete(url)
  const missing = wanted.filter(name => !have.has(new URL('d/' + name, BASE).href))
  const worker = async () => { for (let name; (name = missing.shift());) await encrypted(name).catch(() => {}) }
  await Promise.all(Array.from({ length: 6 }, worker))
}

self.addEventListener('message', e => {
  if (e.data === 'hazirla') e.waitUntil(prepare())
  if (e.data === 'cik') e.waitUntil((async () => {
    await forgetKey()
    list = null
    await caches.delete(CACHE)
    e.ports[0]?.postMessage('tamam')
  })())
})
