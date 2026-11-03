const titles={dashboard:'Dashboard',aplikasi:'Aplikasi Satker',monitoring:'Monitoring Website',form:'Formulir Aplikasi Satker'};
const sidebarRoot=document.getElementById('sidebar-root');
const sidebarFallback=`<aside class="side">
  <div class="brand"><div class="logo" aria-hidden="true">🛡️</div><div><b>MONSTER</b><small>Monitoring Sistem Elektronik</small></div></div>
  <nav class="nav" aria-label="Menu utama">
    <h6>Menu utama</h6>
    <a href="#dashboard" data-v="dashboard">▦ Dashboard</a>
    <a href="#aplikasi" data-v="aplikasi">▤ Aplikasi Satker</a>
    <a href="#monitoring" data-v="monitoring">∿ Monitoring Website</a>
  </nav>
  <div class="who"><i>BT</i><div><b>BID TIK POLDA DIY</b><small>SATKER</small></div></div>
</aside>`;

async function loadSidebar(){
  sidebarRoot.innerHTML=sidebarFallback;
  try{
    const response=await fetch('./components/sidebar.html');
    if(!response.ok)throw new Error(`Sidebar gagal dimuat (${response.status})`);
    sidebarRoot.innerHTML=await response.text();
  }catch(error){
    console.error(error);
  }
}

function show(v){
  if(!titles[v])v='dashboard';
  document.querySelectorAll('.view').forEach(e=>e.classList.toggle('on',e.id===v));
  document.querySelectorAll('.nav a').forEach(a=>a.classList.toggle('on',a.dataset.v===(v==='form'?'aplikasi':v)));
  document.getElementById('pgtitle').textContent=titles[v];
}

async function init(){
  addEventListener('hashchange',()=>show(location.hash.slice(1)));
  document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>location.hash=b.dataset.go);
  show(location.hash.slice(1));
  await loadSidebar();
  show(location.hash.slice(1));
}

init();

const data=[
 ['Tribratanews DIY','POLDA DIY - BIDHUMAS','tribratanews.jogja.polri.go.id','Sampah','n'],
 ['website','POLDA DIY','tribratanewsbantul.id','Aktif','g'],
 ['Website Ditreskrimsus Jogja','POLDA DIY - DITRESKRIMSUS','ditreskrimsusjogja.id','Non Aktif','n'],
 ['LPSE JOGJA','POLDA DIY - ROLOG','lpse.jogja.polri.go.id','Sampah','n'],
 ['SKCK JOGJA','POLDA DIY - DITINTELKAM','skck.jogja.polri.go.id','Sampah','n'],
 ['PJR JOGA','POLDA DIY - DITLANTAS','pjr.jogja.polri.go.id','Sampah','n']];
const rows=document.getElementById('rows');
function render(){
  const f=document.getElementById('st').value,q=document.getElementById('q').value.toLowerCase();
  rows.innerHTML=data.map((d,i)=>({d,i})).filter(({d})=>(f==='all'||d[3]===f)&&d[0].toLowerCase().includes(q)).map(({d,i})=>`
  <tr><td>${i+1}</td><td><span class="app-n">${d[0]}</span><span class="sub">▣ ${d[1]}</span><span class="mono">🌐 ${d[2]}</span></td>
  <td><span class="tag n">◉ WEB</span></td>
  <td><div class="pic"><span><span class="tag b">Internal</span> –</span><span class="tag n" style="width:fit-content">Eksternal</span></div></td>
  <td><span class="tag ${d[4]}">${d[3]}</span></td>
  <td style="text-align:right"><div class="menu"><button class="btn sm" aria-haspopup="true">⋮ Aksi ▾</button>
  <ul><li><button>👁 Lihat Detail</button></li><li><button>✎ Edit Formulir</button></li><li><button>⭳ Export PDF</button></li><hr><li class="danger"><button>🗑 Hapus Permanen</button></li></ul></div></td></tr>`).join('')||'<tr><td colspan="6" style="text-align:center;color:var(--muted)">Tidak ada aplikasi dengan filter ini. Ubah status atau kata kunci.</td></tr>';
}
render();
document.getElementById('st').onchange=render;document.getElementById('q').oninput=render;
document.getElementById('kpis').onclick=e=>{const b=e.target.closest('.kpi');if(!b)return;
  document.querySelectorAll('#kpis .kpi').forEach(k=>k.classList.toggle('on',k===b));
  const s=document.getElementById('st');s.value=b.dataset.f;render();};
document.addEventListener('click',e=>{
  const m=e.target.closest('.menu');
  document.querySelectorAll('.menu.open').forEach(x=>{if(x!==m)x.classList.remove('open')});
  if(m&&e.target.closest('.btn'))m.classList.toggle('open');
});
document.getElementById('seg').onclick=e=>{const b=e.target.closest('button');if(!b)return;
  document.querySelectorAll('#seg button').forEach(x=>x.classList.toggle('on',x===b));
  const k=b.dataset.m==='k';document.getElementById('tbl').style.display=k?'none':'';document.getElementById('cards').classList.toggle('on',k);};
document.querySelectorAll('.pills button').forEach(b=>b.onclick=()=>{
  const p=b.parentElement;if(p.children.length===2)[...p.children].forEach(x=>x.classList.remove('on'));
  b.classList.toggle('on');});
function prog(){const f=[...document.querySelectorAll('[data-p]')];const n=f.filter(x=>x.value.trim()).length;
  document.getElementById('pbar').style.width=Math.max(4,n/22*100*3)+'%';document.getElementById('ptxt').textContent=n+' dari 22 kolom terisi';}
document.querySelectorAll('[data-p]').forEach(i=>i.addEventListener('input',prog));prog();
