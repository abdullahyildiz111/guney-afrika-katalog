// Giriş sayfası ve service worker ortak kullanır. Anahtar cihazda dışarı alınamayan biçimde saklanır; şifrenin kendisi saklanmaz.
const DB = 'ga-katalog-anahtar'
const store = (mode, run) => new Promise((resolve, reject) => {
  const open = indexedDB.open(DB, 1)
  open.onupgradeneeded = () => open.result.createObjectStore('k')
  open.onerror = () => reject(open.error)
  open.onsuccess = () => {
    const tx = open.result.transaction('k', mode), req = run(tx.objectStore('k'))
    tx.oncomplete = () => { open.result.close(); resolve(req.result) }
    tx.onerror = tx.onabort = () => { open.result.close(); reject(tx.error) }
  }
})
const readKey = () => store('readonly', s => s.get('key'))
const saveKey = key => store('readwrite', s => s.put(key, 'key'))
const forgetKey = () => store('readwrite', s => s.delete('key'))

// Dosya = 12 bayt IV + AES-GCM şifreli içerik; yanlış anahtarda ya da değiştirilmiş dosyada hata verir.
const decrypt = (key, data) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12))
