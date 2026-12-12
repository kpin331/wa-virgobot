// modul/_inti/apicadangan.js — klien API cadangan yang dipakai modul hd, rembg, dan ai.
// Aturan main bot: LOKAL dulu, API hanya opsi kedua. File ini hanya mengurus sisi API; tidak membaca pengaturan sendiri
// (nilai dikirim oleh pemanggil dari pengaturan.ini) dan tidak bergantung pada file lain.
// Key API TIDAK pernah dimasukkan ke pesan galat (lihat `bersih`).

const DEFAULT_MAKS_HASIL = 40 * 1024 * 1024 // batas ukuran gambar hasil API bawaan (byte); pemanggil boleh mengirim o.maksHasil
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta' // alamat resmi Gemini bila ai_api_url dikosongkan

const isImg = (b) => {
  if (!b || b.length < 12) return null
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png'
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg'
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  return null
}

// Hapus key + potong supaya aman jadi pesan galat/log
function bersih(msg, key) {
  let t = String(msg || '').split('\n')[0]
  if (key) t = t.split(key).join('***')
  return t.slice(0, 160)
}

function bikinGalat(pesan, key, extra) {
  return Object.assign(new Error(bersih(pesan, key)), extra)
}

// "a=1&b=2" -> [['a','1'],['b','2']]
function parseParam(s) {
  return String(s || '').split('&').map((x) => x.trim()).filter(Boolean).map((x) => {
    const i = x.indexOf('=')
    return i < 0 ? [x, ''] : [x.slice(0, i), x.slice(i + 1)]
  })
}

// Ambil nilai di JSON lewat jalur "data.url" / "result.0.image"
function ambilJalur(obj, jalur) {
  let cur = obj
  for (const k of String(jalur).split('.').filter(Boolean)) {
    if (cur == null) return undefined
    cur = cur[k]
  }
  return cur
}

// Cari link gambar atau base64 di JSON (kunci yang lazim didahulukan)
const KUNCI_UTAMA = ['url', 'image', 'image_url', 'output', 'result', 'output_url', 'result_url', 'data', 'file', 'link', 'img', 'b64_json', 'base64']
function cariGambar(node, depth = 0) {
  if (node == null || depth > 6) return null
  if (typeof node === 'string') {
    const t = node.trim()
    if (/^https?:\/\/\S+$/i.test(t)) return { url: t }
    if (/^data:image\/[a-z+.-]+;base64,/i.test(t)) return { b64: t.replace(/^data:[^,]+,/, '') }
    if (t.length > 400 && /^[A-Za-z0-9+/=\r\n]+$/.test(t)) return { b64: t }
    return null
  }
  if (Array.isArray(node)) {
    for (const x of node) { const r = cariGambar(x, depth + 1); if (r) return r }
    return null
  }
  if (typeof node === 'object') {
    const keys = Object.keys(node)
    const urut = [...KUNCI_UTAMA.filter((k) => keys.includes(k)), ...keys.filter((k) => !KUNCI_UTAMA.includes(k))]
    for (const k of urut) { const r = cariGambar(node[k], depth + 1); if (r) return r }
  }
  return null
}

async function bacaBatas(res, key, maks) {
  const len = Number(res.headers.get('content-length') || 0)
  if (len > maks) throw bikinGalat('hasil API terlalu besar', key)
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length > maks) throw bikinGalat('hasil API terlalu besar', key)
  return buf
}

async function unduhHasil(url, timeoutMs, key, maks) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw bikinGalat(`unduh hasil API gagal (HTTP ${res.status})`, key)
  return bacaBatas(res, key, maks)
}

// Kirim satu gambar ke API (POST multipart). Mengembalikan { buf, ext } gambar hasil.
// o: { url, key, header, awalan, field, param, hasil, buf, mime, nama, timeoutMs, maksHasil }
async function postGambar(o) {
  if (!o.url) throw bikinGalat('API belum diisi', o.key, { kode: 'kosong' })
  const maks = Number(o.maksHasil) > 0 ? Number(o.maksHasil) : DEFAULT_MAKS_HASIL
  const form = new FormData()
  for (const [k, v] of parseParam(o.param)) form.append(k, v)
  form.append(o.field || 'image', new Blob([o.buf], { type: o.mime || 'image/png' }), o.nama || 'gambar.png')
  const headers = { Accept: 'image/*, application/json' }
  if (o.key) headers[o.header || 'Authorization'] = [o.awalan, o.key].filter(Boolean).join(' ')
  let res
  try {
    res = await fetch(o.url, { method: 'POST', headers, body: form, signal: AbortSignal.timeout(o.timeoutMs) })
  } catch (e) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') throw bikinGalat('API melewati batas waktu', o.key)
    throw bikinGalat(`API tidak bisa dihubungi (${e.cause?.code || e.message})`, o.key)
  }
  if (!res.ok) {
    let det = ''
    try { det = (await res.text()).replace(/\s+/g, ' ').slice(0, 100) } catch {}
    throw bikinGalat(`API menolak (HTTP ${res.status}${det ? ': ' + det : ''})`, o.key)
  }
  const buf = await bacaBatas(res, o.key, maks)
  let ext = isImg(buf)
  if (ext) return { buf, ext }
  // Bukan gambar langsung -> anggap JSON
  let json
  try { json = JSON.parse(buf.toString('utf8')) } catch { throw bikinGalat('balasan API bukan gambar maupun JSON', o.key) }
  const target = o.hasil ? ambilJalur(json, o.hasil) : cariGambar(json)
  const hit = o.hasil ? cariGambar(target) : target
  if (!hit) throw bikinGalat(o.hasil ? `jalur hasil "${o.hasil}" tidak berisi gambar` : 'JSON API tidak berisi link/base64 gambar', o.key)
  const out = hit.b64 ? Buffer.from(hit.b64, 'base64') : await unduhHasil(hit.url, o.timeoutMs, o.key, maks)
  ext = isImg(out)
  if (!ext) throw bikinGalat('hasil API bukan gambar yang valid', o.key)
  return { buf: out, ext }
}

// Chat kompatibel OpenAI. o: { url, key, model, messages, temperature, maxTokens, signal }
async function chatOpenAI(o) {
  if (!o.url) throw bikinGalat('API belum diisi', o.key, { kode: 'kosong' })
  if (!o.model) throw bikinGalat('ai_api_model belum diisi', o.key, { kode: 'kosong' })
  const url = /\/chat\/completions\/?$/.test(o.url) ? o.url : o.url.replace(/\/+$/, '') + '/chat/completions'
  const headers = { 'Content-Type': 'application/json' }
  if (o.key) headers.Authorization = `Bearer ${o.key}`
  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: o.model, messages: o.messages, temperature: o.temperature, max_tokens: o.maxTokens, stream: false }),
      signal: o.signal,
    })
  } catch (e) {
    if (o.signal?.aborted) throw bikinGalat('API melewati batas waktu', o.key, { dibatalkan: true })
    throw bikinGalat(`API tidak bisa dihubungi (${e.cause?.code || e.message})`, o.key)
  }
  let data = null
  try { data = await res.json() } catch {}
  if (!res.ok) {
    const det = data?.error?.message || data?.error || data?.message || ''
    throw bikinGalat(`API menolak (HTTP ${res.status}${det ? ': ' + (typeof det === 'string' ? det : JSON.stringify(det)) : ''})`, o.key)
  }
  const c = data?.choices?.[0]?.message?.content
  const text = Array.isArray(c) ? c.map((x) => x?.text || '').join('') : String(c || '')
  return text.trim()
}

// Chat API resmi Google Gemini (bukan mode "kompatibel OpenAI").
// o: { url, key, model, messages, temperature, maxTokens, signal }
// url boleh kosong -> memakai alamat resmi. Kalau url sudah berisi ":generateContent", dipakai apa adanya.
async function chatGemini(o) {
  if (!o.key) throw bikinGalat('kunci Gemini (ai_api_key) belum diisi', o.key, { kode: 'kosong' })
  if (!o.model) throw bikinGalat('ai_api_model belum diisi (contoh: gemini-2.5-flash)', o.key, { kode: 'kosong' })
  const model = String(o.model).trim().replace(/^models\//, '')
  const base = String(o.url || GEMINI_BASE).replace(/\/+$/, '')
  const url = /:generateContent\/?$/i.test(base) ? base : `${base}/models/${encodeURIComponent(model)}:generateContent`
  const system = (o.messages || []).filter((m) => m.role === 'system').map((m) => String(m.content || '')).join('\n\n').trim()
  const contents = (o.messages || []).filter((m) => m.role !== 'system').map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: String(m.content || '') }],
  }))
  const body = { contents }
  if (system) body.systemInstruction = { parts: [{ text: system }] }
  // "Thinking" Gemini ikut memakan jatah maxOutputTokens. Untuk 2.5 Flash dimatikan
  // supaya jawaban singkat tidak habis untuk penalaran tersembunyi; model lain diberi
  // ruang ekstra supaya jawaban tetap muncul.
  const flashNoThink = /^gemini-2\.5-flash(?!-lite)/i.test(model)
  const maxOut = flashNoThink ? o.maxTokens : Math.max(Number(o.maxTokens) || 0, 1024)
  body.generationConfig = { temperature: o.temperature, maxOutputTokens: maxOut }
  if (flashNoThink) body.generationConfig.thinkingConfig = { thinkingBudget: 0 }
  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': o.key },
      body: JSON.stringify(body),
      signal: o.signal,
    })
  } catch (e) {
    if (o.signal?.aborted) throw bikinGalat('API melewati batas waktu', o.key, { dibatalkan: true })
    throw bikinGalat(`API tidak bisa dihubungi (${e.cause?.code || e.message})`, o.key)
  }
  let data = null
  try { data = await res.json() } catch {}
  if (!res.ok) {
    const det = data?.error?.message || data?.error || data?.message || ''
    throw bikinGalat(`API menolak (HTTP ${res.status}${det ? ': ' + (typeof det === 'string' ? det : JSON.stringify(det)) : ''})`, o.key)
  }
  const block = data?.promptFeedback?.blockReason
  if (block) throw bikinGalat(`Gemini menolak menjawab (${block})`, o.key)
  const cand = data?.candidates?.[0]
  const text = (cand?.content?.parts || []).filter((p) => p && !p.thought).map((p) => p.text || '').join('').trim()
  if (!text && cand?.finishReason && cand.finishReason !== 'STOP') {
    throw bikinGalat(`Gemini berhenti tanpa jawaban (${cand.finishReason})`, o.key)
  }
  return text
}

module.exports = { postGambar, chatOpenAI, chatGemini, isImg, bersih, parseParam, cariGambar }
