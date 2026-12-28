const $ = id => document.getElementById(id)
const TEXT = {
  tr: { title: 'Güney Afrika Kataloğu', label: 'Şifre', open: 'Aç', busy: 'Açılıyor…', wrong: 'Şifre yanlış. Harfleri ve tireleri kontrol edin.', offline: 'Bağlantı kurulamadı. İnternetinizi kontrol edip yeniden deneyin.',
    unsupported: 'Bu tarayıcı kataloğu açamıyor. Gizli sekmedeyseniz normal sekmede ya da güncel bir Chrome veya Safari’de açın.' },
  en: { title: 'South Africa Catalogue', label: 'Password', open: 'Open', busy: 'Opening…', wrong: 'Wrong password. Check the letters and hyphens.', offline: 'Could not connect. Check your internet connection and try again.',
    unsupported: 'This browser cannot open the catalogue. If this is a private tab, use a normal tab or a current version of Chrome or Safari.' },
}
const lang = navigator.languages.some(l => l.toLowerCase().startsWith('tr')) ? 'tr' : 'en', t = TEXT[lang]
document.documentElement.lang = lang
document.title = $('title').textContent = t.title
$('label').textContent = t.label
$('open').textContent = t.open

const base = new URL('.', document.currentScript.src)
const supported = 'serviceWorker' in navigator && 'indexedDB' in window && window.isSecureContext

/** Service worker sayfayı yönetmeye başlayınca aynı adres şifresi çözülmüş uygulamayı verir. */
async function enter() {
  await navigator.serviceWorker.register(new URL('sw.js', base))
  await navigator.serviceWorker.ready
  location.reload()
}

async function start() {
  if (!supported) { $('form').hidden = false; $('open').disabled = $('password').disabled = true; $('message').textContent = t.unsupported; return }
  // Anahtar kayıtlıysa (örneğin sayfa önbelleksiz yenilendiyse) şifre sormadan geçilir; bir kez denenir ki döngüye girmesin.
  if (await readKey().catch(() => null) && !sessionStorage.getItem('denendi')) {
    sessionStorage.setItem('denendi', '1')
    return enter()
  }
  $('form').hidden = false
  $('password').focus()
}

$('form').addEventListener('submit', async e => {
  e.preventDefault()
  $('message').textContent = ''
  $('open').disabled = true
  $('open').textContent = t.busy
  try {
    // GitHub dosyaları 10 dakika önbellekte tutar; soru işaretli adres her zaman güncel dosyayı getirir.
    const fresh = '?' + Date.now()
    const [info, sample] = await Promise.all([
      fetch(new URL('anahtar.json' + fresh, base), { cache: 'no-cache' }).then(r => r.json()),
      fetch(new URL('d/liste.bin' + fresh, base), { cache: 'no-cache' }).then(r => r.arrayBuffer()),
    ])
    const text = $('password').value.trim().toLowerCase()
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(text), 'PBKDF2', false, ['deriveKey'])
    const salt = Uint8Array.from(atob(info.salt), c => c.charCodeAt(0))
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: info.iterations }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt'])
    try { await decrypt(key, sample) } catch { $('message').textContent = t.wrong; $('password').select(); return }
    await saveKey(key)
    sessionStorage.setItem('denendi', '1')
    await enter()
  } catch {
    $('message').textContent = t.offline
  } finally {
    $('open').disabled = false
    $('open').textContent = t.open
  }
})
start()
