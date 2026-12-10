# VirgoBot — Peta Arsitektur

Bot WhatsApp Node.js (Baileys), jalan di Windows `C:\stickerbot` lewat `start.bat`.
Dokumen ini = peta supaya tidak perlu membaca ulang semua file. Nomor baris sengaja tidak dicatat (cepat basi); cari lewat nama fungsi.

**Satu kalimat:** `virgobot.js` mengurus koneksi + routing pesan + loader; semua fitur ada di `modul/<fitur>/`; mesin bersama yang dipakai banyak fitur ada di `modul/_inti/`.

---

## 0. Instalasi & menjalankan (PC baru / hasil clone)

**Kebutuhan:**

| Wajib | Keterangan |
|---|---|
| Node.js **20+** (disarankan 22/24) | Baileys 7 menolak Node lebih lama. Cek: `node -v` |
| `ffmpeg` di PATH | Konversi video/audio/gif, stiker animasi, `.tomp3`, `.togif` |
| `yt-dlp` + `gallery-dl` di PATH | `.dl .play .spotify .nnd .sauce` dan tautan platform (termasuk video Pinterest). Tanpa ini fitur unduh gagal (galat "Command failed") |
| Python + pip | Untuk memasang `yt-dlp` dan `gallery-dl` |

**Opsional:** [Ollama](https://ollama.com) + model (default `gemma3:270m`, lihat `ai_config.json`) untuk `.ai`. Login QR tidak perlu memasang apa pun — `qrcode-terminal` sudah ada di `package.json`.

**Langkah:**

1. `npm install` (sekaligus setelah `git pull` bila `package.json` berubah).
2. Salin `start.example.bat` → **`start.bat`**, lalu isi minimal `BOT_NUMBER` dan `OWNER`. Opsional: `OWNER_LID`, `PIXIV_COOKIE`, `SAUCENAO_API_KEY`, `GDL_COOKIES`.
   Repo ini fokus Windows (`start.bat`). Kalau mau jalan di Linux/Mac, `start.example.sh` masih disediakan: salin jadi `start.sh`, `chmod +x start.sh`, lalu `./start.sh`.
3. Jalankan `start.bat`. Saat pertama kali, bot menanyakan cara login: **1 = kode pairing**, **2 = QR code**.
   - Kode pairing: WhatsApp nomor bot → **Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon** → masukkan kode 8 digit.
   - QR: scan lewat **Tautkan perangkat**.
   - Bisa dipaksa tanpa prompt lewat env `LOGIN_MODE=qr` atau `LOGIN_MODE=kode`.
4. Folder **`auth/`** dibuat otomatis dan menyimpan sesi login. **Jangan di-commit atau dibagikan** — siapa pun yang punya folder ini bisa memakai bot.
5. Menghentikan bot: `Ctrl+C` atau tutup jendela. Kalau bot mati paksa lalu muncul `Bot sudah berjalan (PID …)`, hapus `bot.lock`.
6. **Diagnosa cookie & kredensial:** `node cek-cookies.js` membaca `GDL_COOKIES`/`cookies.txt` **dan** isi `start.bat` (tanpa mencetak nilai rahasia). Tambah `--fix` untuk merapikan file cookie (cadangan dibuat otomatis) dan `--live` untuk tes sungguhan ke SauceNAO, Pixiv, dan Ollama.

**File yang sengaja TIDAK ada di repo (lihat `.gitignore`) dan harus dibuat/disiapkan sendiri:** `start.bat`, `auth/`, `cookies.txt`, `user.json`, `dataplayerjudol.json`, `inves.json`, `fx.json`, `afk.json`, `taruhan.json`, `fumo.json` (koleksi gacha; dibuat otomatis saat pertama kali ada yang menarik). Tanpa `start.bat`, bot tidak akan jalan — itu bukan bug.

---

## 1. Peta folder & file

```
C:\stickerbot\
├─ virgobot.js         INTI: pengaturan, menu, .menu, .aktif/.nonaktif, loader modul,
│                      handle() (routing pesan), auth/backup, koneksi, shutdown. (~1.250 baris)
├─ start.bat           mengisi env (BOT_NUMBER, OWNER, dst.) lalu menjalankan virgobot.js
├─ start.example.bat   contoh start.bat tanpa data pribadi (yang ini yang ada di repo)
├─ start.example.sh    contoh versi Linux/Mac (opsional; tidak dipakai di Windows)
├─ restore-auth.js     pulihkan auth/ dari auth_backup/ (bot harus mati): `node restore-auth.js [list|2]`
├─ cek-cookies.js      diagnosa cookies.txt + env/API: `node cek-cookies.js [file] [--fix] [--live]`
├─ modul\
│  ├─ _inti\           MESIN BERSAMA (bukan perintah). Di-require langsung oleh virgobot.js. Lihat §4.
│  ├─ <fitur>\index.js MODUL FITUR (satu fitur satu folder). Dimuat otomatis.
│  ├─ _contoh\         template fitur baru (tidak dimuat)
│  └─ README.md        ringkasan singkat folder modul
├─ config.json         pengaturan runtime: grup aktif, blacklist, antiLink, antiTelepon, privateBot, pack/author stiker, mode slot
├─ user.json           akun pemain (nama, wallet, xp, level, bio, ...)
├─ dataplayerjudol.json  data judol/takdir/pinjol per pemain (kunci sama dengan user.json)
├─ taruhan.json        taruhan yang sedang berjalan (dipakai pemulihan setelah crash)
├─ afk.json            data AFK
├─ inves.json / fx.json / fumo.json / ai_config.json   data modul inves, fx, gacha (koleksi fumo), ai
├─ auth\ auth_backup\  sesi WhatsApp + cadangannya (JANGAN dihapus/di-commit)
├─ tmp\                file sementara + cache unduhan/stiker (dibuat otomatis, aman dihapus)
├─ testowners\         data owner uji (dibuat otomatis oleh .testowner)
├─ menu.jpg  sambutmember.jpg  meme.ttf   aset opsional
└─ bot.lock            kunci satu-instance (hapus manual kalau bot mati paksa dan bilang "sudah berjalan")
```

Semua file data ada di **folder utama**, bukan di dalam `modul/`. Mengganti isi `modul/` tidak menghapus data.

---

## 2. Alur pesan masuk (urutan ini penting)

`sock.ev 'messages.upsert'` di `start()` → `handle(sock, msg, isOwner)`:

1. **Penyaringan awal (`start()`):** abaikan status/duplikat (`seen`), tentukan owner (`OWNER_IDS`, test-owner), **blacklist** (`isBlacklisted`, owner kebal), simpan stiker masuk (`rememberIncomingSticker`).
2. **`handle()`:**
   1. Mode privat (`conf.privateBot`) → non-owner diabaikan.
   2. Membangun konteks `c`: `send, reply, react, submit (antrean), cutNotice`.
   3. **AFK:** `rememberPushName` + `afkOnMessage` (kecuali perintah `.afk`).
   4. Grup: **`.aktif`/`.nonaktif`** diproses sebelum cek grup aktif; grup belum aktif → berhenti. Lalu **`antilinkGuard`** (hapus link member biasa).
   5. **`modHooks`**: `onAny` semua modul (XP level), lalu `onText` (jawaban game: tebakkata, math, family100, suit, tebakangka). Dilewati bila pesan sedang menunggu balasan angka.
   6. **Balasan angka `gamePending`** (gender `.daftar`, bansos `.slot`, verifikasi `.jualorgan`) → `playerReply`.
   7. **`modApi.unduh.pending(ctx)`**: balasan angka untuk `.dl`, `.sauce`, `.nndsearch`, `.play`.
   8. **`DIRECT_CMDS`** → modul "direct" dijalankan dengan konteks lengkap (cek `GROUP_CMDS` bila hanya grup).
   9. **`.menu` / `.help`** (ada di `virgobot.js`).
   10. **`PLAYER_CMDS`** → `playerCommand` → `MOD_CMDS` (modul non-direct; galat ditangkap dan dibalas "❌ Terjadi kesalahan").
3. Event lain di `start()`: `call` → `antiTeleponOnCall`; `group-participants.update` → `welcomeMembers`; `sock.sendMessage` dibungkus untuk `refreshSessions` + `cacheSent`.

---

## 3. Sistem modul (loader di `virgobot.js`)

- **Lokasi dimuat:** `modul/<nama>/index.js` (berkas `.js` langsung di `modul/` juga diterima). Berawalan `_` diabaikan. Urutan muat = urutan nama. Modul rusak hanya dilewati (log `❌ Modul X gagal dimuat`), bot tidak crash.
- **Bentuk modul:** `module.exports = (api) => ({ name, cmds:[...], run(c), menus:{kategori: string|(cf)=>string}, menuOrder, onAny?, onText?, flush?, expose?, direct? })`.
- **`direct: true`** (modul fitur: stiker, unduh, grup, dst.): dilayani langsung oleh `handle()` dengan konteks lengkap, galat naik ke pemanggil. **Non-direct** (judi, wallet, game, ekonomi, dst.): lewat `playerCommand`.
- **Dua pintu ke inti:**
  - `api.*` (`modApi`): daftar kecil untuk modul ekonomi/game (`level`, `inves`, `fx`, `balap`, `gacha`, dll.): `userData/userLoad/userSave/userFind`, `playerSelf`, `judolGet/Ensure`, `rp`, `THIN`, `log/sleep/rand/num`, `wager`, `quiz`, `warnJudi`, `findPlayerTarget`, `parseAmount`, `pinjolSettle/Tail/Aktif`, `makeJsonStore`, `onUserSave/onUserDelete`, `getSock()`, `isShuttingDown()`, `DEAD_TEXT`, `NEED_DAFTAR`, `WALLET_MAX`, `OWNER_IDS`.
  - `api.core.*` (`modApi.core`): ratusan getter ke mesin inti, dipakai modul folder (stiker, unduh, dst.). Nilainya dibaca saat dipakai, jadi selalu terbaru.
- **`expose`:** `level` → `api.level.levelUpText` (dipakai tebakangka/math/family100/tebakkata); `unduh` → `modApi.unduh.pending` (dipakai `handle()`).
- **Menu:** tiap modul membawa teks menunya; bagian: `stiker efek audio unduh alat gambar carigambar akun ekonomi game hiburan grup pengaturan lainnya rahasia`. Kategori kosong disembunyikan; `menuOrder` kecil = lebih atas. Builder (`buildMenu*`, `MENU_ALIASES`) ada di `virgobot.js`.
- **Shutdown:** `shutdown()` memanggil `flush()` tiap modul (game menyimpan/refund state).

### Modul yang ada

| Folder / file | Perintah | Menu | Catatan |
|---|---|---|---|
| `stiker/` | .s .sd .sa .sad .sbs* .sc* .smeme .smemed .swm .setpack .setauthor .setlimitsa .setfps | stiker, pengaturan | direct; mesin: `_inti/stiker.js` |
| `konversi/` | .toimg .togif .tovid .tomp3 .pudin .burikin | audio, efek | direct; mesin: `_inti/stiker.js` |
| `unduh/` (+`kit.js`) | .dl .dla .play .spotify .nndsearch .sauce .del .fb .ig .yt .tt .x .twitter .nnd | unduh, audio, carigambar, lainnya | direct; mesin: `_inti/unduh.js`; `kit.js` = balasan angka; `.dl` juga menerima link **video Pinterest** (lihat catatan Pinterest di bawah tabel) |
| `gambar/` | .pin .pixiv .nsfw | carigambar, pengaturan | direct; mesin: `_inti/gambar.js`; `.pin <link>` mendukung pin gambar **dan video** |
| `grup/` | .listadmin .infogc .getppgc .setgambarsm .hidetag .kick .setppgc .setnamagc .setdeskripsigc .sambutmember .getpp .tambahkegrup | grup, pengaturan | direct; helper: `_inti/grup.js` |
| `keamanan/` | .antitlp .antilink .privatebot .testowner .blacklist .unblacklist .listblacklist | grup, pengaturan | direct; penjaga: `_inti/keamanan.js` |
| `afk/` | .afk | grup | direct; pengecekan pesan masuk di `_inti/afk.js` |
| `alat/` | .qr .qrscan | — | direct; pustaka: `_inti/qr.js` |
| `sistem/` | .ping .info .dlplatformcepat | lainnya, pengaturan | direct; angka dari `_inti/sistem.js` |
| `hiburan/` | .fc .rawr .kontakowner .apelbusuk .kerangajaib .omkegams .omkegamstl **.ragnamok** | hiburan, lainnya, rahasia | `.ragnamok` = balasan troll, **jangan diubah**; translator Omke Gams di catatan di bawah tabel |
| `ai/` | .ai .aimodel .aiprompt .aiharga .aitemp | hiburan, pengaturan | mandiri; `ai_config.json` |
| `akun/` | .daftar .profile/.profil .setbio .deluser/.hapususer | akun, rahasia | |
| `wallet/` | .wallet .daily .transferwallet .redeem .topsultan .topwallet .topbottom .topgembel .tambahwallet .kurangiwallet .setredeem | ekonomi, pengaturan | |
| `judi/` | .slot .tobat **.settingslot** .kirimbansos | ekonomi, rahasia | mesin: `_inti/slot.js`, `taruhan.js`; lihat catatan judi di bawah tabel |
| `pinjol/` | .pinjol .bayarpinjol | ekonomi | mesin: `_inti/pinjol.js` |
| `takdir/` | .vasektomi .jualorgan/.jualginjal .revive | rahasia | mesin: `_inti/takdir.js` |
| `level/` | .level .toplevel | akun | meng-`expose` `levelUpText` dan `addXp` |
| `inves/` | .inves .cekinves **.cekkoin** .tarikinves | ekonomi | detail inves di bawah tabel |
| `fx/` | .fx .forex .cekfx .cekforex .tarikfx .tarikforex (+ `.fx ubah` untuk SL/TP) | ekonomi | detail fx di bawah tabel |
| `balap/` | .balap .balapkuda .balapuma | game | hanya grup; taruhan lewat `api.wager`; lihat catatan balap di bawah tabel |
| `gacha/` | .gacha .koleksi .pajang .copot | game | data `fumo.json`; animasi kapsul + pilihan 1x/10x; `expose.profileLine` dipakai `akun/` untuk baris profil; lihat catatan gacha di bawah tabel |
| `blackjack/` | .bj .blackjack | game | pakai `api.wager` dari `_inti/taruhan.js` |
| `suit/` | .suit | game | pakai `api.wager` dari `_inti/taruhan.js` |
| `tictactoe/` | .ttt .tictactoe | game | pakai `api.wager` dari `_inti/taruhan.js` |
| `tebakangka/` | .tebakangka | game | pakai `api.quiz` & `api.level` |
| `tebakkata/` | .tebakkata | game | pakai `api.quiz` & `api.level` |
| `math/` | .math | game | pakai `api.quiz` & `api.level` |
| `family100/` | .family100 | game | pakai `api.quiz` & `api.level` |
| `tebakbendera/` | .tebakbendera | game | pakai `api.quiz` & `api.level` |
| `tebaktokoh/` | .tebaktokoh | game | pakai `api.quiz` & `api.level` |
| `tebakunsur/` | .tebakunsur | game | pakai `api.quiz` & `api.level` |
| `deretangka/` | .deretangka | game | deret angka TIU CPNS; pakai `api.quiz` & `api.level` |
| `doa/` | .doa | hiburan | placebo, tanpa RNG |
| `announcement/` | .announcement | pengaturan | broadcast ke grup aktif (khusus owner asli) |

### Catatan unduhan video platform (`.dl`, `.ig`, `.tt`, `.fb`, `.x`)

- **Kualitas:** IG, TikTok, FB, dan X mengambil video terbaik sampai 1080p (sebelumnya dibatasi 720p), dengan prioritas H.264/AAC. YouTube dan Niconico tetap memakai batas lamanya (720p).
- **Kompatibilitas WhatsApp:** WhatsApp menolak video dengan pesan "This video isn't available because something is wrong with the file" bila isinya bukan H.264 + AAC, piksel bukan 8-bit yuv420p, dimensi ganjil, atau indeks MP4 (`moov`) tidak di awal berkas. `ensureWhatsAppVideo` (`_inti/unduh.js`) memeriksa semua video unduhan (termasuk hasil gallery-dl) dan hanya mengubah yang perlu: remux cepat bila cuma `moov`, encode audio bila codec audio salah, atau encode H.264 ulang bila video HEVC/VP9/AV1. Video yang sudah aman tidak disentuh.
- **Cache:** hasil yang sudah disesuaikan disimpan dengan kunci `video_wa_hq`, jadi berkas lama di cache tidak dipakai lagi.

### Catatan Pinterest (`.pin` dan `.dl`)

- **`.pin <kata kunci>`**: cari gambar (tidak berubah). **`.pin <link pin>`**: pin gambar dikirim sebagai gambar; **pin video dikirim sebagai video** (sebelumnya ditolak "belum didukung"). Link `pin.it/...`, domain regional (`id.pinterest.com` dst.), dan slug `/pin/judul--<id>/` diterima.
- **`.dl <link pin video>`**: Pinterest ditambahkan ke `.dl` saja (bukan `.dla`, bukan `ALLOWED_HOSTS` global; `.dl` memakai `isAllowedUrl(url, PINTEREST_HOSTS)`). Link board/profil/pencarian ditolak oleh `listUrlMsg` (hanya satu pin atau `pin.it/<kode>`). Kalau pin ternyata gambar, `.dl` jatuh ke gallery-dl (terkirim sebagai foto) atau menyarankan `.pin <link>`.
- **Urutan pengambilan video** (`downloadVideo` di `_inti/unduh.js`): (1) `yt-dlp` memakai ekstraktor Pinterest bawaannya; (2) kalau gagal, `downloadPinterestVideoDirect` (`_inti/gambar.js`) mengambil mp4 (atau HLS lewat ffmpeg) langsung dari halaman pin; (3) di handler, `tryGalleryFallback` (`gallery-dl`, `pinterest.com` ditambahkan ke `GDL_HOSTS`). Bila (2) juga gagal, galat asli yt-dlp yang dilempar.
- **Normalisasi:** `normalizePinterestPinUrl` mengubah link apa pun menjadi `https://www.pinterest.com/pin/<id>/` (yt-dlp tidak mengenal `pin.it`), jadi cache `video_wa_hq` juga sama untuk semua bentuk link.
- **Deteksi video** (`fetchPinterestPinPage`): meta `og:video`/`twitter:player:stream`, lalu JSON data pin itu sendiri (`video_list`, termasuk story pin), bukan video "pin terkait". Bila hanya tebakan (`weak: true`) dan unduhan video gagal, `.pin` mengirim gambarnya.
- Tidak butuh cookie. Pin privat/dihapus akan membalas galat biasa.

### Catatan modul `hiburan/` (Omke Gams)

- **`.omkegams <kata>`**: (1) akhiran `nya` → `.x` (mis. `punyanya` → `pu.x.x`); (2) sisip `m` setelah vokal (kecuali vokal terakhir dan sebelum `m` alami), mis. `makan` → `mamkamn`, `matahari` → `mamtamhamriers`; (3) `b/p/f` → `v` (mis. `bapak` → `vamvamkers`); (4) akhiran khas: kata kecil berakhiran `i`/`k` → `ers` (mis. `ini` → `imniers`, `kakak` → `kamkamkers`), kata kapital berakhiran `i` → `m` (mis. `Ironi` → `Imromnim`). Beberapa kata dari teks contoh punya bentuk khusus yang tidak ikut aturan umum (mis. `sambil` → `sammvil`, `sana` → `samnam`).
- **`.omkegamstl <kata>`**: kebalikannya. Karena `b/p/f` semuanya menjadi `v` (tidak bisa dibedakan lagi), hasil `.omkegams` disimpan di memo per kata (di memori, maks 1.000 entri) supaya bisa kembali persis. Tanpa memo (mis. kata dari luar) `v` ditebak menjadi `b` lalu `m` sisipan dan akhiran khas dilepas secara coba-coba sampai hasilnya cocok.
- Keduanya menerima teks dari argumen atau pesan yang di-reply, maks 2.000 karakter. Kode di `hiburan/index.js`.

### Catatan modul `judi/` (slot)

- **`.settingslot` (owner, hanya di `.menu rahasia`, non-owner tidak dibalas):** satu perintah untuk semua mode mesin slot. Menggantikan `.slotnormal` dan `.slotrtp` yang sudah tidak ada.
  - `.settingslot adaptif` (alias `off`) · `.settingslot normal` (kata lama `on` masih diterima; di `config.json` tetap tersimpan sebagai `slotMode: "on"`) · `.settingslot gacor` · `.settingslot rtp <0-321>` atau preset (`pelit`=70, `normal`=95, `adil`=100, `gacor`=120, `maks`=321) · tanpa argumen = status.
  - Hanya satu mode aktif dalam satu waktu (disimpan di `config.json`, lihat §6). Nilai `slotRtp` tetap tersimpan saat pindah ke mode lain.
- **Mesin (`_inti/slot.js`):** `adaptif` = mode "umpan lalu jerat" lama (jangan diubah, itu fitur satir owner); `normal` (`on`) = tabel tetap RTP 95; `gacor` = tabel tetap RTP 120; `rtp` = tabel tetap dari `slotRtpTable(conf.slotRtp)` (RTP 95 dan 120 menghasilkan tabel yang sama persis dengan `normal` dan `gacor`). Di RTP ~276 peluang kalah sudah 0, di ~320,5 seri juga 0, jadi **RTP 321 (`maks`) = setiap spin menang** (jackpot 1,7%, besar 12,8%, menang 85,5%); nilai di atas batas itu dijepit ke tabel tersebut. `slotExecute` tetap **sinkron** (cek saldo, potong, simpan hasil sekaligus). Teks hasil (`slotText`) sama di semua mode supaya pemain tidak bisa menebak setelan.
- **Animasi putar (`judi/index.js`, `slotPlay`):** hasil sudah final dan tersimpan sebelum animasi. Alurnya: delay awal 0,4-1,0 dtk, lalu `send` (jeda mengetik bawaan), 3 frame putar lewat **edit pesan WhatsApp** (`sendMessage(jid, { text, edit: key })`), lalu hasil akhir. Jumlah frame dan jeda tidak bergantung pada hasil atau mode. Jika edit gagal, hasil akhir dikirim sebagai balasan baru; saat shutdown, jeda frame terakhir dilewati supaya hasil tidak tertunda.
- **Pengaman race:** `slotBusy` (Set per pemain) mengabaikan diam-diam `.slot` kedua dari pemain yang sama selama animasi; maksimal 4 animasi serentak (`SLOT_ANIM_MAX_PARALLEL`), selebihnya langsung hasil akhir. Cooldown `canNotify` tetap dihitung seperti semula.
- **Belum teranimasi:** spin pertama setelah memilih bansos (jalur `gameAsk` ke `balasan.js`) masih muncul instan.
- **Efek samping:** saldo sudah dipotong sebelum animasi selesai, jadi `.wallet` bisa memperlihatkan hasil lebih dulu.

### Catatan modul `balap/` (balap kuda)

- **Alur:** `.balap` membuka balapan + jendela taruhan 60 dtk (hanya grup; di chat pribadi ditolak). `.balap` lagi saat terbuka = status (daftar kuda, pot, sisa waktu). Taruhan: `.balap <nominal> <no kuda 1-6>` (contoh `.balap 10k 3`, min Rp1.000, satu taruhan per pemain; nominal diparse `parseAmount`, jadi `10k`/`10rb`/`1jt` jalan, `all` tidak). Alias perintah: `.balapkuda`, `.balapuma`. State balapan hanya di memori (`races`, per grup).
- **Kuda (`HORSE_POOL`, 33 kuda):** setiap `.balap` dibuka, 6 kuda dipilih secara acak (`pickRaceHorses`) dari 33 kuda (`Hujan Nasi`, `Cahaya Musim Semi`, `Kapal Emas`, `Kaisar Laut Timur`, `Topi Oguri`, `McQueen Mata Putih`, serta 27 variasi kuda lain seperti `Pekan Istimewa`, `Suzuka yang Sunyi`, `Rudolf Simbolis`, dll.). **Peluang menang:** bila `Cahaya Musim Semi` (`haru: true`) ikut balapan, peluangnya 1% (`HARU_WIN_PCT`), sisanya rata ±19,8% per kuda (`pickWinner`), dan kalau tidak menang ia selalu finis terakhir di tampilan (`finishOrder`); bila tidak ikut, keenam kuda berpeluang sama.
- **Pembayaran (`settleRace`):** pot = jumlah semua taruhan; potongan rumah 5% (`HOUSE_PCT`, dihitung `pot − floor(0,95 × pot)` sehingga dibulatkan ke atas) **hilang dari peredaran (sink saldo)**; sisanya dibagi ke penebak benar sebanding taruhannya (sisa pembulatan ke taruhan terbesar). Kalah = `wager.pay(hold, 0)`.
- **Refund penuh (tanpa potongan):** kurang dari 2 pemain, atau tidak ada yang menebak kuda pemenang. Catatan: bila *semua* pemain menebak kuda pemenang, tetap kena potongan 5% (sesuai aturan).
- **Pola suit:** `warnJudi` (peringatan bansos; setelah disetujui taruhan dilanjutkan otomatis), pemain `sudahmati` ditolak (`DEAD_TEXT.taruhan`), `flush()` me-refund semua taruhan yang masih terbuka saat shutdown, crash dipulihkan `wager.recover()` lewat `taruhan.json`. Satu pemain = satu game taruhan (`wager.enter`), jadi tidak bisa ikut balap di dua grup atau bersamaan dengan `.bj`/`.suit`. Auto-debet pinjol dijalankan sebelum saldo dicek (kabar/penagih ikut di balasan pemasang), pemain berutang **tidak** diblokir (beda dengan `.suit`).
- **Animasi:** hasil ditentukan dan dibayar **lebih dulu**, animasi cuma menampilkan hasil final: 1 pesan dikirim + 3 edit progres + 1 edit hasil akhir = 5 frame (`playAnimation`, edit lewat `sendMessage(jid, { text, edit: key })`, jeda 0,9-1,4 dtk). Posisi kuda tidak pernah mundur antar-frame (progres tiap kuda dibatasi posisi akhirnya). Jika edit gagal atau bot sedang shutdown, sisa animasi dilewati dan hasil akhir dikirim sebagai pesan baru. Selama animasi `.balap` baru di grup itu ditolak (fase `run`).

### Catatan modul `gacha/` (gacha fumo)

- **Alur & harga:** `.gacha` membuka pilihan dengan balasan angka: 1 = 1x *Rp5.000*, 2 = 10x *Rp45.000* (hemat Rp5.000, min. 1 Rare+ dijamin; tarikan ke-10 dipaksa Rare+ bila 9 sebelumnya Biasa; peluang dalam paksa itu Rare 22:Legendaris 3). `.gacha 1` / `.gacha 10` langsung menampilkan konfirmasi harga sebelum saldo dipotong. Saldo dipotong sinkron setelah konfirmasi (tanpa `await` antara cek dan potong), tidak ada refund. Hanya untuk pemain terdaftar; `sudahmati` ditolak; auto-debet pinjol berjalan seperti `.slot`, `pinjolTail` ikut di balasan.
- **Animasi:** hasil final dan saldo disimpan **lebih dulu**; animasi hanya menampilkan kapsul: 1 pesan dikirim + 3 edit progres + 1 edit hasil akhir (jeda 0,7-1,1 dtk). Maksimal 4 animasi serentak; saat shutdown, jeda frame terakhir dilewati; jika edit gagal, hasil akhir dikirim sebagai balasan baru. Pemain yang gachanya masih berjalan tidak bisa memulai gacha kedua.
- **Peluang:** Biasa 75% · Rare 22% · Legendaris 3%. **Pity:** `pity` = tarikan beruntun tanpa Legendaris; setelah mencapai 50 (`PITY_MAX`), tarikan berikutnya pasti Legendaris, lalu direset. Pity tersimpan per pemain dan berlanjut antar paket.
- **Karakter (31, Touhou):** Biasa (14) Rumia, Daiyousei, Wriggle, Mystia, Kogasa, Letty, Sunny, Luna, Star, Medicine, Kisume, Yamame, Tewi, Nazrin · Rare (10) Cirno, Meiling, Patchouli, Alice, Chen, Aya, Youmu, Reisen, Nitori, Orin · Legendaris (7) Reimu, Marisa, Sakuya, Remilia, Flandre, Yukari, Koishi. Daftar ada di `POOL` (`gacha/index.js`); tiap tingkat dipilih rata. Menambah nama tinggal tambah ke `POOL`; menghapus nama membuat entri lama di `fumo.json` dibuang saat dimuat.
- **Data `fumo.json`:** `{ "<pemain>": { koleksi: { "<fumo>": jumlah }, pity, tarik, pajang: [nama|null ×3] } }`. Fumo ganda = jumlah (×2, ×3). Dimuat dengan validasi (nama tak dikenal dibuang, pajangan yang tak lagi dimiliki dikosongkan). `.deluser` ikut menghapus koleksi (`api.onUserDelete`). Sudah di `.gitignore`.
- **Perintah:** `.koleksi [@tag/nomor]` (koleksi per tingkat + pity + pajangan; milik orang lain tidak menampilkan pity) · `.pajang <slot 1-3> <nama fumo>` (nama tak peka huruf besar/kecil, awalan unik diterima; harus dimiliki; fumo yang sama tidak boleh di dua slot) · `.copot <slot>`.
- **Profil:** `akun/index.js` (`profileText`) menambah satu baris `🧸 Plushie: Reimu | Marisa | Cirno` lewat `api.gacha.profileLine(key)` (slot kosong dilewati; tanpa pajangan baris tidak muncul). Kalau modul gacha gagal dimuat, baris itu hilang tanpa merusak `.profile`.

### Catatan modul ekonomi/game (`inves/`, `fx/`, `tebakangka/`)

- **`inves.js` (model harga v2)**: harga koin deterministik dari `seed + waktu` (tanpa timer), 1 langkah per menit, **tanpa batas 24 jam** (versi lama membeku setelah 24 jam). Harga = `0,1 + 0,9×S` dengan S martingale (adil, tanpa bias, tidak pernah di bawah 0,1x). Tiap koin punya karakter sendiri; koin baru lebih liar lalu makin tenang. Cache harga hanya di memori (dibangun ulang dari seed), jadi tidak ada data baru di disk.
  - Format `inves.json`: `{ coins: { "<koin>": { seed, start, v: 2 } }, pos: { "<pemain>": { "<koin>": { shares, modal } } } }`. Koin tanpa `v` = format lama; **saat dimuat otomatis dimigrasi** (pengali lama dilipat ke `shares`, nilai posisi tetap sama, koin tanpa pemegang dibuang). Tidak perlu tindakan manual.
  - Perintah `.cekkoin [koin]` hanya membaca (harga, perubahan 1j/24j, grafik mini); tidak mengubah data.
- **`fx.js`**: pasar tutup **Sabtu–Minggu WIB** (harga diam, tidak bisa buka/tutup/ubah posisi; `.cekfx` tetap bisa). Memakai `setInterval` (60 dtk, `unref`, dibersihkan di `flush()`) untuk memberi notifikasi SL/TP/likuidasi ke chat pembuka posisi lewat `api.getSock()`. Data `fx.json` (`salt` + `pos`).
- **`tebakangka.js`**: hanya grup, state di memori (hilang saat restart, tidak ada file data), `flush()` membatalkan timer. Maks 12 tebakan per game; 5 salah pertama bebas, mulai salah ke-6 hadiah menyusut dan pemain yang salah kena jeda. Hadiah dibatasi 20x/jam per pemain (di memori). Memakai `api.quiz` (kunci satu-game-per-grup) dan `api.level` (XP).
- Ketiganya hanya memakai `api.*` (`modApi`), tidak boleh memakai `api.core` atau `require` file utama.

---

## 4. Mesin inti `modul/_inti/`

Dimuat oleh `virgobot.js` lewat `require('./modul/_inti/<x>')(intiCore)`. Setiap file berbentuk `module.exports = (core) => { ...; return { ... } }`. **`intiCore`** adalah objek getter (`get X() { return X }`) di `virgobot.js`; file `_inti` memakai `core.X` untuk apa pun milik file lain.

### 4.1 Urutan `require` (WAJIB dijaga)

```
sistem → infra → keamanan → stiker → unduh → gambar → grup → qr → afk      ← mesin umum
dasar → takdir → slot → pinjol → pemain → taruhan → balasan               ← mesin pemain/judol
```

Kenapa penting:
- Semua `require` terjadi **sebelum** `modApi`/`loadModules()` dibuat, karena `modApi` membaca nama-nama ini.
- Kode yang berjalan **saat dimuat** (bukan di dalam fungsi) hanya boleh memakai nama yang sudah ada saat itu: `keamanan` memanggil `loadConf()`; `stiker` mem-patch protobuf `proto`; **`taruhan` menjalankan `wager.recover()` (refund taruhan sisa crash) tepat saat dimuat**, jadi log `♻️ Taruhan crash dipulihkan` muncul saat bot start, sebelum login.
- Jangan menukar urutan di grup kedua tanpa memeriksa pemakaian nama saat muat.

### 4.2 Aturan menulis di `_inti`

1. Nama dari file lain → `core.nama` (lazy). Menambah nama baru yang dipakai lintas file = tambah getter di `intiCore` (dan di `modApi.core` bila modul folder memakainya).
2. Boleh `const { log, num, loadConf, fs, ... } = core` di baris atas **hanya** untuk const/fungsi milik `virgobot.js` yang sudah ada sebelum blok require (pengaturan, `log`, `loadConf`, modul Node, Baileys).
3. Variabel `let` yang dibaca lintas file (`running` di infra, `qrLib`/`jsQrLib` di qr, `afkData` di afk) **tidak boleh** di-destructure; diakses lewat getter: `infraInti.running`, `qrInti.qrLib`, `afkInti.afkData`.
4. Jangan `require('../../virgobot')` dari mana pun (modul tidak boleh require file utama).

### 4.3 Isi tiap file `_inti` dan fungsi penting

| File | Peran | Fungsi/konstanta penting (`core.X`) |
|---|---|---|
| `sistem.js` | pemantauan sumber daya | `cpuUsage`, `botCpuUsage`, `ramLimitInfo`, `cpuLimitInfo`, `fmtUptime`, `fmtGB`, `BAILEYS_VERSION` |
| `infra.js` | cache, tmp, antrean, test-owner | `withTimeout`, `canNotify`, `cleanTmp/clearTmp`, `ensureDiskRoom`, `queue`, `activeUsers`, `runQueue`, `running`*, `cachedProduce`, `cacheLookup/Store/Sweep`, `cacheSent`, `refreshSessions`, `learnAliases`, `isTestOwnerJids`, `protectedReason` |
| `keamanan.js` | blacklist, link, penjaga | `isBlacklisted`, `setBlacklist`, `normNum`, `collectTargets`, `hasLink`, `antilinkGuard`, `antiTeleponOnCall`, `incomingStickers`, `rememberIncomingSticker` |
| `stiker.js` | mesin stiker & konversi | `addExif`, `toStickerImage`, `makeVF/VFSbs/VFCrop`, `makeAnimatedWebp`, `makeSbsaWebp`, `makeSadWebp`, `buildSoundSticker`, `relaySound`, `probeVideoInfo/Duration/Fps`, `makeOgg`, `webpToPng`, `animatedWebpToGif`, `renderMemeStillWebp`, `burnMemeVideo`, `pudinFilter`, `findStickerSource`, `loadSticker`, `parsePackArg`, `LINE`, `THIN` (garis menu) |
| `unduh.js` | mesin unduhan (+ cadangan video Pinterest) | `downloadVideo/Audio/Music`, `extractAudio`, `ensureWhatsAppVideo`, `tryGalleryFallback`, `ytdlpWhy`, `isAllowedUrl`, `findUrl`, `PLATFORMS`, `isPlatformUrl`, `dlPending/dlAsking`, `playPending`, `searchSongsYtm`, `searchNiconico`, `nndSearchPending`, `sauceNaoSearch`, `saucePending`, `spotifyResolve`, `resolveMedia`, `unwrapDoc`, `delRecords/recordResult` (catatan `.del`, hanya di memori) |
| `gambar.js` | gambar & tautan | `fetchImageBuffer`, `downloadPinimg`, `pinterestSearch`, `pixivSearch`, `fetchPixivImage`, `fetchPinterestPinPage` (gambar/video), `resolvePinterestShortLink`, `normalizePinterestPinUrl`, `downloadPinterestVideoDirect`, `isPixivHost/isPinterestHost` |
| `grup.js` | helper grup & sambutan | `getMeta`, `findParticipant`, `isAdminP`, `senderIds`, `botIds`, `participantNums`, `rawArg`, `GROUP_CMDS`, `GROUP_ONLY_TEXT`, `getWelcome`, `welcomeMembers` |
| `qr.js` | pustaka QR | `qrLib`*, `jsQrLib`*, `QR_MAX_BYTES`, `QRSCAN_SIZES`, `QRSCAN_MAX_REPLY` |
| `afk.js` | AFK & nama panggilan | `afkOnMessage`, `afkLoad/Save/Find/Reindex`, `afkData`*, `fmtAfkDur`, `pushNames`, `rememberPushName`, `senderNums` |
| `dasar.js` | konstanta pemain | `USER_FILE`, `JUDOL_FILE`, `WAGER_FILE`, `START_WALLET`, `WALLET_MAX`, `NEED_DAFTAR`, `GAME_WAIT_MS`, `rp` (format Rp) |
| `takdir.js` | vasektomi/organ/revive/daftar | `vasektomiExecute`, `organResolve`, `reviveExecute`, `registerPlayer/Done`, `playerIsOwner` |
| `slot.js` | mesin slot (adaptif, normal, gacor, RTP bebas) | `slotExecute`, `slotText`, `slotReplyError`, `slotSecretHint`, `slotRtpTable`, `slotRtpSpin`, `SLOT_MIN_BET`, `SLOT_COOLDOWN_MS` |
| `pinjol.js` | mesin pinjol | `pinjolOf/State/Settle/Quote/Ambil/Bayar`, `pinjolWalletBlock`, `pinjol*Text`, `PINJOL_LIMITS` |
| `pemain.js` | data pemain & judol | `userLoad/Save/Find`, `judolLoad/Save/Get/Ensure`, `makeJsonStore`, `playerSelf/Who`, `findPlayerTarget`, `parseAmount`, `parseTargetAmount`, `playerMention`, `gamePending/gameAsk/gameEdit`, `userSaveHooks/userDeleteHooks`, teks (`DEAD_TEXT`, `GENDER_TEXT`, dst.) |
| `taruhan.js` | taruhan, kuis, tobat | `wager` (hold/refund/`recover`), `quiz`, `warnJudi`, `tobatApply`, `TOBAT_COOLDOWN_MS` |
| `balasan.js` | balasan angka pemain | `playerReply` (gender daftar, bansos slot, verifikasi jual organ) |

\* = `let` yang diakses lewat getter (lihat §4.2 butir 3).

Yang **tetap** di `virgobot.js` (juga bisa dibaca lewat `core`): `OWNER_IDS`, `PHONE`, konstanta pengaturan, `CONF/loadConf/saveConf`, `SLOT_MODES/SLOT_MODE_LABEL/slotModeOf` (mode slot: `off`=adaptif, `on`=normal, `gacor`, `rtp`), `log/num/sleep/rand/uid/secs/tsOf`, `execFileP/cmdTimeout`, builder menu, `PLAYER_CMDS`, `currentSock`, `seen`.

### 4.4 Siapa bergantung pada siapa

```
virgobot.js ──intiCore (getter)──► _inti/*  (satu sama lain lewat core.X, lazy)
     │                                  ▲
     ├─ modApi (kecil) ─────────────────┼──► modul/<fitur>/index.js  (game, level, inves, fx, doa, announcement, balap, gacha)
     └─ modApi.core (besar) ────────────┴──► modul/<fitur>/index.js  (stiker, unduh, grup, akun, wallet, judi, pinjol, takdir, dll.)

pemain.js ◄─ dasar, takdir, slot, pinjol, taruhan, balasan   (data pemain = pusat ekonomi/game)
taruhan.js ◄─ blackjack, suit, tictactoe, judi (wager)   ·   quiz ◄─ tebakkata, math, family100, tebakangka
stiker.js ◄─ konversi, stiker, unduh (probeVideoInfo)    ·   unduh.js ◄─ gambar (isAllowedUrl, MAX_PHOTO_MB), nnd/sauce
gambar.js ◄─ unduh (fetchImageBuffer di .play), grup (sambutan: fetchImageBuffer)
infra.js  ◄─ hampir semua (antrean `submit`, cache hasil unduhan/stiker, tmp)
grup.js   ◄─ keamanan (isAdminP, getMeta), afk, kick/hidetag, sambutan
```

Lintas-file sengaja lewat `core.*` (lazy), jadi siklus `unduh ↔ gambar` aman.

---

## 5. Cheat sheet troubleshooting

### Fitur → file

| Gejala / fitur | Cek di |
|---|---|
| `.s`, `.sa`, `.sbs`, `.smeme`, `.swm` | perintah: `stiker/index.js` · mesin: `_inti/stiker.js` (EXIF, encoder WebP, stiker suara, meme) |
| Stiker animasi gagal/ukuran | `makeAnimatedWebp`, `webpMaxBytes`, `FINAL_MAX_BYTES` (stiker.js; konstanta di pengaturan `virgobot.js`) |
| `.toimg/.togif/.tovid/.tomp3/.pudin/.burikin` | `konversi/index.js` + `_inti/stiker.js` (`webpToPng`, `animatedWebpToGif`, `makeOgg`, `pudinFilter`) |
| Unduhan `.dl .ig .yt .tt .fb .x .nnd` | `unduh/index.js` + `_inti/unduh.js` (`downloadVideo`, `tryGalleryFallback`, `ytdlpWhy`); yt-dlp/gallery-dl harus ada di PATH |
| Balasan angka unduhan/.play/.sauce tidak jalan | `unduh/kit.js` (`pending`), `dlPending/playPending/saucePending` di `_inti/unduh.js`; dipanggil dari `handle()` langkah 7 |
| `.play` / `.spotify` | `_inti/unduh.js` (`searchSongsYtm`, `downloadMusic`, `spotifyResolve`) |
| `.pin` / `.pixiv` | `gambar/index.js` + `_inti/gambar.js`; cookie `PIXIV_COOKIE` (nilai harus diawali `PHPSESSID=`) |
| Video Pinterest (`.pin <link>` / `.dl <link>`) gagal | log `📌 yt-dlp gagal ...` lalu `⚠️ Ambil langsung gagal ...`; cek `yt-dlp -U` (ekstraktor Pinterest sering diperbarui), `gallery-dl`, dan `fetchPinterestPinPage`/`extractPinVideoUrl` di `_inti/gambar.js` bila Pinterest mengubah struktur halaman |
| Cookie/API terasa tidak jalan (IG/FB/X/Nico minta login, `.sauce`, Pixiv R-18, `.ai`) | `node cek-cookies.js` → baca temuan; `--fix` merapikan cookie, `--live` tes SauceNAO/Pixiv/Ollama |
| `.sauce` | `_inti/unduh.js` (`sauceNaoSearch`, `traceMoeSearch`); `SAUCENAO_API_KEY` |
| AFK tidak muncul/tidak dicabut | `_inti/afk.js` (`afkOnMessage`), dipanggil di `handle()` langkah 3; data `afk.json`; perintah `afk/index.js` |
| Sambutan member baru | `_inti/grup.js` (`welcomeMembers`); event di `start()`; pengaturan `.sambutmember` di `grup/index.js`; gambar `sambutmember.jpg` |
| `.antilink` tidak menghapus | `_inti/keamanan.js` (`antilinkGuard`, `hasLink`); dipanggil di `handle()` langkah 4; bot harus admin grup. Deteksi ketat: semua domain ber-TLD (mis. `j.co`, `teio.my.id`, `bit.ly/abc`), skema apa pun, `www.`, serta penyamaran `[dot]`/`(.)`; nama file umum (`data.json`, `sticker.webp`) dikecualikan |
| `.antitlp` tidak menolak telepon | `_inti/keamanan.js` (`antiTeleponOnCall`); event `call` di `start()`; `config.json: antiTelepon` |
| Blacklist / mode privat | `isBlacklisted` (keamanan.js, dicek di `start()`); `privateBot` dicek di awal `handle()` |
| Bot membalas lambat / "antrean ke-N" / "penyimpanan penuh" | `submit` di `handle()`; `_inti/infra.js` (`queue`, `runQueue`, `ensureDiskRoom`); `MAX_QUEUE`, `MAX_PARALLEL`, `BOT_DISK_LIMIT_GB` |
| `.slot`, `.tobat`, bansos | `judi/index.js` + `_inti/slot.js`, `taruhan.js`, `balasan.js` |
| `.settingslot` tidak dibalas / mode tidak berubah | harus owner (non-owner sengaja diabaikan); cek `slotMode`/`slotRtp` di `config.json` dan `cmdSettingSlot` di `judi/index.js` |
| `.slot` tidak membalas saat dikirim beruntun | normal: `slotBusy` mengabaikan `.slot` kedua selama animasi pemain yang sama, ditambah cooldown `SLOT_COOLDOWN_MS` |
| Animasi `.slot` tidak jalan / hasil langsung muncul | normal bila animasi serentak sudah 4 atau bot sedang shutdown; jika edit gagal cek log `⚠️ .slot gagal edit` (`slotPlay` di `judi/index.js`) |
| `.daftar`, profil, `.setbio`, `.deluser` | `akun/index.js` + `_inti/pemain.js`, `takdir.js` (`registerPlayer`), `balasan.js` |
| `.wallet .daily .transferwallet .redeem .top*` | `wallet/index.js` + `_inti/pemain.js` |
| `.pinjol`, `.bayarpinjol` | `pinjol/index.js` + `_inti/pinjol.js` |
| `.vasektomi .jualorgan .revive` | `takdir/index.js` + `_inti/takdir.js` |
| Taruhan hilang/ganda setelah bot mati | `_inti/taruhan.js` (`wager.recover()` jalan saat dimuat) + `taruhan.json` |
| `.balap` tidak membuka/menolak taruhan | `balap/index.js` (`run`, `placeBet`); hanya grup; pemain harus `.daftar`, tidak mati, tidak sedang taruhan game lain (`wager.enter`); jendela hanya 60 dtk |
| Hasil `.balap` langsung muncul tanpa animasi / taruhan balap tidak cair | `playAnimation` (cek log `⚠️ balap gagal edit …`); pembayaran terjadi di `closeRace` sebelum animasi, log `🏇 balap … menang …` |
| `.gacha` tidak mengurangi saldo / koleksi hilang | `gacha/index.js` (`cmdGacha`) + `fumo.json` (rusak = dibuat ulang, file lama jadi `fumo.json.rusak-…`) |
| Baris `🧸 Plushie` tidak muncul di `.profile` | belum ada yang dipajang (`.pajang`), atau modul `gacha` gagal dimuat; sambungannya `api.gacha.profileLine` di `akun/index.js` |
| `.suit`, `.ttt`, `.bj`, `.tebak*`, `.math`, `.family100` | `<nama>/index.js` (`suit/`, `tictactoe/`, `blackjack/`, `tebakangka/`, `tebakkata/`, `math/`, `family100/`); taruhan lewat `api.wager`; hadiah kuis lewat `api.quiz` |
| `.level`, XP | `level/index.js` (`onAny`) + `user.json` |
| `.inves`, `.cekkoin`, `.fx` | `inves/index.js`, `fx/index.js` + `inves.json`, `fx.json` |
| Harga inves aneh / koin hilang / nilai posisi berubah mendadak | `inves/index.js`: `stepFactor`, `migrate` (jalan sekali saat dimuat, log `koin dimigrasi ke model v2`), `inves.json` (field `v: 2`) |
| Notifikasi SL/TP/likuidasi fx tidak terkirim | `fx/index.js` `tick()` (butuh `api.getSock()`, `NOTIFY=true`); posisi sudah `notified` tidak dikirim ulang |
| `.fx`/`.forex` bilang pasar tutup | normal: Sabtu–Minggu WIB (`isWeekend` di `fx/index.js`) |
| `.tebakangka` tidak merespons angka | `tebakangka/index.js` `onText` (hanya grup, jeda per pemain mengabaikan tebakan, game hilang saat bot restart) |
| Menu salah/kosong/urutan | `menus`/`menuOrder` di modul terkait; builder `buildMenu*` + `MENU_ALIASES` di `virgobot.js` |
| `.ping`, `.info` | `sistem/index.js` + `_inti/sistem.js` |
| Login/koneksi/QR/pairing/backup auth | `virgobot.js` bagian "Auth" dan "Koneksi" (`start`, `reconnectLoop`, `backupAuth`, `restoreAuthFromBackup`) |

### Galat umum → artinya

| Pesan | Penyebab biasa |
|---|---|
| `ReferenceError: X is not defined` di file `_inti` | `X` milik file lain: pakai `core.X` dan pastikan getter ada di `intiCore` |
| `TypeError: core.X is not a function` / `undefined` | getter `X` belum ada di `intiCore`, atau `X` memang tidak diekspor oleh file asalnya (cek `return {...}` di akhir file) |
| `Cannot access 'X' before initialization` | kode saat-muat memakai nama dari file yang di-require lebih akhir (lihat §4.1) |
| Nilai variabel tidak pernah berubah | `let` di-destructure (salinan basi): akses lewat getter (§4.2 butir 3) |
| `❌ Modul X gagal dimuat, dilewati` | galat di modul itu; baca pesan setelahnya; perintahnya hilang dari menu |
| `⚠️ Modul X: perintah .y bentrok` | dua modul mendaftarkan perintah yang sama (mis. sisa file lama di `modul/`) |
| `Bot sudah berjalan (PID …)` | hapus `bot.lock` bila yakin tidak ada instance lain |

### Pola log

`🧩 Modul dimuat` (harus 34 baris) · `📩 .cmd dari …` perintah masuk · `🔒 Mode privat` · `🚫 …blacklist` · `📋 Antrean ke-N` · `💾 … penyimpanan penuh` · `💤 Balasan AFK` · `🔗 .antilink` · `📵 … ditolak` · `✂️ Video … dipotong` · `♻️ Taruhan crash dipulihkan` · `⚠️ Modul X (onText/onAny/flush)` galat hook · `❌ … gagal` galat perintah.

---

## 6. Konfigurasi

**Env (diisi `start.bat`):** `BOT_NUMBER` dan `OWNER` wajib (bot langsung keluar bila kosong). Opsional: `OWNER_LID`, `LOGIN_MODE` (`qr`/`kode`; tanpa ini bot menanyakan pilihan saat login), `DEBUG=1`, `RESET_AUTH=1`, `SIGNAL_REFRESH=0`, `BOT_DISK_LIMIT_GB` (default 2), `BOT_CPU_LIMIT_PERCENT`, `BOT_RAM_LIMIT_GB`, `PIXIV_COOKIE`, `SAUCENAO_API_KEY`, `GDL_COOKIES` (jalur `cookies.txt`; **tanpa ini bot mengabaikan cookies.txt**), `SA_KEEP`, `SA_SIDECAR`.

**`config.json`** (default di `loadConf()`): `groups` (grup aktif), `blacklist`, `privateBot`, `pack`/`author`, `nsfwPixiv`, `limitSa`, `fps`, `slotMode` (`off` = adaptif, `on`, `gacor`, `rtp`; dibaca `slotModeOf`), `slotRtp` (0-321, dipakai saat mode `rtp`, default 95; >= 320,6 = semua spin menang), `slotNormal` (turunan: `true` untuk semua mode selain `off`, disinkronkan otomatis). Diatur lewat `.settingslot`. Ditambah oleh perintah keamanan: `antiLink` (daftar grup) dan `antiTelepon` (true/false). Dibaca lewat `loadConf()`, ditulis lewat `saveConf()`.

---

## 7. Aturan yang tidak boleh diubah

- `.menu`, `.aktif`/`.nonaktif` (dieksekusi **sebelum** cek grup aktif), dan manajemen koneksi tetap di `virgobot.js`.
- `.ragnamok` (balasan troll, bukan spam) dan menunya dibiarkan.
- Folder `_inti/`: jaga urutan `require` dan pola `core.*`; folder ini sengaja berawalan `_` supaya tidak dimuat sebagai modul perintah, tapi **tidak boleh dihapus**.
- Setiap perubahan harus lolos `node --check` (semua file di `virgobot.js` dan `modul/**`).

## 8. Menambah / memindah fitur

- **Perintah baru:** salin `modul/_contoh/index.js` ke `modul/<nama>/index.js`, isi `cmds`, `run`, `menus`. Tidak perlu menyentuh `virgobot.js`.
- **Mesin yang dipakai dua modul atau lebih:** taruh di `_inti/` (pola §4.2), tambah getter di `intiCore` dan `modApi.core`.
- **Setelah mengubah apa pun, cek:** (1) `node --check` semua file; (2) tidak ada identifier tak terdefinisi (khususnya `X` yang seharusnya `core.X`); (3) jalankan bot dan pastikan log menunjukkan 34 modul dimuat tanpa `❌`; (4) coba perintah yang disentuh di WhatsApp.
