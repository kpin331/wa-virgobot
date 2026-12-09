// modul/jadul/tebakkata.js — tebak kata dari petunjuk, hanya di grup aktif (state di memori saja)
const TIME_MS = 60 * 1000
const HINT_AT_MS = 30 * 1000
const NEXT_DELAY_MS = 6 * 1000
const REWARD_WALLET = 2000
const REWARD_XP = 15
const REWARD_PER_HOUR = 20
const HOUR_MS = 60 * 60 * 1000

// kata|petunjuk  (jawaban dicocokkan tanpa peka huruf besar/kecil, spasi, dan tanda baca)
const RAW = `gajah|Hewan darat terbesar, punya belalai panjang
jerapah|Hewan berleher sangat panjang pemakan daun pohon tinggi
kucing|Hewan peliharaan yang mengeong dan suka ikan
kelinci|Hewan bertelinga panjang yang suka wortel
harimau|Kucing besar bergaris-garis oranye dan hitam
buaya|Reptil bergigi tajam penghuni rawa dan sungai
lebah|Serangga penghasil madu
semut|Serangga kecil yang berbaris membawa makanan
kodok|Hewan amfibi yang melompat dan berkoak saat hujan
penguin|Burung yang tidak bisa terbang dan hidup di daerah kutub
paus|Mamalia laut terbesar di dunia
elang|Burung pemangsa bermata tajam
kambing|Hewan ternak berjanggut yang mengembik
bebek|Unggas yang pandai berenang dan bersuara kwek
singa|Si raja hutan berambut surai
monyet|Hewan pemanjat pohon yang gemar makan pisang
penyu|Reptil laut bercangkang yang bertelur di pantai
ular|Reptil tanpa kaki yang melata
kalajengking|Hewan berbisa dengan sengat di ujung ekornya
komodo|Kadal raksasa langka dari Nusa Tenggara
cicak|Hewan di dinding rumah pemakan nyamuk
mangga|Buah tropis berdaging kuning dengan biji besar
durian|Raja buah berkulit duri dengan bau menyengat
pisang|Buah panjang berkulit kuning kesukaan monyet
semangka|Buah besar berkulit hijau, daging merah dan berair
jeruk|Buah bulat oranye kaya vitamin C
nanas|Buah berduri dengan mahkota daun di atasnya
apel|Buah bulat merah atau hijau yang jatuh menimpa Newton
anggur|Buah kecil bergerombol, bisa dijadikan kismis
rambutan|Buah merah berambut halus
salak|Buah bersisik cokelat dengan rasa manis sepat
pepaya|Buah oranye berbiji hitam yang baik untuk pencernaan
melon|Buah bulat berjala dengan daging hijau atau oranye
rendang|Masakan daging bersantan khas Minangkabau
sate|Daging tusuk bakar dengan bumbu kacang
bakso|Bola daging berkuah yang sering dimakan dengan mi
gudeg|Masakan nangka muda manis khas Yogyakarta
soto|Sup berkuah dengan banyak versi di tiap daerah
tempe|Makanan fermentasi kedelai khas Indonesia
martabak|Jajanan tebal yang ada versi manis dan versi telur
klepon|Jajanan hijau berisi gula merah, digulung kelapa parut
cendol|Minuman dingin berisi butiran hijau, santan, dan gula merah
kerupuk|Camilan renyah pendamping nasi
sambal|Pelengkap pedas dari cabai yang diulek
gorengan|Aneka makanan berminyak yang dijual di pinggir jalan
opor|Ayam berkuah santan putih, identik dengan Lebaran
pecel|Sayuran rebus yang disiram bumbu kacang
cabai|Bumbu dapur kecil yang rasanya pedas
bawang|Bumbu dapur yang bikin mata perih saat diiris
payung|Pelindung dari hujan yang bisa dikembangkan
sepatu|Alas kaki yang biasa diikat dengan tali
kursi|Perabot untuk duduk, biasanya berkaki empat
lemari|Perabot besar untuk menyimpan pakaian
kunci|Dipakai untuk membuka gembok atau pintu
jendela|Lubang di dinding tempat cahaya dan udara masuk
sendok|Alat makan yang berbentuk cekung
garpu|Alat makan bergigi untuk menusuk
piring|Wadah makan yang datar dan bundar
gelas|Wadah minum yang sering terbuat dari kaca
cermin|Benda untuk melihat bayangan diri
bantal|Alas kepala saat tidur
selimut|Kain penghangat badan saat tidur
gitar|Alat musik petik berdawai enam
piano|Alat musik bertuts hitam dan putih
kamera|Alat penangkap gambar dan foto
televisi|Layar di ruang keluarga untuk menonton acara
lampu|Pemberi cahaya saat gelap
kipas|Penyejuk ruangan yang berputar atau dikibaskan
ember|Wadah air bergagang untuk mandi atau mengepel
sapu|Alat pembersih lantai bertangkai
gunting|Alat pemotong kertas dengan dua mata
pensil|Alat tulis yang tulisannya bisa dihapus
penghapus|Pasangan pensil untuk menghilangkan tulisan
buku|Lembaran bertulisan yang dijilid
topi|Penutup kepala pelindung dari terik matahari
jaket|Pakaian luar penahan dingin
kalender|Daftar hari dan bulan dalam setahun
telepon|Alat untuk berbicara jarak jauh
pantai|Tepian laut yang berpasir
gunung|Tonjolan tanah sangat tinggi yang bisa meletus
sungai|Aliran air tawar menuju laut
danau|Genangan air luas dikelilingi daratan
hutan|Kawasan luas yang penuh pepohonan
sawah|Hamparan tempat menanam padi
pasar|Tempat jual beli tradisional
sekolah|Tempat belajar murid dan guru
masjid|Tempat ibadah umat Islam
bandara|Tempat pesawat naik dan turun penumpang
stasiun|Tempat kereta berhenti menaikkan penumpang
rumah|Tempat tinggal sebuah keluarga
museum|Tempat benda bersejarah dipamerkan
perpustakaan|Tempat meminjam buku dengan suasana tenang
jembatan|Penghubung dua sisi sungai atau jurang
pulau|Daratan yang dikelilingi air
desa|Permukiman kecil di luar kota, kebalikan dari kota besar
hujan|Air yang jatuh dari awan
pelangi|Lengkungan tujuh warna setelah hujan
petir|Kilatan cahaya di langit yang diiringi gemuruh
angin|Udara yang bergerak
awan|Gumpalan putih di langit pembawa hujan
bulan|Satelit alami Bumi yang bersinar di malam hari
matahari|Bintang pusat tata surya
bintang|Titik bercahaya di langit malam
tanah|Lapisan permukaan bumi tempat tumbuhan hidup
pasir|Butiran halus di pantai dan gurun
ombak|Gelombang laut yang bergulung ke pantai
kabut|Awan tipis dekat tanah yang menghalangi pandangan
gempa|Getaran bumi akibat pergeseran lempeng
banjir|Genangan air besar saat curah hujan tinggi
dokter|Orang yang mengobati pasien
guru|Orang yang mengajar di sekolah
petani|Orang yang bercocok tanam
nelayan|Orang yang mencari ikan di laut
polisi|Penjaga ketertiban dan keamanan
pilot|Orang yang menerbangkan pesawat
koki|Orang yang memasak di restoran
penulis|Orang yang menghasilkan karya tulisan
arsitek|Perancang bangunan dan gambar rencananya
sopir|Orang yang mengemudikan kendaraan
sepeda|Kendaraan roda dua yang dikayuh
kereta|Kendaraan yang berjalan di atas rel
pesawat|Kendaraan terbang bersayap
kapal|Kendaraan pengarung lautan
becak|Kendaraan roda tiga yang dikayuh tukangnya
angkot|Angkutan kota berukuran kecil
motor|Kendaraan roda dua bermesin
helikopter|Pesawat dengan baling-baling di atasnya
jantung|Organ pemompa darah
rambut|Tumbuh di kepala dan bisa dipotong
telinga|Organ untuk mendengar
lidah|Organ pengecap di dalam mulut
tangan|Anggota badan untuk memegang
senyum|Lengkung bibir tanda bahagia
sahabat|Teman yang sangat dekat
mimpi|Bunga tidur yang dialami saat terlelap
rindu|Perasaan ingin bertemu seseorang
merdeka|Seruan 17 Agustus, artinya bebas dari penjajahan
garuda|Burung lambang negara Indonesia
bendera|Kain merah putih yang dikibarkan saat upacara
batik|Kain bermotif warisan budaya Indonesia
wayang|Boneka kulit yang dimainkan seorang dalang
angklung|Alat musik bambu khas Sunda yang digoyangkan
tumpeng|Nasi berbentuk kerucut untuk acara syukuran
kebaya|Pakaian atasan tradisional perempuan Jawa
keris|Senjata tradisional berkelok dari tanah Jawa
rawon|Sup daging berkuah hitam khas Jawa Timur
bajaj|Kendaraan roda tiga oranye khas Jakarta
kaktus|Tanaman berduri yang tahan hidup di gurun
bunga|Bagian tanaman yang indah dan wangi, dihinggapi kupu-kupu
pohon|Tumbuhan besar berbatang kayu
sayur|Makanan nabati yang sering diminta ibu agar dihabiskan
dompet|Tempat menyimpan uang dan kartu
cokelat|Makanan manis dari biji kakao
es|Minuman dingin yang membeku
kopi|Minuman hitam pahit pengusir kantuk
sabun|Pembersih tubuh yang berbusa
handuk|Kain pengering badan sehabis mandi
sisir|Alat perapi rambut bergigi
roket|Kendaraan peluncur ke luar angkasa
robot|Mesin yang bisa bergerak dan bekerja seperti manusia
komputer|Mesin pengolah data dengan layar dan papan ketik
internet|Jaringan global yang menghubungkan seluruh dunia
kalkulator|Alat penghitung angka
mikroskop|Alat untuk melihat benda yang sangat kecil
teleskop|Alat untuk mengamati bintang
pelaut|Orang yang bekerja mengarungi samudra
astronot|Orang yang bertugas di luar angkasa
detektif|Orang yang menyelidiki kasus kejahatan`
const ENTRIES = RAW.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const [word, ...h] = l.split('|')
  return { word: word.trim(), hint: h.join('|').trim() }
}).filter((e) => e.word.length >= 3 && e.hint) // es dll. terlalu pendek akan dibuang oleh filter min 4 di bawah
const WORDS = ENTRIES.filter((e) => e.word.length >= 4)

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')

module.exports = (api) => {
  const games = new Map() // jid grup -> { entry, timers, started }
  const lastEnd = new Map() // jid grup -> waktu soal terakhir selesai
  const bags = new Map() // jid grup -> sisa shuffle bag
  const lastWord = new Map() // jid grup -> kata terakhir (hindari ulang di batas putaran)
  const hourly = new Map() // kunci pemain -> [waktu hadiah]

  function nextEntry(jid) {
    let bag = bags.get(jid)
    if (!bag || !bag.length) {
      bag = WORDS.slice()
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]] }
      const lw = lastWord.get(jid)
      if (bag.length > 1 && bag[bag.length - 1].word === lw) { const t = bag[0]; bag[0] = bag[bag.length - 1]; bag[bag.length - 1] = t } // pop() mengambil dari belakang
      bags.set(jid, bag)
    }
    const e = bag.pop()
    lastWord.set(jid, e.word)
    return e
  }

  const say = async (jid, content) => {
    const sock = api.getSock()
    if (!sock) return
    try { await sock.sendMessage(jid, content) } catch (e) { api.log(`⚠️ tebakkata: gagal kirim ke ${jid} (${String(e.message).split('\n')[0]})`) }
  }

  function clearGame(jid) {
    const g = games.get(jid)
    if (!g) return null
    clearTimeout(g.t1); clearTimeout(g.t2)
    games.delete(jid)
    lastEnd.set(jid, Date.now())
    if (api.quiz) api.quiz.end(jid, 'tebakkata')
    return g
  }

  function startGame(jid) {
    const entry = nextEntry(jid)
    const g = { entry, started: Date.now(), t1: null, t2: null }
    g.t1 = setTimeout(() => {
      if (games.get(jid) !== g) return
      const w = entry.word
      say(jid, { text: `💡 *PETUNJUK TAMBAHAN*\n${api.THIN}\n🔤 ${w.length} huruf, diawali huruf *${w[0].toUpperCase()}*\n⏱️ Sisa waktu ${Math.round((TIME_MS - HINT_AT_MS) / 1000)} detik` })
    }, HINT_AT_MS)
    g.t2 = setTimeout(() => {
      if (games.get(jid) !== g) return
      clearGame(jid)
      say(jid, { text: `⌛ *WAKTU HABIS*\n${api.THIN}\nJawabannya: *${entry.word.toUpperCase()}*\nKetik *.tebakkata* untuk soal baru.` })
    }, TIME_MS)
    if (g.t1.unref) { g.t1.unref(); g.t2.unref() }
    games.set(jid, g)
    return g
  }

  function giveReward(key) {
    // hasil: { wallet, xp, levelUp, note }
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
    const r = api.level?.addXp(key, REWARD_XP) // tanpa cooldown XP chat
    api.userSave()
    return { wallet: rec.wallet - before, xp: r ? REWARD_XP : 0, levelUp: r?.levelUp || null, rec }
  }

  async function run(c) {
    const { isGroup, jid, arg, reply } = c
    if (!isGroup) return reply('❌ *.tebakkata* hanya bisa dimainkan di grup.')
    const sub = arg.split(/\s+/)[0].toLowerCase()
    if (sub === 'nyerah' || sub === 'menyerah' || sub === 'skip') {
      const g = clearGame(jid)
      if (!g) return reply('ℹ️ Tidak ada soal yang sedang berjalan.')
      return reply(`🏳️ *MENYERAH*\n${api.THIN}\nJawabannya: *${g.entry.word.toUpperCase()}*\nKetik *.tebakkata* untuk soal baru.`)
    }
    const cur = games.get(jid)
    if (cur) {
      const sisa = Math.max(1, Math.ceil((TIME_MS - (Date.now() - cur.started)) / 1000))
      return reply(`🧩 Masih ada soal berjalan!\n📖 Petunjuk: ${cur.entry.hint}\n⏱️ Sisa ${sisa} detik. Jawab langsung di chat, atau *.tebakkata nyerah*.`)
    }
    const wait = NEXT_DELAY_MS - (Date.now() - (lastEnd.get(jid) || 0))
    if (wait > 0) return reply(`⏳ Tunggu ${Math.ceil(wait / 1000)} detik lagi untuk soal baru.`)
    if (api.quiz) {
      const q = api.quiz.tryStart(jid, 'tebakkata')
      if (!q.ok) return reply(`⏳ Grup ini masih bermain *${q.game}*. Selesaikan dulu sebelum *.tebakkata*.`)
    }
    const g = startGame(jid)
    api.log(`🧩 tebakkata dimulai di ${jid}: ${g.entry.word}`)
    return reply(`🧩 *TEBAK KATA*\n${api.THIN}\n📖 Petunjuk: ${g.entry.hint}\n⏱️ Waktu ${TIME_MS / 1000} detik. Jawab langsung di chat, tanpa perintah!\n🎁 Hadiah: ${api.rp(REWARD_WALLET)} + ${REWARD_XP} XP (perlu .daftar)`)
  }

  // Jawaban: teks bebas dari siapa saja. Salah = tidak dibalas. Mengembalikan true kalau pesan dipakai sebagai jawaban benar.
  async function onText(c) {
    if (!c.isGroup) return false
    const g = games.get(c.jid)
    if (!g) return false
    if (c.text.length > 60) return false
    if (norm(c.text) !== norm(g.entry.word)) return false
    // ----- sinkron: akhiri soal sebelum await apa pun supaya hanya satu pemenang -----
    if (!clearGame(c.jid)) return false
    // -----
    let key = null
    try { const me = await api.playerSelf(c); key = me.key } catch (e) { api.log(`⚠️ tebakkata: identitas pemenang gagal (${String(e.message).split('\n')[0]})`) }
    const rw = giveReward(key)
    const winner = c.msg.key.participant || c.msg.key.remoteJid
    let t = `🎉 *BENAR!*\n${api.THIN}\n@${api.num(winner)} menebak *${g.entry.word.toUpperCase()}*`
    if (rw.wallet) t += `\n💰 +${api.rp(rw.wallet)}${rw.xp ? `  ✨ +${rw.xp} XP` : ''}`
    else if (rw.note) t += `\n${rw.note}`
    if (rw.levelUp) t += `\n\n${api.level.levelUpText(rw.rec, rw.levelUp)}`
    t += '\n\nKetik *.tebakkata* untuk soal baru.'
    api.log(`🧩 tebakkata dijawab ${key || winner}: ${g.entry.word}`)
    await c.send({ text: t, mentions: [winner] }, { quoted: c.msg })
    return true
  }

  return {
    name: 'tebakkata',
    menuOrder: 40,
    menus: {
      game: `_Kuis, hanya grup_ (tambahkan *nyerah* untuk mengakhiri)
▸ *.tebakkata* — 60 dtk, Rp2.000 + 15 XP`,
    },
    cmds: ['.tebakkata'],
    run,
    onText,
    flush: () => { for (const jid of [...games.keys()]) clearGame(jid) },
    _sim: { WORDS, ENTRIES, norm, games, nextEntry },
  }
}
