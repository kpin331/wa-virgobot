> Peta arsitektur lengkap (alur pesan, urutan require, cheat sheet troubleshooting): lihat `README.md` di folder utama bot.

# Folder `modul/` — satu fitur, satu folder

Bot memuat otomatis: `modul/<nama>/index.js` (gaya folder). Nama berawalan `_` diabaikan.

| Folder | Perintah |
|---|---|
| `ai/` | .ai .aimodel .aiprompt .aiharga .aitemp (Ollama lokal → API cadangan: OpenAI/Gemini) |
| `stiker/` | .s .sd .sa .sad .sbs* .sc* .smeme .smemed .swm .setpack .setauthor .setlimitsa .setfps |
| `konversi/` | .toimg .togif .tovid .tomp3 .pudin .burikin |
| `unduh/` | .dl .dla .play .spotify .nndsearch .sauce .del .fb .ig .yt .tt .x .twitter .nnd (+ `kit.js`: balasan angka/pilihan) |
| `gambar/` | .pin .pixiv .nsfw |
| `grup/` | .listadmin .infogc .getppgc .setgambarsm .hidetag .kick .setppgc .setnamagc .setdeskripsigc .sambutmember .getpp .tambahkegrup |
| `keamanan/` | .antitlp .antilink .privatebot .testowner .blacklist .unblacklist .listblacklist |
| `sistem/` | .ping .info .dlplatformcepat |
| `alat/` | .qr .qrscan |
| `crop/` | .crop (potong gambar ke rasio bebas) |
| `hd/` | .hd .remini .upscale .waifu2x (perbesar anime sesuai `hd_skala`, bawaan 2x; waifu2x lokal → API cadangan) |
| `rembg/` | .rembg .removebg .nobg (hapus background; rembg lokal → API cadangan) |
| `afk/` | .afk (pengecekan AFK saat pesan masuk masih di virgobot.js) |
| `balap/` | .balap .balapkuda .balapuma (balap kuda, hanya grup, taruhan lewat `api.wager`) |
| `gacha/` | .gacha .koleksi .pajang .copot (gacha fumo; data `fumo.json`; animasi kapsul + pilihan 1x/10x) |
| `hiburan/` | .fc .rawr .kontakowner .apelbusuk .kerangajaib .omkegams .omkegamstl .ragnamok |
| `level/` | .level .toplevel |
| `inves/` | .inves .cekinves .cekkoin .tarikinves |
| `fx/` | .fx .forex .cekfx .cekforex .tarikfx .tarikforex |
| `blackjack/` | .bj .blackjack |
| `suit/` | .suit |
| `tictactoe/` | .ttt .tictactoe |
| `tebakangka/` | .tebakangka |
| `tebakkata/` | .tebakkata |
| `math/` | .math |
| `family100/` | .family100 |
| `doa/` | .doa |
| `announcement/` | .announcement |
| `status/` | .statusview .statusreact .statusemoji .statusdl .statusaman (tersembunyi: `.menu status`, hanya owner; diatur nomor bot/owner asli) |
| `_contoh/` | template fitur baru (tidak dimuat) |

## Alias
Alias perintah (mis. `.ytmp4` → `.yt`) ada di satu tabel `CMD_ALIASES` di `virgobot.js`, bukan di tiap modul.

## Menu
Tiap modul membawa teks menunya sendiri:
`menus: { stiker: (cf) => `...`, pengaturan: '...' }` dan `menuOrder` (kecil = lebih atas).
Bagian: stiker efek audio unduh alatgambar carigambar akun ekonomi game hiburan grup pengaturan lainnya rahasia.

## Modul pemain
`akun/ wallet/ judi/ pinjol/ takdir/` berisi perintahnya. Data pemain, mesin slot/pinjol/takdir, taruhan, dan balasan angka ada di `_inti/` (di-require langsung oleh virgobot.js; jangan dihapus walau berawalan "_").

## Mesin inti `_inti/` (bukan modul perintah)
Folder berawalan `_` tidak dimuat loader perintah. `virgobot.js` me-require-nya langsung, berurutan, dengan objek bersama `intiCore` (getter `core.X`, dibaca saat dipakai). **Jangan hapus, jangan tukar urutan require.**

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
| `dasar.js` `pemain.js` `slot.js` `pinjol.js` `takdir.js` `taruhan.js` `balasan.js` | data pemain, judol, pinjol, taruhan, balasan angka |

Variabel `let` yang dipakai lintas file (`running`, `qrLib`, `jsQrLib`, `afkData`) diakses lewat getter (`infraInti.running`, dst.), bukan salinan, supaya nilainya selalu terbaru.

