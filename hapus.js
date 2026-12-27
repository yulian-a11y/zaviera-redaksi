const $=id=>document.getElementById(id), say=t=>$('msg').textContent=t;
const PROTECTED=/(^|\/)(index\.html|404\.html|[^\/]+\.(css|js)|CNAME|_headers|README\.md)$/i;
let found=[], ctx=null;

async function api(path, options={}){
  const url=`https://api.github.com/repos/${ctx.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  const r=await fetch(url,{...options,cache:'no-store',headers:{Authorization:`Bearer ${ctx.token}`,Accept:'application/vnd.github+json'}});
  if(!r.ok) throw new Error(`GitHub menjawab ${r.status} untuk ${path}`);
  return r.json();
}
async function walk(path){
  let out=[];
  for(const item of await api(path)){
    if(item.type==='dir') out=out.concat(await walk(item.path));
    else out.push(item);
  }
  return out;
}
async function load(){
  const dir=$('dir').value.trim().replace(/^\/+|\/+$/g,'');
  $('list').replaceChildren(); $('all').checked=false; found=[];
  if(!dir) return say('Isi nama folder artikel. Folder utama sengaja tidak boleh dipilih.');
  ctx={repo:`${encodeURIComponent($('owner').value.trim())}/${encodeURIComponent($('repo').value.trim())}`,token:$('token').value.trim()};
  say('Memuat…');
  const all=await walk(dir);
  // berkas artikel, termasuk halaman subfolder/index.html
  found=all.filter(f=>!PROTECTED.test(f.path) || (f.path.endsWith('/index.html') && f.path!==`${dir}/index.html`));
  found.forEach((f,i)=>{
    const label=document.createElement('label'), box=document.createElement('input');
    label.className='f'; box.type='checkbox'; box.value=i;
    label.append(box,' '+f.path); $('list').append(label);
  });
  say(`${found.length} berkas ditemukan.`);
}
async function remove(){
  const chosen=[...document.querySelectorAll('#list input:checked')].map(b=>found[b.value]);
  if(!chosen.length) return say('Centang berkas yang akan dihapus.');
  if(prompt(`${chosen.length} berkas akan dihapus. Ketik HAPUS untuk melanjutkan.`)!=='HAPUS') return say('Dibatalkan.');
  let n=0;
  for(const f of chosen){
    say(`Menghapus ${++n}/${chosen.length}: ${f.path}`);
    await api(f.path,{method:'DELETE',body:JSON.stringify({message:`Tarik artikel: ${f.path}`,sha:f.sha})});
  }
  await load(); say(`${n} berkas dihapus. Tunggu beberapa menit sampai situs diperbarui.`);
}
const run=fn=>async()=>{ $('load').disabled=$('del').disabled=true;
  try{await fn()}catch(e){say(e.message)} finally{$('load').disabled=$('del').disabled=false} };
$('load').onclick=run(load); $('del').onclick=run(remove);
$('all').onchange=e=>document.querySelectorAll('#list input').forEach(b=>b.checked=e.target.checked);
