# Pemberitahuan Pihak Ketiga

VirgoBot memuat bagian yang diadaptasi dari, atau mengacu ke, proyek open source berikut. Notice hak cipta dan lisensinya dicantumkan di sini sesuai ketentuan lisensi MIT.

## 1. WAudioSticker

- Sumber: https://github.com/t6mas/WAudioSticker (`node_engine/main.js`)
- Lisensi: MIT, Copyright (c) 2026 t6mas
- Bagian VirgoBot yang diadaptasi:
  - `computeAudioStreamingSidecar` di `modul/_inti/stiker.js`: urutan langkah, nama variabel, dan loop chunk 64 KiB.
  - `refreshSessions` di `modul/_inti/infra.js`: logika cache per-JID, batas waktu, batas 32 peserta, dan jeda ulang.
- Perbedaan di VirgoBot: HKDF bawaan Node, validasi `fileEncSha256`, `assertSessions(jids, false)`, dan TTL 5 menit.

```
MIT License

Copyright (c) 2026 t6mas

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 2. whatsapp-figurinhas-com-som

- Sumber: https://github.com/coelhobugado/whatsapp-figurinhas-com-som (`src/sound-sticker.ts`)
- Lisensi: MIT, Copyright (c) 2026 Gabriel Fonseca Silva
- Dipakai sebagai referensi untuk:
  - Struktur protokol stiker bersuara (Message → 134 → 1 → 26 → 26), yang di repo sumbernya didokumentasikan sebagai hasil rekayasa balik aplikasi WhatsApp.
  - Pendekatan menimpa `proto.Message.encode` dan `proto.Message.decode` Baileys untuk mengirim dan membaca envelope field 134, termasuk nama helper `fieldBytes` (di `modul/_inti/stiker.js`).
  - Ide memvalidasi hash file terenkripsi (`fileEncSha256`) sebelum memakai `streamingSidecar`.
- Kode VirgoBot ditulis sendiri (memakai `Reader`/`Writer` Baileys, bukan salinan kode sumber). Dicantumkan karena pendekatannya mengikuti repo ini.

```
MIT License

Copyright (c) 2026 Gabriel Fonseca Silva

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Catatan

Pihak ketiga lain (Baileys, FFmpeg, yt-dlp, dan seterusnya) dipakai sebagai dependensi, bukan disalin ke repo ini. Kreditnya ada di bagian "Terima kasih" pada `README.md`.

Bagian VirgoBot sendiri dilisensikan [PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0) (lihat `LICENSE`), **bukan MIT**. Notice MIT di atas hanya berlaku untuk bagian yang memang diadaptasi dari kedua proyek itu, dan tidak membuat seluruh repo menjadi MIT atau open source.
