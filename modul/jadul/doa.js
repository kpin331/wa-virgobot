// modul/jadul/doa.js — murni efek placebo. TIDAK mengubah slot, wallet, XP, data, maupun RNG apa pun.
// Pemilihan teks sengaja memakai jam (bukan Math.random) supaya tidak menyentuh RNG sama sekali.
const COOLDOWN_MS = 30 * 1000

const TEKS = [
  'kamu menengadah dan berdoa dengan khusyuk... mungkin keberuntunganmu akan naik. Mungkin.',
  'kamu menutup mata dan berdoa pelan. Semoga semesta mendengar, tapi tidak ada janji ya.',
  'kamu berdoa sambil menyebut nama-nama angka favoritmu. Barangkali hari ini ada sedikit angin baik.',
  'kamu berdoa di depan layar. Bisa jadi rezeki sedang mampir, bisa jadi cuma lewat.',
  'kamu mengangkat tangan dan berdoa. Semoga ada yang berpihak padamu, entah siapa.',
  'kamu berdoa dengan penuh harap. Mungkin nasibmu sedikit lebih ramah setelah ini, mungkin juga tidak.',
  'kamu berbisik pada langit. Kalau beruntung, doamu sampai. Kalau tidak, setidaknya hatimu lebih tenang.',
  'kamu berdoa sambil menarik napas panjang. Semoga hari-harimu ringan, siapa tahu dompetmu ikut.',
  'kamu menyalakan lilin imajiner dan berdoa. Mungkin keberuntungan melirik sebentar.',
  'kamu bersujud dalam hati. Semoga kebaikan menghampiri, sekecil apa pun bentuknya.',
  'kamu berdoa dengan mata berkaca-kaca. Mungkin langit sedang senggang hari ini.',
  'kamu mengusap jimat khayalan sambil berdoa. Semoga ada efeknya, walau ilmuwan menggeleng.',
  'kamu berdoa sepenuh hati. Mungkin saja ada kejutan manis menantimu, mungkin juga cuma notifikasi.',
  'kamu berdoa sambil tersenyum. Siapa tahu energi baik membalas senyummu.',
  'kamu mengheningkan cipta sejenak. Semoga pikiranmu jernih dan langkahmu dimudahkan.',
  'kamu berdoa kepada Dewi Fortuna lewat jalur belakang. Mungkin dia membaca, mungkin sedang cuti.',
  'kamu memanjatkan harapan ke langit malam. Semoga ada bintang jatuh yang kebetulan mendengarkan.',
  'kamu berdoa sambil memegang dompet erat-erat. Semoga isinya bertambah, atau setidaknya tidak berkurang.',
  'kamu berdoa dengan tulus tanpa minta macam-macam. Mungkin ketulusan itu terbayar suatu hari nanti.',
  'kamu melipat tangan dan berdoa. Semoga hari ini sedikit lebih baik dari kemarin, siapa tahu.',
]
const TEKS_ARWAH = [
  'arwahmu berdoa di antara kabut alam baka... doamu hanya terdengar sebagai desir angin. Mungkin ada yang mendengar.',
  'arwahmu melayang sambil berdoa. Semoga ada yang mengirim doa balik dari dunia fana.',
  'arwahmu bersimpuh di pojok sunyi. Semoga ketenangan menyertaimu, entah di alam mana.',
  'arwahmu berdoa dengan suara tak bersuara. Mungkin lilin di dunia sana berkedip sebentar.',
  'doa arwah menembus tirai tipis dua alam. Semoga sampai, walau tidak ada yang bisa menjamin.',
]

module.exports = (api) => {
  const last = new Map() // kunci cooldown -> waktu terakhir
  let idx = 0
  let idxDead = 0

  const pick = (arr, step) => {
    // rotasi berbasis jam: tidak memakai RNG
    const i = (step + (Date.now() % arr.length)) % arr.length
    return i
  }

  async function run(c) {
    const me = await api.playerSelf(c) // tidak wajib terdaftar; hanya dipakai untuk mengenali arwah
    const now = Date.now()
    const ck = me.key || `x:${c.from}`
    const wait = COOLDOWN_MS - (now - (last.get(ck) || 0))
    if (wait > 0) return c.reply(`🙏 Doamu masih dalam perjalanan. Tunggu ${Math.ceil(wait / 1000)} detik lagi.`)
    last.set(ck, now)
    if (last.size > 3000) for (const [k, t] of last) if (now - t > COOLDOWN_MS) last.delete(k)
    const dead = !!(me.key && api.judolGet(me.key)?.sudahmati)
    let t
    if (dead) { idxDead = (idxDead + 1) % TEKS_ARWAH.length; t = TEKS_ARWAH[pick(TEKS_ARWAH, idxDead)] }
    else { idx = (idx + 1) % TEKS.length; t = TEKS[pick(TEKS, idx)] }
    return c.reply(`🙏 *DOA*\n${api.THIN}\n${t.charAt(0).toUpperCase()}${t.slice(1)}`)
  }

  return {
    name: 'doa',
    menuOrder: 30,
    menus: {
      hiburan: `▸ *.doa* — minta keberuntungan (placebo, tidak mengubah apa pun)`,
    },
    cmds: ['.doa'],
    run,
    _sim: { TEKS, TEKS_ARWAH },
  }
}
