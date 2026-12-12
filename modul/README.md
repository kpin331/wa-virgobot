> Peta arsitektur lengkap (alur pesan, urutan require, cheat sheet troubleshooting, catatan per fitur): lihat [`AGENTS.md`](../AGENTS.md) di folder utama bot. Cara memasang dan memakai bot: [`README.md`](../README.md).

# Folder `modul/` — satu fitur, satu folder

Bot memuat otomatis `modul/<nama>/index.js` (gaya folder). Nama berawalan `_` diabaikan loader. Modul yang rusak hanya dilewati (`❌ Modul X gagal dimuat`), bot tidak crash.

## Modul fitur (38)

`direct` = dilayani langsung dengan konteks lengkap (`submit`, `react`, `cutNotice`, dst.). Yang lain lewat `playerCommand`.

| Folder | Perintah | Jenis |
|---|---|---|
| `stiker/` | .s .sd .sa .sad .smix .smixd .sbs* .sc* .smeme .smemed .swm .setpack .setauthor .setlimitsa .setfps .setsmix | direct |
| `konversi/` | .toimg .togif .tovid .tomp3 .pudin .burikin | direct |
| `unduh/` | .dl .dla .play .spotify .nndsearch .sauce .del .fb .ig .yt .tt .x .twitter .nnd (+ `kit.js`: balasan angka/pilihan) | direct |
| `gambar/` | .pin .pixiv .nsfw | direct |
| `hd/` | .hd .remini .upscale .waifu2x (perbesar gambar anime sesuai `hd_skala`, bawaan 2x; waifu2x/Real-CUGAN lokal → API cadangan) | direct |
| `rembg/` | .rembg .removebg .nobg (hapus background; rembg lokal → API cadangan) | direct |
| `crop/` | .crop (potong gambar ke rasio bebas) | direct |
| `alat/` | .qr .qrscan | direct |
| `grup/` | .listadmin .infogc .getppgc .setgambarsm .hidetag .kick .setppgc .setnamagc .setdeskripsigc .sambutmember .getpp .tambahkegrup | direct |
| `keamanan/` | .antitlp .antilink .privatebot .testowner .blacklist .unblacklist .listblacklist | direct |
| `afk/` | .afk (pengecekan AFK saat pesan masuk ada di `_inti/afk.js`) | direct |
| `sistem/` | .ping .info .dlplatformcepat | direct |
| `hiburan/` | .fc .rawr .kontakowner .apelbusuk .kerangajaib .omkegams .omkegamstl .ragnamok | direct |
| `status/` | .statusview .statusreact .statusemoji .statusdl .statusaman (tersembunyi: `.menu status`, hanya owner; diatur nomor bot/owner asli) | direct |
| `ai/` | .ai .aimodel .aiprompt .aiharga .aitemp (Ollama lokal → API cadangan: OpenAI/Gemini; berbayar wallet) | non-direct |
| `akun/` | .daftar .profile/.profil .setbio .deluser/.hapususer | non-direct |
| `wallet/` | .wallet .daily .transferwallet .redeem .topsultan .topwallet .topbottom .topgembel .tambahwallet .kurangiwallet .setredeem | non-direct |
| `judi/` | .slot .tobat .settingslot .kirimbansos | non-direct |
| `pinjol/` | .pinjol .bayarpinjol | non-direct |
| `takdir/` | .vasektomi .jualorgan/.jualginjal .revive | non-direct |
| `level/` | .level .toplevel | non-direct |
| `inves/` | .inves .cekinves .cekkoin .tarikinves | non-direct |
| `fx/` | .fx .forex .cekfx .cekforex .tarikfx .tarikforex | non-direct |
| `balap/` | .balap .balapkuda .balapuma (balap kuda, hanya grup, taruhan lewat `api.wager`) | non-direct |
| `gacha/` | .gacha .koleksi .pajang .copot (gacha fumo; data `fumo.json`; animasi kapsul + pilihan 1x/10x) | non-direct |
| `blackjack/` | .bj .blackjack | non-direct |
| `suit/` | .suit | non-direct |
| `tictactoe/` | .ttt .tictactoe | non-direct |
| `tebakangka/` | .tebakangka | non-direct |
| `tebakkata/` | .tebakkata | non-direct |
| `tebakbendera/` | .tebakbendera | non-direct |
| `tebaktokoh/` | .tebaktokoh | non-direct |
| `tebakunsur/` | .tebakunsur | non-direct |
| `math/` | .math | non-direct |
| `family100/` | .family100 | non-direct |
| `deretangka/` | .deretangka (deret angka TIU CPNS) | non-direct |
| `doa/` | .doa | non-direct |
| `announcement/` | .announcement | non-direct |
| `_contoh/` | template fitur baru (tidak dimuat) | — |

## Bentuk modul

```js
module.exports = (api) => ({
  name, cmds: ['.x'], run(mctx),
  menus: { kategori: string | (cf) => string }, menuOrder, // kecil = lebih atas
  direct?, onAny?, onText?, flush?, expose?,
})
```

Cara membuat fitur baru: salin `_contoh/` menjadi `modul/<namafitur>/` (tanpa `_`), ubah isinya, restart bot.

## Alias
Alias perintah (mis. `.ytmp4` → `.yt`) ada di satu tabel `CMD_ALIASES` di `virgobot.js`, bukan di tiap modul. Alias yang didaftarkan langsung oleh modul (mis. `.remini`, `.profil`, `.balapkuda`) tetap di modulnya.

## Menu
Tiap modul membawa teks menunya sendiri:
`menus: { stiker: (cf) => `...`, pengaturan: '...' }` dan `menuOrder` (kecil = lebih atas).
Bagian: stiker efek audio unduh alatgambar carigambar akun ekonomi game hiburan grup pengaturan lainnya, ditambah tersembunyi `rahasia` dan `status` (hanya owner).

## Modul pemain
`akun/ wallet/ judi/ pinjol/ takdir/` berisi perintahnya. Data pemain, mesin slot/pinjol/takdir, taruhan, dan balasan angka ada di `_inti/` (di-require langsung oleh `virgobot.js`; jangan dihapus walau berawalan `_`).

## Mesin inti `_inti/` (bukan modul perintah)
Folder berawalan `_` tidak dimuat loader perintah. `virgobot.js` me-require file-file di bawah ini **berurutan** dengan objek bersama `intiCore` (getter `core.X`, dibaca saat dipakai). **Jangan hapus, jangan tukar urutan require.**

| File | Isi |
|---|---|
| `sistem.js` | pemantauan CPU/RAM/disk, versi Baileys (.ping/.info) |
| `infra.js` | cache & retry, file sementara, antrean tugas, cache hasil unduhan/stiker |
| `keamanan.js` | blacklist, deteksi link, penjaga `.antilink` (`antilinkGuard`), penolakan telepon `.antitlp` (`antiTeleponOnCall`) |
| `stiker.js` | patch protobuf stiker audio, EXIF, konversi, encoder WebP, stiker suara, meme |
| `unduh.js` | yt-dlp/gallery-dl, `.play`, platform, Niconico, `.sauce`, Spotify, catatan `.del` |
| `gambar.js` | pencarian gambar, Pixiv, Pinterest |
| `grup.js` | helper admin grup, sambutan member baru |
| `qr.js` | pustaka QR (qrcode/jsqr) dan konstanta `.qr`/`.qrscan` |
| `afk.js` | pushName, penyimpanan dan pengecekan AFK |
| `dasar.js` `takdir.js` `slot.js` `pinjol.js` `pemain.js` `taruhan.js` `balasan.js` | data pemain, judol, pinjol, taruhan, balasan angka |
| `apicadangan.js` | klien API cadangan untuk `hd`, `rembg`, `ai` (helper murni, di-require langsung oleh modulnya) |
| `cariprogram.js` | pencari program lokal (waifu2x, rembg) untuk `hd` dan `rembg` (helper murni) |

Variabel `let` yang dipakai lintas file (`running`, `qrLib`, `jsQrLib`, `afkData`) diakses lewat getter (`infraInti.running`, dst.), bukan salinan, supaya nilainya selalu terbaru.
