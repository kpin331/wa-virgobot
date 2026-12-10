// modul/tebakbendera/index.js — tebak bendera negara dari emoji, hanya di grup aktif (state di memori saja)
const TIME_MS = 60 * 1000
const HINT_AT_MS = 30 * 1000
const NEXT_DELAY_MS = 6 * 1000
const REWARD_WALLET = 2000
const REWARD_XP = 15
const REWARD_PER_HOUR = 20
const HOUR_MS = 60 * 60 * 1000

// flag|nama resmi;alias1;alias2|petunjuk wilayah/ibu kota
const RAW = `🇮🇩|Indonesia|Asia Tenggara, ibu kota Jakarta / Nusantara
🇯🇵|Jepang;Japan;Nippon|Asia Timur, ibu kota Tokyo
🇰🇷|Korea Selatan;Korsel;South Korea|Asia Timur, ibu kota Seoul
🇰🇵|Korea Utara;Korut;North Korea|Asia Timur, ibu kota Pyongyang
🇨🇳|Tiongkok;Cina;China;RRC|Asia Timur, ibu kota Beijing
🇲🇾|Malaysia|Asia Tenggara, ibu kota Kuala Lumpur
🇸🇬|Singapura;Singapore|Asia Tenggara, negara kota
🇹🇭|Thailand;Muangthai|Asia Tenggara, ibu kota Bangkok
🇻🇳|Vietnam|Asia Tenggara, ibu kota Hanoi
🇵🇭|Filipina;Philippines|Asia Tenggara, ibu kota Manila
🇧🇳|Brunei Darussalam;Brunei|Asia Tenggara, ibu kota Bandar Seri Begawan
🇰🇭|Kamboja;Cambodia|Asia Tenggara, ibu kota Phnom Penh
🇱🇦|Laos|Asia Tenggara, ibu kota Vientiane
🇲🇲|Myanmar;Burma|Asia Tenggara, ibu kota Naypyidaw
🇹🇱|Timor Leste;Timor Timur|Asia Tenggara, ibu kota Dili
🇮🇳|India|Asia Selatan, ibu kota New Delhi
🇵🇰|Pakistan|Asia Selatan, ibu kota Islamabad
🇧🇩|Bangladesh|Asia Selatan, ibu kota Dhaka
🇱🇰|Sri Lanka|Asia Selatan, negara pulau di selatan India
🇳🇵|Nepal|Asia Selatan, terkenal dengan Pegunungan Himalaya
🇸🇦|Arab Saudi;Saudi Arabia|Timur Tengah, ibu kota Riyadh
🇦🇪|Uni Emirat Arab;UEA;UAE|Timur Tengah, terkenal dengan Dubai & Abu Dhabi
🇶🇦|Qatar|Timur Tengah, tuan rumah Piala Dunia 2022
🇰🇼|Kuwait|Timur Tengah, ibu kota Kuwait City
🇹🇷|Turki;Turkey;Turkiye|Lintas Asia-Eropa, ibu kota Ankara
🇮🇷|Iran;Persia|Timur Tengah, ibu kota Teheran
🇮🇶|Irak;Iraq|Timur Tengah, ibu kota Baghdad
🇵🇸|Palestina;Palestine|Timur Tengah, beribu kota Yerusalem Timur
🇯🇴|Yordania;Jordan|Timur Tengah, terkenal dengan kota kuno Petra
🇦🇺|Australia|Oseania, ibu kota Canberra
🇳🇿|Selandia Baru;New Zealand|Oseania, ibu kota Wellington
🇺🇸|Amerika Serikat;Amerika;AS;USA;US|Amerika Utara, ibu kota Washington, D.C.
🇨🇦|Kanada;Canada|Amerika Utara, terkenal dengan daun mapel
🇲🇽|Meksiko;Mexico|Amerika Utara, ibu kota Mexico City
🇧🇷|Brasil;Brazil|Amerika Selatan, ibu kota Brasilia
🇦🇷|Argentina|Amerika Selatan, ibu kota Buenos Aires
🇨🇱|Chili;Chile|Amerika Selatan, memanjang di barat Andes
🇨🇴|Kolombia;Colombia|Amerika Selatan, ibu kota Bogota
🇵🇪|Peru|Amerika Selatan, terkenal dengan Machu Picchu
🇻🇪|Venezuela|Amerika Selatan, ibu kota Caracas
🇨🇺|Kuba;Cuba|Karibia, ibu kota Havana
🇯🇲|Jamaika;Jamaica|Karibia, terkenal dengan musik reggae
🇬🇧|Inggris;Britania Raya;UK;United Kingdom|Eropa Barat, ibu kota London
🇫🇷|Prancis;Perancis;France|Eropa Barat, ibu kota Paris
🇩🇪|Jerman;Germany|Eropa Tengah, ibu kota Berlin
🇮🇹|Italia;Italy|Eropa Selatan, ibu kota Roma
🇪🇸|Spanyol;Spain|Eropa Selatan, ibu kota Madrid
🇵🇹|Portugal|Eropa Selatan, ibu kota Lisbon
🇳🇱|Belanda;Netherlands;Holland|Eropa Barat, ibu kota Amsterdam
🇧🇪|Belgia;Belgium|Eropa Barat, ibu kota Brussel
🇨🇭|Swiss;Switzerland|Eropa Tengah, terkenal dengan pegunungan Alpen & jam tangan
🇦🇹|Austria|Eropa Tengah, ibu kota Wina
🇸🇪|Swedia;Sweden|Eropa Utara (Skandinavia), ibu kota Stockholm
🇳🇴|Norwegia;Norway|Eropa Utara (Skandinavia), ibu kota Oslo
🇫🇮|Finlandia;Finland|Eropa Utara, ibu kota Helsinki
🇩🇰|Denmark|Eropa Utara, ibu kota Kopenhagen
🇮🇸|Islandia;Iceland|Eropa Utara, negara pulau vulkanik
🇮🇪|Irlandia;Ireland|Eropa Barat, ibu kota Dublin
🇵🇱|Polandia;Poland|Eropa Tengah, ibu kota Warsawa
🇨🇿|Ceko;Republik Ceko;Czechia;Czech|Eropa Tengah, ibu kota Praha
🇭🇺|Hungaria;Hungary|Eropa Tengah, ibu kota Budapest
🇬🇷|Yunani;Greece|Eropa Selatan, ibu kota Athena
🇷🇺|Rusia;Russia|Eropa Timur & Asia Utara, ibu kota Moskow
🇺🇦|Ukraina;Ukraine|Eropa Timur, ibu kota Kyiv
🇭🇷|Kroasia;Croatia|Eropa Tenggara, terkenal dengan jersey kotak-kotak
🇷🇸|Serbia|Eropa Tenggara, ibu kota Beograd
🇷🇴|Rumania;Romania|Eropa Tenggara, ibu kota Bukares
🇻🇦|Vatikan;Vatican|Negara terkecil di dunia, dikelilingi Roma
🇪🇬|Mesir;Egypt|Afrika Utara, terkenal dengan Piramida & Sungai Nil
🇲🇦|Maroko;Morocco|Afrika Utara, ibu kota Rabat
🇳🇬|Nigeria|Afrika Barat, negara berpenduduk terbanyak di Afrika
🇿🇦|Afrika Selatan;Afsel;South Africa|Afrika bagian selatan, memiliki tiga ibu kota
🇰🇪|Kenya|Afrika Timur, terkenal dengan wisata safari
🇬🇭|Ghana|Afrika Barat, ibu kota Accra
🇪🇹|Ethiopia|Afrika Timur, ibu kota Addis Ababa`

const ENTRIES = RAW.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const [flag, rawNames, ...h] = l.split('|')
  const names = rawNames.split(';').map((s) => s.trim()).filter(Boolean)
  return { flag: flag.trim(), name: names[0], names, hint: h.join('|').trim() }
}).filter((e) => e.flag && e.names.length && e.hint)

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')

module.exports = (api) => {
  const games = new Map()
  const lastEnd = new Map()
  const bags = new Map()
  const lastFlag = new Map()
  const hourly = new Map()

  function nextEntry(jid) {
    let bag = bags.get(jid)
    if (!bag || !bag.length) {
      bag = ENTRIES.slice()
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]] }
      const lf = lastFlag.get(jid)
      if (bag.length > 1 && bag[bag.length - 1].flag === lf) { const t = bag[0]; bag[0] = bag[bag.length - 1]; bag[bag.length - 1] = t }
      bags.set(jid, bag)
    }
    const e = bag.pop()
    lastFlag.set(jid, e.flag)
    return e
  }

  const say = async (jid, content) => {
    const sock = api.getSock()
    if (!sock) return
    try { await sock.sendMessage(jid, content) } catch (e) { api.log(`⚠️ tebakbendera: gagal kirim ke ${jid} (${String(e.message).split('\n')[0]})`) }
  }

  function clearGame(jid) {
    const g = games.get(jid)
    if (!g) return null
    clearTimeout(g.t1); clearTimeout(g.t2)
    games.delete(jid)
    lastEnd.set(jid, Date.now())
    if (api.quiz) api.quiz.end(jid, 'tebakbendera')
    return g
  }

  function startGame(jid) {
    const entry = nextEntry(jid)
    const g = { entry, started: Date.now(), t1: null, t2: null }
    g.t1 = setTimeout(() => {
      if (games.get(jid) !== g) return
      const w = entry.name.replace(/\s+/g, '')
      say(jid, { text: `💡 *PETUNJUK TAMBAHAN*\n${api.THIN}\n🌍 ${entry.hint}\n🔤 ${w.length} huruf, diawali huruf *${entry.name[0].toUpperCase()}*\n⏱️ Sisa waktu ${Math.round((TIME_MS - HINT_AT_MS) / 1000)} detik` })
    }, HINT_AT_MS)
    g.t2 = setTimeout(() => {
      if (games.get(jid) !== g) return
      clearGame(jid)
      say(jid, { text: `⌛ *WAKTU HABIS*\n${api.THIN}\nBendera ${entry.flag} adalah: *${entry.name.toUpperCase()}*\nKetik *.tebakbendera* untuk soal baru.` })
    }, TIME_MS)
    if (g.t1.unref) { g.t1.unref(); g.t2.unref() }
    games.set(jid, g)
    return g
  }

  function giveReward(key) {
    if (!key) return { note: '📝 Belum terdaftar, jadi tanpa hadiah. Ketik *.daftar* untuk ikut dapat hadiah.' }
    const rec = api.userData[key]
    if (!rec) return { note: '📝 Belum terdaftar, jadi tanpa hadiah. Ketik *.daftar* untuk ikut dapat hadiah.' }
    if (api.judolGet(key)?.sudahmati) return { note: '👻 Arwah tidak menerima hadiah.' }
    const now = Date.now()
    const list = (hourly.get(key) || []).filter((t) => now - t < HOUR_MS)
    if (list.length >= REWARD_PER_HOUR) { hourly.set(key, list); return { note: `⏳ Batas hadiah ${REWARD_PER_HOUR}x per jam tercapai, kali ini tanpa hadiah.` } }
    list.push(now); hourly.set(key, list)
    const before = rec.wallet
    rec.wallet = Math.min(api.WALLET_MAX, before + REWARD_WALLET)
    const r = api.level?.addXp(key, REWARD_XP)
    api.userSave()
    return { wallet: rec.wallet - before, xp: r ? REWARD_XP : 0, levelUp: r?.levelUp || null, rec }
  }

  async function run(c) {
    const { isGroup, jid, arg, reply } = c
    if (!isGroup) return reply('❌ *.tebakbendera* hanya bisa dimainkan di grup.')
    const sub = arg.split(/\s+/)[0].toLowerCase()
    if (sub === 'nyerah' || sub === 'menyerah' || sub === 'skip') {
      const g = clearGame(jid)
      if (!g) return reply('ℹ️ Tidak ada soal tebak bendera yang sedang berjalan.')
      return reply(`🏳️ *MENYERAH*\n${api.THIN}\nBendera ${g.entry.flag} adalah: *${g.entry.name.toUpperCase()}*\nKetik *.tebakbendera* untuk soal baru.`)
    }
    const cur = games.get(jid)
    if (cur) {
      const sisa = Math.max(1, Math.ceil((TIME_MS - (Date.now() - cur.started)) / 1000))
      return reply(`🚩 Masih ada soal berjalan: ${cur.entry.flag}\n⏱️ Sisa ${sisa} detik. Jawab langsung di chat, atau *.tebakbendera nyerah*.`)
    }
    const wait = NEXT_DELAY_MS - (Date.now() - (lastEnd.get(jid) || 0))
    if (wait > 0) return reply(`⏳ Tunggu ${Math.ceil(wait / 1000)} detik lagi untuk soal baru.`)
    if (api.quiz) {
      const q = api.quiz.tryStart(jid, 'tebakbendera')
      if (!q.ok) return reply(`⏳ Grup ini masih bermain *${q.game}*. Selesaikan dulu sebelum *.tebakbendera*.`)
    }
    const g = startGame(jid)
    api.log(`🚩 tebakbendera dimulai di ${jid}: ${g.entry.name}`)
    return reply(`🚩 *TEBAK BENDERA*\n${api.THIN}\nNegara apakah ini?\n\n${g.entry.flag}\n\n⏱️ Waktu ${TIME_MS / 1000} detik. Jawab langsung di chat, tanpa perintah!\n🎁 Hadiah: ${api.rp(REWARD_WALLET)} + ${REWARD_XP} XP (perlu .daftar)`)
  }

  async function onText(c) {
    if (!c.isGroup) return false
    const g = games.get(c.jid)
    if (!g) return false
    if (c.text.length > 60) return false
    const guess = norm(c.text)
    if (!guess || !g.entry.names.some((n) => norm(n) === guess)) return false
    if (!clearGame(c.jid)) return false
    let key = null
    try { const me = await api.playerSelf(c); key = me.key } catch (e) { api.log(`⚠️ tebakbendera: identitas pemenang gagal (${String(e.message).split('\n')[0]})`) }
    const rw = giveReward(key)
    const winner = c.msg.key.participant || c.msg.key.remoteJid
    let t = `🎉 *BENAR!*\n${api.THIN}\n@${api.num(winner)} menebak ${g.entry.flag} *${g.entry.name.toUpperCase()}*`
    if (rw.wallet) t += `\n💰 +${api.rp(rw.wallet)}${rw.xp ? `  ✨ +${rw.xp} XP` : ''}`
    else if (rw.note) t += `\n${rw.note}`
    if (rw.levelUp) t += `\n\n${api.level.levelUpText(rw.rec, rw.levelUp)}`
    t += '\n\nKetik *.tebakbendera* untuk soal baru.'
    api.log(`🚩 tebakbendera dijawab ${key || winner}: ${g.entry.name}`)
    await c.send({ text: t, mentions: [winner] }, { quoted: c.msg })
    return true
  }

  return {
    name: 'tebakbendera',
    menuOrder: 71,
    menus: {
      game: `▸ *.tebakbendera* — tebak negara dari bendera, 60 dtk, Rp2.000 + 15 XP`,
    },
    cmds: ['.tebakbendera'],
    run,
    onText,
    flush: () => { for (const jid of [...games.keys()]) clearGame(jid) },
    _sim: { ENTRIES, norm, games, nextEntry },
  }
}
