'use strict';
const REPO = 'yulian-a11y/Zaviera-Informesyen-';
const $ = (id) => document.getElementById(id);
const say = (t) => { $('pesan').textContent = t; };
let token = '', artikel = [], sha = '', edit = null;

async function api(path, options = {}) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}`, {
    ...options, cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' }
  });
  if (!r.ok) throw new Error(`Gagal (GitHub ${r.status}) pada ${path}`);
  return r.json();
}

const keBase64 = (bytes) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

async function muat() {
  const f = await api('articles.json');
  const bytes = Uint8Array.from(atob(f.content.replace(/\n/g, '')), (c) => c.charCodeAt(0));
  artikel = JSON.parse(new TextDecoder().decode(bytes));
  sha = f.sha;
  tampil();
}

async function simpan(pesanCommit) {
  const isi = new TextEncoder().encode(JSON.stringify(artikel, null, 2));
  const r = await api('articles.json', { method: 'PUT',
    body: JSON.stringify({ message: pesanCommit, content: keBase64(isi), sha }) });
  sha = r.content.sha;
}

function tombol(teks, kelas, aksi) {
  const b = document.createElement('button');
  b.textContent = teks;
  b.className = kelas;
  b.onclick = aksi;
  return b;
}

function tampil() {
  $('daftar').replaceChildren(...artikel.map((a) => {
    const box = document.createElement('div');
    box.className = 'item';
    const j = document.createElement('p');
    j.textContent = `${a.judul} (${a.kanal})`;
    box.append(j, tombol('Ubah', '', () => ubah(a)), ' ',
      tombol('Hapus', 'merah', jalankan(() => hapus(a.id))));
    return box;
  }));
  if (!artikel.length) $('daftar').textContent = 'Belum ada artikel.';
}

function bersih() {
  edit = null;
  for (const id of ['judul', 'ringkasan', 'isi', 'foto', 'alt', 'sumber']) $(id).value = '';
  $('mode').textContent = 'Tulis artikel';
  $('terbit').textContent = 'Terbitkan';
}

function ubah(a) {
  bersih();
  edit = a.id;
  $('judul').value = a.judul;
  $('kanal').value = a.kanal;
  $('ringkasan').value = a.ringkasan;
  $('isi').value = a.isi.join('\n\n');
  $('alt').value = a.alt || '';
  $('sumber').value = (a.sumber || []).map((s) => `${s.nama} | ${s.url || ''}`).join('\n');
  $('mode').textContent = 'Ubah artikel';
  $('terbit').textContent = 'Simpan perubahan';
  window.scrollTo(0, 0);
}

async function unggahFoto(file) {
  const jenis = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
  if (!jenis || file.size > 3 * 1024 * 1024) throw new Error('Foto harus JPG, PNG, atau WebP, maksimal 3 MB.');
  const path = `assets/img/foto-${Date.now()}.${jenis}`;
  const content = keBase64(new Uint8Array(await file.arrayBuffer()));
  await api(path, { method: 'PUT', body: JSON.stringify({ message: 'Unggah foto', content }) });
  return path;
}

async function buangFoto(path) {
  if (!/^assets\/img\/[\w-]+\.(jpg|png|webp)$/.test(path || '')) return;
  if (artikel.some((a) => a.gambar === path)) return;
  try {
    const f = await api(path);
    await api(path, { method: 'DELETE', body: JSON.stringify({ message: 'Hapus foto', sha: f.sha }) });
  } catch { /* foto sudah tidak ada */ }
}

async function terbitkan() {
  const judul = $('judul').value.trim();
  const isi = $('isi').value.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (!judul || !isi.length) return say('Judul dan isi wajib diisi.');
  const idEdit = edit;
  say('Menyimpan…');
  await muat();
  const lama = artikel.find((a) => a.id === idEdit);
  if (idEdit && !lama) return say('Artikel ini sudah tidak ada.');
  const file = $('foto').files[0];
  const slug = judul.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const baru = {
    ...lama,
    id: lama ? lama.id : `${slug}-${Date.now()}`,
    judul, isi,
    kanal: $('kanal').value,
    ringkasan: $('ringkasan').value.trim(),
    terbit: lama ? lama.terbit : new Date().toISOString(),
    gambar: file ? await unggahFoto(file) : (lama?.gambar || ''),
    alt: $('alt').value.trim(),
    sumber: $('sumber').value.split('\n').filter((b) => b.trim()).map((b) => {
      const [nama, ...url] = b.split('|');
      return { nama: nama.trim(), url: url.join('|').trim() };
    })
  };
  artikel = lama ? artikel.map((a) => (a.id === idEdit ? baru : a)) : [baru, ...artikel];
  await simpan(`Terbitkan: ${judul}`);
  if (file && lama) await buangFoto(lama.gambar);
  bersih();
  tampil();
  say('Tersimpan. Tunggu 1–5 menit sampai portal diperbarui.');
}

async function hapus(id) {
  await muat();
  const a = artikel.find((x) => x.id === id);
  if (!a || !confirm(`Hapus artikel "${a.judul}"?`)) return;
  artikel = artikel.filter((x) => x.id !== id);
  await simpan(`Hapus: ${a.judul}`);
  await buangFoto(a.gambar);
  if (edit === id) bersih();
  tampil();
  say('Terhapus. Tunggu 1–5 menit sampai portal diperbarui.');
}

function jalankan(fn) {
  return async () => {
    const semua = () => document.querySelectorAll('button');
    semua().forEach((b) => { b.disabled = true; });
    try { await fn(); } catch (e) { say(e.message); }
    semua().forEach((b) => { b.disabled = false; });
  };
}

$('buka').onclick = jalankan(async () => {
  token = $('token').value.trim();
  say('Memuat…');
  await muat();
  $('token').value = '';
  $('masuk').hidden = true;
  $('ruang').hidden = false;
  say('');
});
$('terbit').onclick = jalankan(terbitkan);
$('batal').onclick = bersih;
