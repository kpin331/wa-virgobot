// modul/tebakunsur/index.js — tebak nama unsur kimia dari lambang & nomor atom, hanya di grup aktif (state di memori saja)
const TIME_MS = 60 * 1000
const HINT_AT_MS = 30 * 1000
const NEXT_DELAY_MS = 6 * 1000
const REWARD_WALLET = 2500
const REWARD_XP = 15
const REWARD_PER_HOUR = 20
const HOUR_MS = 60 * 60 * 1000

// nomor|lambang|nama resmi;alias1;alias2|golongan|petunjuk
const RAW = `1|H|Hidrogen;Hydrogen|Nonlogam|Unsur paling ringan dan paling melimpah di alam semesta, penyusun air bersama oksigen
2|He|Helium|Gas Mulia|Gas ringan yang tidak mudah terbakar, biasa dipakai untuk mengisi balon terbang
3|Li|Litium;Lithium|Logam Alkali|Logam paling ringan, komponen utama baterai ponsel dan mobil listrik
4|Be|Berilium;Beryllium|Logam Alkali Tanah|Logam ringan beracun yang dipakai pada jendela sinar-X dan campuran logam dirgantara
5|B|Boron|Metaloid|Unsur semilogam penyusun kaca borosilikat (Pyrex) yang tahan panas
6|C|Karbon;Carbon|Nonlogam|Unsur dasar kehidupan, membentuk intan maupun grafit pada isi pensil
7|N|Nitrogen|Nonlogam|Gas yang menyusun sekitar 78% atmosfer Bumi
8|O|Oksigen;Oxygen|Nonlogam|Gas penting untuk pernapasan makhluk hidup dan pembakaran
9|F|Fluorin;Fluor;Fluorine|Halogen|Unsur paling elektronegatif, senyawanya sering ditambahkan ke pasta gigi
10|Ne|Neon|Gas Mulia|Gas mulia yang memancarkan cahaya merah-jingga terang pada lampu reklame
11|Na|Natrium;Sodium|Logam Alkali|Logam reaktif penyusun garam dapur (NaCl) bersama klorin
12|Mg|Magnesium|Logam Alkali Tanah|Logam ringan yang terbakar dengan cahaya putih terang, juga inti molekul klorofil
13|Al|Aluminium;Aluminum|Logam Pasca-transisi|Logam ringan tahan karat yang dipakai untuk badan pesawat dan kaleng minuman
14|Si|Silikon;Silicon|Metaloid|Unsur semikonduktor utama pembuat cip komputer dan sel surya
15|P|Fosfor;Phosphorus|Nonlogam|Unsur yang penting untuk DNA dan tulang, dulu dipakai pada kepala korek api
16|S|Belerang;Sulfur;Sulphur|Nonlogam|Padatan kuning berbau khas yang banyak ditemukan di kawah gunung berapi
17|Cl|Klorin;Klor;Chlorine|Halogen|Gas hijau kekuningan yang dipakai sebagai disinfektan air kolam renang dan pemutih
18|Ar|Argon|Gas Mulia|Gas mulia ketiga terbanyak di atmosfer Bumi (~0,93%), pengisi bola lampu pijar
19|K|Kalium;Potassium|Logam Alkali|Logam alkali reaktif yang banyak terkandung dalam pisang dan penting bagi saraf
20|Ca|Kalsium;Calcium|Logam Alkali Tanah|Mineral utama pembentuk tulang dan gigi serta penyusun batu kapur
22|Ti|Titanium|Logam Transisi|Logam sangat kuat namun ringan dan tahan korosi, dipakai untuk implan medis dan pesawat
24|Cr|Kromium;Krom;Chromium|Logam Transisi|Logam mengilap tahan karat yang dipakai melapisi bumper kendaraan dan baja tahan karat
25|Mn|Mangan;Manganese|Logam Transisi|Logam keras yang penting dalam pembuatan baja dan baterai kering
26|Fe|Besi;Iron;Ferrum|Logam Transisi|Logam paling banyak dipakai di industri konstruksi dan pengangkut oksigen dalam hemoglobin
27|Co|Kobalt;Cobalt|Logam Transisi|Logam berwarna biru pada pigmen kaca/keramik dan komponen katoda baterai litium
28|Ni|Nikel;Nickel|Logam Transisi|Logam tahan karat yang banyak ditambang di Indonesia untuk baja tahan karat dan baterai EV
29|Cu|Tembaga;Copper;Cuprum|Logam Transisi|Logam kemerahan penghantar listrik yang sangat baik, bahan utama kabel listrik
30|Zn|Seng;Zinc|Logam Transisi|Logam pelapis besi agar tidak berkarat (galvanisasi) dan bahan atap bergelombang
33|As|Arsenik;Arsen;Arsenic|Metaloid|Unsur semilogam beracun yang terkenal dalam sejarah sebagai racun klasik
35|Br|Bromin;Brom;Bromine|Halogen|Satu-satunya unsur nonlogam yang berwujud cair pada suhu kamar, berwarna cokelat kemerahan
36|Kr|Kripton;Krypton|Gas Mulia|Gas mulia yang dipakai dalam lampu kilat fotografi berkecepatan tinggi
47|Ag|Perak;Silver;Argentum|Logam Transisi|Logam mulia berwarna putih mengilap dengan konduktivitas listrik tertinggi
50|Sn|Timah;Tin;Stannum|Logam Pasca-transisi|Logam lunak yang banyak ditambang di Bangka Belitung untuk solder dan pelapis kaleng
53|I|Iodin;Yodium;Iodine|Halogen|Unsur halogen ungu kehitaman yang ditambahkan ke garam untuk mencegah penyakit gondok
54|Xe|Xenon|Gas Mulia|Gas mulia berat yang dipakai pada lampu sorot mobil HID dan pendorong ion satelit
56|Ba|Barium|Logam Alkali Tanah|Logam alkali tanah berat yang senyawanya dipakai dalam pemeriksaan rontgen saluran cerna
74|W|Wolfram;Tungsten|Logam Transisi|Logam dengan titik leleh tertinggi di antara semua logam, dipakai sebagai filamen lampu pijar
78|Pt|Platina;Platinum|Logam Transisi|Logam mulia berwarna putih keperakan yang sangat langka dan dipakai sebagai katalisator
79|Au|Emas;Gold;Aurum|Logam Transisi|Logam mulia berwarna kuning yang tidak mudah terkorosi, standar perhiasan dan cadangan devisa
80|Hg|Raksa;Merkuri;Mercury;Hydrargyrum|Logam Transisi|Satu-satunya logam yang berwujud cair pada suhu kamar, dulu dipakai dalam termometer
82|Pb|Timbal;Lead;Plumbum|Logam Pasca-transisi|Logam berat lunak beracun yang dipakai pada aki mobil dan pelindung radiasi sinar-X
88|Ra|Radium|Logam Alkali Tanah|Unsur radioaktif yang bersinar biru redup dalam gelap, ditemukan oleh Marie dan Pierre Curie
92|U|Uranium|Aktinida|Unsur radioaktif berat yang menjadi bahan bakar utama reaktor nuklir`

const ENTRIES = RAW.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const [num, sym, rawNames, cat, ...h] = l.split('|')
  const names = rawNames.split(';').map((s) => s.trim()).filter(Boolean)
  return { num: num.trim(), sym: sym.trim(), name: names[0], names, cat: cat.trim(), hint: h.join('|').trim() }
}).filter((e) => e.num && e.sym && e.names.length && e.hint)

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')

module.exports = (api) => {
  const games = new Map()
  const lastEnd = new Map()
  const bags = new Map()
  const lastSym = new Map()
  const hourly = new Map()

  function nextEntry(jid) {
    let bag = bags.get(jid)
    if (!bag || !bag.length) {
      bag = ENTRIES.slice()
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]] }
      const ls = lastSym.get(jid)
      if (bag.length > 1 && bag[bag.length - 1].sym === ls) { const t = bag[0]; bag[0] = bag[bag.length - 1]; bag[bag.length - 1] = t }
      bags.set(jid, bag)
    }
    const e = bag.pop()
    lastSym.set(jid, e.sym)
    return e
  }

  const say = async (jid, content) => {
    const sock = api.getSock()
    if (!sock) return
    try { await sock.sendMessage(jid, content) } catch (e) { api.log(`⚠️ tebakunsur: gagal kirim ke ${jid} (${String(e.message).split('\n')[0]})`) }
  }

  function clearGame(jid) {
    const g = games.get(jid)
    if (!g) return null
    clearTimeout(g.t1); clearTimeout(g.t2)
    games.delete(jid)
    lastEnd.set(jid, Date.now())
    if (api.quiz) api.quiz.end(jid, 'tebakunsur')
    return g
  }

  function startGame(jid) {
    const entry = nextEntry(jid)
    const g = { entry, started: Date.now(), t1: null, t2: null }
    g.t1 = setTimeout(() => {
      if (games.get(jid) !== g) return
      const w = entry.name.replace(/\s+/g, '')
      say(jid, { text: `💡 *PETUNJUK TAMBAHAN*\n${api.THIN}\n🧪 Golongan: ${entry.cat}\n🔤 ${w.length} huruf, diawali huruf *${entry.name[0].toUpperCase()}*\n⏱️ Sisa waktu ${Math.round((TIME_MS - HINT_AT_MS) / 1000)} detik` })
    }, HINT_AT_MS)
    g.t2 = setTimeout(() => {
      if (games.get(jid) !== g) return
      clearGame(jid)
      say(jid, { text: `⌛ *WAKTU HABIS*\n${api.THIN}\nUnsur *${entry.sym}* (No. ${entry.num}) adalah: *${entry.name.toUpperCase()}*\nKetik *.tebakunsur* untuk soal baru.` })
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
    if (!isGroup) return reply('❌ *.tebakunsur* hanya bisa dimainkan di grup.')
    const sub = arg.split(/\s+/)[0].toLowerCase()
    if (sub === 'nyerah' || sub === 'menyerah' || sub === 'skip') {
      const g = clearGame(jid)
      if (!g) return reply('ℹ️ Tidak ada soal tebak unsur yang sedang berjalan.')
      return reply(`🏳️ *MENYERAH*\n${api.THIN}\nUnsur *${g.entry.sym}* (No. ${g.entry.num}) adalah: *${g.entry.name.toUpperCase()}*\nKetik *.tebakunsur* untuk soal baru.`)
    }
    const cur = games.get(jid)
    if (cur) {
      const sisa = Math.max(1, Math.ceil((TIME_MS - (Date.now() - cur.started)) / 1000))
      return reply(`⚗️ Masih ada soal berjalan!\n⚛️ Lambang: *${cur.entry.sym}* (No. Atom ${cur.entry.num})\n📖 Petunjuk: ${cur.entry.hint}\n⏱️ Sisa ${sisa} detik. Jawab langsung di chat, atau *.tebakunsur nyerah*.`)
    }
    const wait = NEXT_DELAY_MS - (Date.now() - (lastEnd.get(jid) || 0))
    if (wait > 0) return reply(`⏳ Tunggu ${Math.ceil(wait / 1000)} detik lagi untuk soal baru.`)
    if (api.quiz) {
      const q = api.quiz.tryStart(jid, 'tebakunsur')
      if (!q.ok) return reply(`⏳ Grup ini masih bermain *${q.game}*. Selesaikan dulu sebelum *.tebakunsur*.`)
    }
    const g = startGame(jid)
    api.log(`⚗️ tebakunsur dimulai di ${jid}: ${g.entry.sym} (${g.entry.name})`)
    return reply(`⚗️ *TEBAK UNSUR KIMIA*\n${api.THIN}\n⚛️ Lambang: *${g.entry.sym}*  |  No. Atom: *${g.entry.num}*\n📖 Petunjuk: ${g.entry.hint}\n⏱️ Waktu ${TIME_MS / 1000} detik. Jawab nama unsurnya langsung di chat!\n🎁 Hadiah: ${api.rp(REWARD_WALLET)} + ${REWARD_XP} XP (perlu .daftar)`)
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
    try { const me = await api.playerSelf(c); key = me.key } catch (e) { api.log(`⚠️ tebakunsur: identitas pemenang gagal (${String(e.message).split('\n')[0]})`) }
    const rw = giveReward(key)
    const winner = c.msg.key.participant || c.msg.key.remoteJid
    let t = `🎉 *BENAR!*\n${api.THIN}\n@${api.num(winner)} menebak *${g.entry.name.toUpperCase()}* (${g.entry.sym}, No. ${g.entry.num})`
    if (rw.wallet) t += `\n💰 +${api.rp(rw.wallet)}${rw.xp ? `  ✨ +${rw.xp} XP` : ''}`
    else if (rw.note) t += `\n${rw.note}`
    if (rw.levelUp) t += `\n\n${api.level.levelUpText(rw.rec, rw.levelUp)}`
    t += '\n\nKetik *.tebakunsur* untuk soal baru.'
    api.log(`⚗️ tebakunsur dijawab ${key || winner}: ${g.entry.name}`)
    await c.send({ text: t, mentions: [winner] }, { quoted: c.msg })
    return true
  }

  return {
    name: 'tebakunsur',
    menuOrder: 73,
    menus: {
      game: `▸ *.tebakunsur* — tebak unsur kimia, 60 dtk, Rp2.500 + 15 XP`,
    },
    cmds: ['.tebakunsur'],
    run,
    onText,
    flush: () => { for (const jid of [...games.keys()]) clearGame(jid) },
    _sim: { ENTRIES, norm, games, nextEntry },
  }
}
