// modul/hiburan/index.js — Hiburan kecil: lempar koin, kerang ajaib, translator Omke Gams, easter egg, kontak owner
// Dipindahkan dari virgobot.js tanpa perubahan perilaku. Modul ini dimuat otomatis oleh loader (folder modul/).
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice) dan galatnya ditangani sama seperti perintah inti. Fungsi/variabel inti diambil lewat api.core.

module.exports = (api) => {
  const core = api.core

  // --- Omke Gams -----------------------------------------------------------
  // .omkegams  : kata biasa -> bahasa Omke Gams (gabungan semua tahap)
  // .omkegamstl: hasil .omkegams -> kata semula
  //
  // Tahap: akhiran "nya" -> ".x", sisip "m" setelah hampir setiap vokal,
  // lalu b/p/f -> v. Karena b/p/f semuanya menjadi v (tidak bisa dibedakan
  // lagi), hasil .omkegams disimpan di memo per kata supaya .omkegamstl bisa
  // mengembalikannya persis. Tanpa memo, v dikembalikan sebagai b (tebakan).
  const WORD = /[A-Za-z]+/g
  const VOWEL = /[aeiouAEIOU]/
  const LETTER = /[A-Za-z]/
  const MAX_TEXT = 2000
  const MEMO_MAX = 1000
  const memo = new Map()
  const textMemo = new Map()

  const isVowel = (ch) => VOWEL.test(ch)
  const isLetter = (ch) => LETTER.test(ch)
  const isUpper = (ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase()
  const jumlahVokal = (word) => (word.match(/[aeiouAEIOU]/g) || []).length

  // Pengecualian dari teks contoh pengguna (bentuknya tidak ikut aturan umum,
  // mis. "sambil" tanpa m setelah i, "sana" dengan m di akhir). Nilai ditulis
  // huruf kecil; kapital di awal kata asli ditiru saat dipakai.
  const KHUSUS = new Map([
    ['sambil', 'sammvil'],
    ['berdaya', 'vemrdamyam'],
    ['kesempatan', 'kemsemvamtamn'],
    ['membawa', 'memmvawa'],
    ['rahasianya', 'ramhamsimamnyam'],
    ['kembali', 'kemmvaliers'],
    ['terbuka', 'temrmvuka'],
    ['sana', 'samnam'],
    ['berbalut', 'vemrmvalut'],
    ['ambatron', 'ammvatron'],
  ])

  const KHUSUS_BALIK = new Map([...KHUSUS].map(([asli, hasil]) => [hasil, asli]))

  function tiruKapital(asli, hasil) {
    if (!asli || !hasil) return hasil
    return isUpper(asli[0]) ? hasil[0].toUpperCase() + hasil.slice(1) : hasil
  }

  function memoSet(map, k, v) {
    if (!k) return
    if (map.has(k)) map.delete(k)
    map.set(k, v)
    if (map.size > MEMO_MAX) map.delete(map.keys().next().value)
  }

  // Akhiran "nya" (boleh berulang) -> ".x". "punyanya" -> "pu.x.x".
  function pisahNya(word) {
    let base = word
    let suffix = ''
    while (/nya$/i.test(base)) {
      const tail = base.slice(-3)
      suffix = (tail[0] === 'N' ? '.X' : '.x') + suffix
      base = base.slice(0, -3)
    }
    return { base, suffix }
  }

  // Sisip "m" setelah vokal (gaya teks Omke Gams yang lebih padat).
  // Contoh: "makanan" -> "mamkamn", "matahari" -> "mamtamhamri",
  // "sebuah" -> "semvumamh", "sambil" -> "sammvil".
  // Vokal terakhir tidak disisipi, huruf "m" alami tidak digandakan
  // kecuali m itu coda suku kata (diikuti konsonan lain).
  function sisipM(word) {
    let out = ''
    for (let i = 0; i < word.length; i++) {
      const ch = word[i]
      out += ch
      if (!isVowel(ch)) continue
      const next = word[i + 1]
      if (!next || !isLetter(next)) continue
      const prev = word[i - 1]
      // Vokal kedua dari pasangan sama (aa, ii, ...) tidak disisipi.
      if (prev && prev.toLowerCase() === ch.toLowerCase()) continue
      if (isVowel(next)) {
        // Vokal berbeda: sisip kalau vokal kedua bukan huruf terakhir.
        if (next.toLowerCase() === ch.toLowerCase()) continue
        if (i + 2 >= word.length) continue
        out += 'm'
        continue
      }
      if (next === 'm' || next === 'M') {
        const after = word[i + 2]
        if (after && isLetter(after) && !isVowel(after)) out += 'm'
        continue
      }
      out += 'm'
    }
    return out
  }

  // b/p/f -> v (selalu huruf kecil, mengikuti contoh teks).
  function memeers(word) {
    return word.replace(/[bpfBPF]/g, 'v')
  }

  // Akhiran khas: kata huruf kecil berakhiran i/k -> "ers";
  // kata berawalan kapital berakhiran i -> "m" (mis. Ironi -> Imromnim).
  function akhiran(word) {
    const last = word[word.length - 1]
    const upper = isUpper(word[0])
    if (last === 'i' || last === 'I') {
      if (upper) return 'm'
      return jumlahVokal(word) >= 2 ? 'ers' : ''
    }
    if (last === 'k' || last === 'K') return 'ers'
    return ''
  }

  function ubahKata(word) {
    const { base, suffix } = pisahNya(word)
    if (suffix) {
      // Kata berakhiran "nya": basis dibiarkan utuh, hanya "nya" -> ".x".
      return base + suffix
    }
    return memeers(sisipM(word)) + akhiran(word)
  }

  function omkeGams(text) {
    return text.replace(WORD, (word) => {
      const khusus = KHUSUS.get(word.toLowerCase())
      if (khusus !== undefined) {
        const hasil = tiruKapital(word, khusus)
        memoSet(memo, hasil, word)
        return hasil
      }
      const { base, suffix } = pisahNya(word)
      const hasil = ubahKata(word)
      if (suffix) {
        if (base) memoSet(memo, base, base)
      } else {
        memoSet(memo, hasil, word)
      }
      return hasil
    })
  }

  function balikV(word) {
    return word.replace(/[vV]/g, 'b')
  }

  // Cari kata asli dengan membuang sebagian "m" yang berada setelah vokal.
  // Dipakai hanya kalau hasil tidak ada di memo (mis. teks dari luar).
  function combo(indices, r, start, picked, base, target, best) {
    if (best.done) return
    if (picked.length === r) {
      const drop = new Set(picked)
      let calon = ''
      for (let i = 0; i < base.length; i++) if (!drop.has(i)) calon += base[i]
      if (ubahKata(calon) === target) {
        best.done = true
        best.value = calon
      }
      return
    }
    for (let i = start; i <= indices.length - (r - picked.length); i++) {
      picked.push(indices[i])
      combo(indices, r, i + 1, picked, base, target, best)
      picked.pop()
      if (best.done) return
    }
  }

  function tebakDari(base, target) {
    const indices = []
    for (let i = 1; i < base.length; i++) {
      if ((base[i] === 'm' || base[i] === 'M') && isVowel(base[i - 1])) indices.push(i)
    }
    if (indices.length > 16) return null
    for (let r = 0; r <= indices.length; r++) {
      const best = { done: false, value: '' }
      combo(indices, r, 0, [], base, target, best)
      if (best.done) return best.value
    }
    return null
  }

  function tebakAsli(word) {
    const khusus = KHUSUS_BALIK.get(word.toLowerCase())
    if (khusus !== undefined) return tiruKapital(word, khusus)
    const dasar = balikV(word)
    // Buang dulu akhiran khas (ers / m pada kata kapital berakhiran i),
    // baru coba tanpa akhiran. Urutan ini penting supaya "Imromnim"
    // kembali menjadi "Ironi", bukan "Ironim".
    const kandidat = []
    if (/ers$/.test(dasar)) kandidat.push(dasar.slice(0, -3))
    if (/^[A-Z]/.test(dasar) && /i[mM]$/.test(dasar)) kandidat.push(dasar.slice(0, -1))
    kandidat.push(dasar)
    for (const base of kandidat) {
      const hasil = tebakDari(base, word)
      if (hasil !== null) return hasil
    }
    return dasar
  }

  function omkeGamsTL(text) {
    const utuh = textMemo.get(text)
    if (utuh !== undefined) return utuh
    const hasil = text.replace(WORD, (word) => memo.get(word) ?? tebakAsli(word))
    return hasil.replace(/\.x/g, 'nya').replace(/\.X/g, 'Nya')
  }

  function quotedText(m) {
    const q = m.extendedTextMessage?.contextInfo?.quotedMessage
    return String(q?.conversation || q?.extendedTextMessage?.text || '').trim()
  }

  // .omkegams
  async function cmd_omkegams(mctx) {
    const { arg, m, from, reply } = mctx
    const { log } = core
    const teks = String(arg || '').trim() || quotedText(m)
    if (!teks) return reply('Gunakan: *.omkegams <kata>*\nBisa juga reply pesan lalu ketik *.omkegams*')
    if (teks.length > MAX_TEXT) return reply(`❌ Teks terlalu panjang (${teks.length} karakter). Maksimal ${MAX_TEXT}.`)
    log(`🔤 .omkegams dari ${from}`)
    const hasil = omkeGams(teks)
    memoSet(textMemo, hasil, teks)
    return reply(hasil)
  }

  // .omkegamstl
  async function cmd_omkegamstl(mctx) {
    const { arg, m, from, reply } = mctx
    const { log } = core
    const teks = String(arg || '').trim() || quotedText(m)
    if (!teks) return reply('Gunakan: *.omkegamstl <kata>*\nBisa juga reply pesan hasil *.omkegams* lalu ketik *.omkegamstl*')
    if (teks.length > MAX_TEXT) return reply(`❌ Teks terlalu panjang (${teks.length} karakter). Maksimal ${MAX_TEXT}.`)
    log(`🔤 .omkegamstl dari ${from}`)
    return reply(omkeGamsTL(teks))
  }

  // .fc
  async function cmd_fc(mctx) {
    const { from, reply } = mctx
    const { log } = core
    const hasil = Math.random() < 0.5 ? 'Kepala!' : 'Ekor!'
    log(`🪙 Lempar koin dari ${from}: ${hasil}`)
    return reply(`🪙 ${hasil}`)
  }

  // .rawr
  async function cmd_rawr(mctx) {
    const { reply } = mctx
    return reply('arrrrrhh 🦖')
  }

  // .kontakowner
  async function cmd_kontakowner(mctx) {
    const { reply } = mctx
    const { KONTAK_OWNER_TEXT } = core
    return reply(KONTAK_OWNER_TEXT)
  }

  // .apelbusuk
  async function cmd_apelbusuk(mctx) {
    const { reply } = mctx
    return reply('https://youtu.be/FtutLA63Cp8')
  }

  // .kerangajaib
  async function cmd_kerangajaib(mctx) {
    const { arg, from, reply } = mctx
    const { log } = core
    if (!arg) return reply('Gunakan: *.kerangajaib <pertanyaan>*')
    const jawaban = ['Mungkin suatu hari', 'Tidak mungkin', 'Coba tanya lagi', 'Aku rasa tidak', 'Ya', 'Tidak']
    log(`🐚 Kerang ajaib dari ${from}: ${arg}`)
    return reply(`🐚 ${jawaban[Math.floor(Math.random() * jawaban.length)]}`)
  }

  // .ragnamok
  async function cmd_ragnamok(mctx) {
    const { reply } = mctx
    return reply('Maaf, fitur ini belum dan tidak akan pernah dibuat karena ragnamok atau spam dengan stiker jomok itu tuh anu, ga baik.')
  }

  const HANDLERS = {
    '.fc': cmd_fc,
    '.rawr': cmd_rawr,
    '.kontakowner': cmd_kontakowner,
    '.apelbusuk': cmd_apelbusuk,
    '.kerangajaib': cmd_kerangajaib,
    '.omkegams': cmd_omkegams,
    '.omkegamstl': cmd_omkegamstl,
    '.ragnamok': cmd_ragnamok,
  }

  return {
    name: 'hiburan',
    menuOrder: 10,
    menus: {
      hiburan: `▸ *.fc* — lempar koin
▸ *.kerangajaib <tanya>* — tanya kerang ajaib
▸ *.apelbusuk* — kirim tautan video
▸ *.omkegams <kata>* — ubah kata ke bahasa Omke Gams
▸ *.omkegamstl <kata>* — kembalikan kata Omke Gams ke kata semula
☢️ *.ragnamok <nomor>* — Spam nomor orang dengan stiker jomok`,
      lainnya: `▸ *.kontakowner* — kontak owner & lapor bug`,
      rahasia: `▸ *.rawr* — easter egg (semua orang)`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
