'use strict';
if (window.top !== window.self) throw new Error('Halaman dibingkai');

const $ = (id) => document.getElementById(id);
const TEKS = ['judul', 'kanal', 'ringkasan', 'isi', 'alt', 'sumber'];
let artikel = [];
$('token').autocomplete = 'new-password';

function status(pesan) {
  $('status').textContent = pesan;
  $('status').scrollIntoView({ block: 'center' });
}

// Token hanya ada di kolom isian; tidak pernah disimpan atau ditampilkan.
async function api(path, body) {
  const owner = $('owner').value.trim();
  const repo = $('repo').value.trim();
  const token = $('token').value.replace(/[^A-Za-z0-9_]/g, '');
  if (![owner, repo].every((v) => /^[\w.-]+$/.test(v))) throw new Error('Isi pemilik dan nama repositori tanpa spasi atau alamat lengkap.');
  if (!token.startsWith('github_pat_') || token.length < 80) {
    throw new Error(`Isi kolom Token bukan token utuh (panjang ${token.length} karakter). Token diawali github_pat_.`);
  }
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${path}`, {
    method: body ? 'PUT' : 'GET',
    cache: 'no-store',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) {
    const arti = {
      401: 'Token tidak berlaku. Buat token baru dan salin dengan tombol salin.',
      403: 'Izin token kurang. Atur Contents: Read and write.',
      404: 'Repositori atau articles.json tidak ditemukan, atau token tidak diberi akses ke repositori itu.'
    }[res.status] || 'Coba sambungkan ulang.';
    throw new Error(`Galat ${res.status}. ${arti}`);
  }
  return res.json();
}

const keBase64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

async function ambil() {
  const f = await api('articles.json');
  if (!f.content) throw new Error('articles.json kosong atau lebih dari 1 MB.');
  const bytes = Uint8Array.from(atob(f.content.replace(/\n/g, '')), (c) => c.charCodeAt(0));
  return { data: JSON.parse(new TextDecoder().decode(bytes)), sha: f.sha };
}

function simpan(data, sha, message) {
  const content = keBase64(new TextEncoder().encode(JSON.stringify(data, null, 1)));
  return api('articles.json', { message, content, sha });
}

function isiDaftar(data) {
  artikel = data;
  const baru = new Option('Artikel baru', '');
  $('daftar').replaceChildren(baru, ...data.map((a) => new Option(a.judul, a.id)));
}

// Gambar digambar ulang: ukuran dikecilkan dan metadata (termasuk lokasi GPS) hilang.
async function olahFoto(file) {
  const bmp = await createImageBitmap(file);
  const skala = Math.min(1, 1600 / bmp.width);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * skala);
  c.height = Math.round(bmp.height * skala);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
}

function baca() {
  const v = Object.fromEntries(TEKS.map((k) => [k, $(k).value.trim()]));
  v.isi = v.isi.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (!v.judul || !v.ringkasan || !v.isi.length) throw new Error('Judul, ringkasan, dan isi wajib diisi.');
  v.sumber = v.sumber.split('\n').map((b) => b.trim()).filter(Boolean).map((b) => {
    const [nama, ...sisa] = b.split('|');
    let url = sisa.join('|').trim();
    let n = nama.trim();
    if (!url && /^https?:\/\//i.test(n)) { url = n; n = ''; }
    if (url && !/^https?:\/\/\S+$/i.test(url)) throw new Error('Alamat sumber harus diawali https:// atau http:// tanpa spasi.');
    return { nama: n || url, url };
  });
  return v;
}

function pratinjau() {
  const v = baca();
  const el = (tag, teks) => Object.assign(document.createElement(tag), { textContent: teks });
  const node = [el('p', 'PRATINJAU, belum terbit'), el('h2', v.judul), el('strong', v.kanal), el('p', v.ringkasan)];
  const file = $('foto').files[0];
  if (file) node.push(Object.assign(document.createElement('img'), { src: URL.createObjectURL(file), alt: v.alt }));
  $('pratinjau').replaceChildren(...node, ...v.isi.map((p) => el('p', p)),
    ...(v.sumber.length ? [el('h3', 'Sumber'), ...v.sumber.map((s) => el('p', s.url ? `${s.nama}: ${s.url}` : s.nama))] : []));
}

async function terbitkan() {
  const v = baca();
  const lama = $('daftar').value;
  const file = $('foto').files[0];
  if (!confirm('Terbitkan ke portal publik?')) return;
  status('Mengirim…');
  const { data, sha } = await ambil();
  const i = data.findIndex((a) => a.id === lama);
  if (lama && i < 0) throw new Error('Artikel itu sudah tidak ada. Sambungkan ulang.');
  const slug = v.judul.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const item = { terbit: new Date().toISOString(), ...data[i], ...v, id: lama || `${slug || 'artikel'}-${Date.now().toString(36)}` };
  if (file) {
    const bytes = new Uint8Array(await (await olahFoto(file)).arrayBuffer());
    item.gambar = `assets/img/${item.id}-${Date.now().toString(36)}.jpg`;
    await api(item.gambar, { message: `Foto: ${v.judul} [skip netlify]`, content: keBase64(bytes) });
  }
  if (i < 0) data.unshift(item); else data[i] = item;
  await simpan(data, sha, 'Terbit: ' + v.judul);
  isiDaftar(data);
  $('daftar').value = item.id;
  $('foto').value = '';
  status('Terkirim. Portal diperbarui setelah hosting selesai membangun, biasanya beberapa menit.');
}

async function hapus() {
  const id = $('daftar').value;
  if (!id) throw new Error('Pilih artikel yang akan dihapus.');
  if (!confirm('Hapus artikel ini dari portal?')) return;
  const { data, sha } = await ambil();
  const sisa = data.filter((a) => a.id !== id);
  await simpan(sisa, sha, 'Hapus: ' + id);
  isiDaftar(sisa);
  status('Artikel dihapus.');
}

function aksi(id, fn) {
  $(id).addEventListener('click', async () => {
    const tombol = document.querySelectorAll('button');
    tombol.forEach((b) => { b.disabled = true; });
    try { await fn(); } catch (e) { status(e.message); }
    tombol.forEach((b) => { b.disabled = false; });
  });
}

aksi('muat', async () => { status('Menyambungkan…'); isiDaftar((await ambil()).data); status('Tersambung.'); });
aksi('lihat', pratinjau);
aksi('terbit', terbitkan);
aksi('hapus', hapus);

$('daftar').addEventListener('change', () => {
  const a = artikel.find((x) => x.id === $('daftar').value) || {};
  for (const k of TEKS) $(k).value = k === 'isi' ? (a.isi || []).join('\n\n') : k === 'sumber' ? (a.sumber || []).map((s) => s.url ? `${s.nama} | ${s.url}` : s.nama).join('\n') : a[k] || (k === 'kanal' ? 'AI Indonesia' : '');
  $('foto').value = '';
  $('pratinjau').replaceChildren();
});

// Draf teks disimpan di peramban ini saja.
document.addEventListener('input', () => {
  try { localStorage.setItem('draf', JSON.stringify(Object.fromEntries(['daftar', ...TEKS].map((k) => [k, $(k).value])))); } catch {}
});
try {
  const d = JSON.parse(localStorage.getItem('draf'));
  if (d && !d.daftar) for (const k of TEKS) $(k).value = d[k] || $(k).value;
} catch {}
