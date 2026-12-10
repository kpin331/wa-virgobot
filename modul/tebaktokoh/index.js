// modul/tebaktokoh/index.js — tebak tokoh Indonesia & dunia dari petunjuk, hanya di grup aktif (state di memori saja)
const TIME_MS = 60 * 1000
const HINT_AT_MS = 30 * 1000
const NEXT_DELAY_MS = 6 * 1000
const REWARD_WALLET = 2500
const REWARD_XP = 15
const REWARD_PER_HOUR = 20
const HOUR_MS = 60 * 60 * 1000

// nama utama;alias1;alias2|petunjuk
const RAW = `Soekarno;Sukarno;Ir Soekarno;Bung Karno|Proklamator kemerdekaan sekaligus Presiden pertama Republik Indonesia
Mohammad Hatta;Moh Hatta;Bung Hatta;Hatta|Wakil Presiden pertama Indonesia, dikenal sebagai Bapak Koperasi
R.A. Kartini;Kartini;Raden Adjeng Kartini|Pahlawan emansipasi wanita asal Jepara, penulis buku Habis Gelap Terbitlah Terang
Ki Hajar Dewantara;Ki Hadjar Dewantara;Soewardi Soerjaningrat|Bapak Pendidikan Nasional Indonesia, pendiri Taman Siswa
Jenderal Soedirman;Soedirman;Sudirman;Jendral Sudirman|Panglima besar TNI pertama yang memimpin perang gerilya meski sedang sakit paru-paru
Pangeran Diponegoro;Diponegoro|Pemimpin Perang Jawa (1825–1830) melawan pemerintah kolonial Belanda
Cut Nyak Dien;Cut Nyak Dhien|Pahlawan wanita asal Aceh yang berjuang melawan Belanda setelah suaminya Teuku Umar gugur
Pattimura;Thomas Matulessy|Pahlawan nasional asal Maluku yang memimpin perlawanan di Benteng Duurstede
Tuanku Imam Bonjol;Imam Bonjol|Pemimpin Perang Padri di Sumatera Barat
Sultan Hasanuddin|Raja Gowa ke-16 dari Sulawesi Selatan yang dijuluki Ayam Jantan dari Timur
Sisingamangaraja XII;Sisingamangaraja|Raja sekaligus pahlawan nasional asal tanah Batak yang berjuang melawan Belanda
B.J. Habibie;BJ Habibie;Habibie;Bacharuddin Jusuf Habibie|Presiden RI ke-3 yang juga ahli dirgantara dan dijuluki Bapak Teknologi Indonesia
Abdurrahman Wahid;Gus Dur|Presiden RI ke-4 yang dikenal sebagai Bapak Pluralisme
Soeharto;Suharto|Presiden RI ke-2 yang menjabat selama 32 tahun pada era Orde Baru
Tan Malaka|Pahlawan nasional dan pemikir pergerakan kemerdekaan, penulis buku Madilog
Wage Rudolf Supratman;WR Supratman;Supratman|Pencipta lagu kebangsaan Indonesia Raya
Dewi Sartika|Tokoh perintis pendidikan untuk kaum wanita asal Jawa Barat, pendiri Sakola Istri
Raden Saleh|Pelukis romantisme Indonesia abad ke-19 yang terkenal dengan lukisan Penangkapan Pangeran Diponegoro
Chairil Anwar|Penyair angkatan 45 yang dijuluki Si Binatang Jalang, penulis puisi Aku
Pramoedya Ananta Toer;Pramoedya|Sastrawan besar Indonesia penulis Tetralogi Buru (Bumi Manusia)
Gajah Mada|Mahapatih Kerajaan Majapahit yang mengucapkan Sumpah Palapa
Hayam Wuruk|Raja keempat Kerajaan Majapahit yang membawa kejayaan Nusantara bersama Gajah Mada
Walisongo;Sunan Kalijaga|Salah satu anggota Walisongo yang berdakwah di Jawa menggunakan media wayang dan gamelan
Susi Susanti|Legenda bulu tangkis putri Indonesia peraih medali emas Olimpiade Barcelona 1992
Rudy Hartono|Legenda bulu tangkis Indonesia yang menjuarai All England sebanyak 8 kali
Albert Einstein;Einstein|Fisikawan pencetus teori relativitas (E = mc²) dan peraih Nobel Fisika 1921
Isaac Newton;Newton|Ilmuwan Inggris perumus hukum gravitasi dan tiga hukum gerak
Nikola Tesla;Tesla|Penemu sistem arus listrik bolak-balik (AC) dan kumparan bertegangan tinggi
Thomas Alva Edison;Thomas Edison;Edison|Penemu asal Amerika yang mengembangkan lampu pijar komersial dan fonograf
Alexander Graham Bell;Graham Bell|Tokoh yang dikenal sebagai penemu telepon pertama
Wright Bersaudara;Orville Wright;Wilbur Wright|Dua bersaudara asal Amerika yang berhasil menerbangkan pesawat terbang bermesin pertama
Marie Curie;Curie|Ilmuwan wanita pertama peraih dua Hadiah Nobel (Fisika dan Kimia), penemu radium dan polonium
Galileo Galilei;Galileo|Astronom Italia pendukung teori heliosentris yang menyempurnakan teleskop
Charles Darwin;Darwin|Naturalis Inggris pencetus teori evolusi lewat seleksi alam dalam buku On the Origin of Species
Louis Pasteur;Pasteur|Ilmuwan Prancis penemu teknik pasteurisasi dan vaksin rabies
Stephen Hawking;Hawking|Fisikawan teoretis Inggris penulis A Brief History of Time yang meneliti lubang hitam
Alan Turing;Turing|Matematikawan Inggris perintis ilmu komputer dan pemecah kode Enigma pada Perang Dunia II
Tim Berners-Lee;Berners-Lee|Ilmuwan komputer Inggris penemu World Wide Web (WWW)
Steve Jobs;Jobs|Salah satu pendiri Apple yang memopulerkan iPhone dan komputer Macintosh
Bill Gates;Gates|Salah satu pendiri Microsoft yang memopulerkan sistem operasi Windows
Mark Zuckerberg;Zuckerberg|Pendiri jejaring sosial Facebook (Meta)
Elon Musk;Musk|Pengusaha teknologi di balik SpaceX dan Tesla
Leonardo da Vinci;Da Vinci|Seniman dan ilmuwan Renaisans Italia pelukis Mona Lisa dan The Last Supper
Pablo Picasso;Picasso|Pelukis asal Spanyol yang memelopori aliran seni kubisme
Vincent van Gogh;Van Gogh|Pelukis pasca-impresionis Belanda pencipta lukisan The Starry Night
Ludwig van Beethoven;Beethoven|Komponis musik klasik asal Jerman yang tetap berkarya meski kehilangan pendengaran
Wolfgang Amadeus Mozart;Mozart|Komponis musik klasik asal Austria yang jenius sejak kanak-kanak
William Shakespeare;Shakespeare|Sastrawan dan dramawan Inggris penulis Romeo and Juliet serta Hamlet
Aristoteles;Aristotle|Filsuf Yunani kuno murid Plato dan guru dari Aleksander Agung
Socrates|Filsuf Yunani kuno yang terkenal dengan metode tanya jawab dan kalimat "Aku tahu bahwa aku tidak tahu"
Cleopatra|Ratu terakhir Kerajaan Ptolemaik di Mesir Kuno
Julius Caesar;Caesar|Jenderal dan negarawan Romawi yang terkenal dengan ucapan "Veni, Vidi, Vici"
Napoleon Bonaparte;Napoleon|Kaisar Prancis dan panglima perang ulung yang akhirnya diasingkan ke Saint Helena
Nelson Mandela;Mandela|Tokoh anti-apartheid yang menjadi Presiden kulit hitam pertama Afrika Selatan
Mahatma Gandhi;Gandhi|Pemimpin kemerdekaan India yang memperjuangkan perlawanan tanpa kekerasan (ahimsa)
Martin Luther King Jr;Martin Luther King|Aktivis hak sipil Amerika Serikat yang terkenal dengan pidato "I Have a Dream"
Neil Armstrong;Armstrong|Astronaut Amerika Serikat yang menjadi manusia pertama menginjakkan kaki di Bulan
Yuri Gagarin;Gagarin|Kosmonaut Uni Soviet yang menjadi manusia pertama di luar angkasa
Christopher Columbus;Columbus|Penjelajah asal Genoa yang memimpin pelayaran melintasi Samudra Atlantik pada 1492
Marco Polo|Pedagang dan penjelajah asal Venesia yang menempuh Jalur Sutra hingga ke Tiongkok
Ibnu Sina;Avicenna|Cendekiawan Muslim abad pertengahan di bidang kedokteran, penulis buku Al-Qanun fi al-Tibb
Al-Khawarizmi;Al Khwarizmi|Matematikawan Muslim penemu konsep aljabar dan asal kata "algoritma"`

const ENTRIES = RAW.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const [rawNames, ...h] = l.split('|')
  const names = rawNames.split(';').map((s) => s.trim()).filter(Boolean)
  return { name: names[0], names, hint: h.join('|').trim() }
}).filter((e) => e.names.length && e.hint)

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')

function maskInitials(name) {
  return name.split(/\s+/).map((w) => {
    const clean = w.replace(/[^a-zA-Z0-9]/g, '')
    if (!clean) return w
    return w[0].toUpperCase() + '_'.repeat(Math.max(1, clean.length - 1))
  }).join(' ')
}

module.exports = (api) => {
  const games = new Map()
  const lastEnd = new Map()
  const bags = new Map()
  const lastWord = new Map()
  const hourly = new Map()

  function nextEntry(jid) {
    let bag = bags.get(jid)
    if (!bag || !bag.length) {
      bag = ENTRIES.slice()
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]] }
      const lw = lastWord.get(jid)
      if (bag.length > 1 && bag[bag.length - 1].name === lw) { const t = bag[0]; bag[0] = bag[bag.length - 1]; bag[bag.length - 1] = t }
      bags.set(jid, bag)
    }
    const e = bag.pop()
    lastWord.set(jid, e.name)
    return e
  }

  const say = async (jid, content) => {
    const sock = api.getSock()
    if (!sock) return
    try { await sock.sendMessage(jid, content) } catch (e) { api.log(`⚠️ tebaktokoh: gagal kirim ke ${jid} (${String(e.message).split('\n')[0]})`) }
  }

  function clearGame(jid) {
    const g = games.get(jid)
    if (!g) return null
    clearTimeout(g.t1); clearTimeout(g.t2)
    games.delete(jid)
    lastEnd.set(jid, Date.now())
    if (api.quiz) api.quiz.end(jid, 'tebaktokoh')
    return g
  }

  function startGame(jid) {
    const entry = nextEntry(jid)
    const g = { entry, started: Date.now(), t1: null, t2: null }
    g.t1 = setTimeout(() => {
      if (games.get(jid) !== g) return
      say(jid, { text: `💡 *PETUNJUK TAMBAHAN*\n${api.THIN}\n🔤 Pola nama: \`${maskInitials(entry.name)}\`\n⏱️ Sisa waktu ${Math.round((TIME_MS - HINT_AT_MS) / 1000)} detik` })
    }, HINT_AT_MS)
    g.t2 = setTimeout(() => {
      if (games.get(jid) !== g) return
      clearGame(jid)
      say(jid, { text: `⌛ *WAKTU HABIS*\n${api.THIN}\nJawabannya: *${entry.name}*\nKetik *.tebaktokoh* untuk soal baru.` })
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
    if (!isGroup) return reply('❌ *.tebaktokoh* hanya bisa dimainkan di grup.')
    const sub = arg.split(/\s+/)[0].toLowerCase()
    if (sub === 'nyerah' || sub === 'menyerah' || sub === 'skip') {
      const g = clearGame(jid)
      if (!g) return reply('ℹ️ Tidak ada soal tebak tokoh yang sedang berjalan.')
      return reply(`🏳️ *MENYERAH*\n${api.THIN}\nJawabannya: *${g.entry.name}*\nKetik *.tebaktokoh* untuk soal baru.`)
    }
    const cur = games.get(jid)
    if (cur) {
      const sisa = Math.max(1, Math.ceil((TIME_MS - (Date.now() - cur.started)) / 1000))
      return reply(`🧑‍🏫 Masih ada soal berjalan!\n📖 Petunjuk: ${cur.entry.hint}\n⏱️ Sisa ${sisa} detik. Jawab langsung di chat, atau *.tebaktokoh nyerah*.`)
    }
    const wait = NEXT_DELAY_MS - (Date.now() - (lastEnd.get(jid) || 0))
    if (wait > 0) return reply(`⏳ Tunggu ${Math.ceil(wait / 1000)} detik lagi untuk soal baru.`)
    if (api.quiz) {
      const q = api.quiz.tryStart(jid, 'tebaktokoh')
      if (!q.ok) return reply(`⏳ Grup ini masih bermain *${q.game}*. Selesaikan dulu sebelum *.tebaktokoh*.`)
    }
    const g = startGame(jid)
    api.log(`🧑‍🏫 tebaktokoh dimulai di ${jid}: ${g.entry.name}`)
    return reply(`🧑‍🏫 *TEBAK TOKOH*\n${api.THIN}\n📖 Petunjuk: ${g.entry.hint}\n⏱️ Waktu ${TIME_MS / 1000} detik. Jawab langsung di chat, tanpa perintah!\n🎁 Hadiah: ${api.rp(REWARD_WALLET)} + ${REWARD_XP} XP (perlu .daftar)`)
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
    try { const me = await api.playerSelf(c); key = me.key } catch (e) { api.log(`⚠️ tebaktokoh: identitas pemenang gagal (${String(e.message).split('\n')[0]})`) }
    const rw = giveReward(key)
    const winner = c.msg.key.participant || c.msg.key.remoteJid
    let t = `🎉 *BENAR!*\n${api.THIN}\n@${api.num(winner)} menebak *${g.entry.name}*`
    if (rw.wallet) t += `\n💰 +${api.rp(rw.wallet)}${rw.xp ? `  ✨ +${rw.xp} XP` : ''}`
    else if (rw.note) t += `\n${rw.note}`
    if (rw.levelUp) t += `\n\n${api.level.levelUpText(rw.rec, rw.levelUp)}`
    t += '\n\nKetik *.tebaktokoh* untuk soal baru.'
    api.log(`🧑‍🏫 tebaktokoh dijawab ${key || winner}: ${g.entry.name}`)
    await c.send({ text: t, mentions: [winner] }, { quoted: c.msg })
    return true
  }

  return {
    name: 'tebaktokoh',
    menuOrder: 72,
    menus: {
      game: `▸ *.tebaktokoh* — tebak tokoh Indonesia & dunia, 60 dtk, Rp2.500 + 15 XP`,
    },
    cmds: ['.tebaktokoh'],
    run,
    onText,
    flush: () => { for (const jid of [...games.keys()]) clearGame(jid) },
    _sim: { ENTRIES, norm, maskInitials, games, nextEntry },
  }
}
