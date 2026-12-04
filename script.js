/*
 * UI MONSTER – semua data dinamis dari Supabase.
 * Urutan muat: supabase-js (CDN) → supabase-config.js → auth.js → api.js → script.js
 */
'use strict';

const titles = { dashboard: 'Dashboard', aplikasi: 'Aplikasi Satker', monitoring: 'Monitoring Website', form: 'Formulir Aplikasi Satker' };
const state = { apps: [], satker: [], mon: new Map(), profile: null, user: null, loaded: false, editingId: null, saving: false };

/* ===================== Helper umum ===================== */
const $ = (id) => document.getElementById(id);
const setText = (id, v) => { const el = $(id); if (el) el.textContent = v; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dash = (v) => (v === null || v === undefined || v === '' ? '–' : esc(v));
const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
const is2xx = (s) => s >= 200 && s < 300;
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

function ago(iso) {
  if (!iso) return '–';
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return s + ' detik yang lalu';
  const m = Math.floor(s / 60);
  if (m < 60) return m + ' menit yang lalu';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' jam yang lalu';
  return Math.floor(h / 24) + ' hari yang lalu';
}
function fmtDateTime(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' +
    d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', ':');
}
function fmtDate(ymd) {
  if (!ymd) return '–';
  const [y, m, d] = String(ymd).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
}
function safeUrl(u) {
  return /^https:\/\//i.test(u || '') ? esc(encodeURI(u).replace(/'/g, '%27')) : '';
}

let toastTimer;
function toast(msg, type) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast show ' + (type || '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 4500);
}
function showError(msg) { setText('loadErrMsg', 'Gagal memuat data: ' + msg); $('loadErr').hidden = false; }
function hideError() { $('loadErr').hidden = true; }

/* ===================== Sidebar & profil user ===================== */
const sidebarRoot = $('sidebar-root');
const sidebarFallback = `<aside class="side">
  <div class="brand"><div class="logo" aria-hidden="true">🛡️</div><div><b>MONSTER</b><small>Monitoring Sistem Elektronik</small></div></div>
  <nav class="nav" aria-label="Menu utama">
    <h6>Menu utama</h6>
    <a href="#dashboard" data-v="dashboard">▦ Dashboard</a>
    <a href="#aplikasi" data-v="aplikasi">▤ Aplikasi Satker</a>
    <a href="#monitoring" data-v="monitoring">∿ Monitoring Website</a>
  </nav>
  <div class="who"><i id="whoAvatar">–</i><div><b id="whoName">Memuat…</b><small id="whoRole">SATKER</small></div></div>
  <button type="button" class="logout" data-logout>⎋ Keluar</button>
</aside>`;

async function loadSidebar() {
  sidebarRoot.innerHTML = sidebarFallback;
  try {
    const response = await fetch('./components/sidebar.html');
    if (!response.ok) throw new Error(`Sidebar gagal dimuat (${response.status})`);
    sidebarRoot.innerHTML = await response.text();
  } catch (error) {
    console.error(error);
  }
}

function userLabel() {
  const p = state.profile, u = state.user;
  return (p && (p.satker || p.nama)) || (u && u.email) || 'Pengguna';
}
function renderUser() {
  const name = userLabel();
  const initials = name.split(/[\s@.\-_]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'U';
  setText('whoAvatar', initials);
  setText('whoName', name);
  setText('whoRole', state.profile && state.profile.role === 'admin' ? 'ADMIN' : 'SATKER');
  const chip = $('userChip');
  chip.textContent = '👤 ' + name;
  chip.title = (state.user && state.user.email) || '';
}

/* ===================== Pemuatan data ===================== */
async function loadProfile() {
  try { state.profile = await API.getProfile(state.user.id); }
  catch (e) { console.warn('Profil tidak dapat dimuat:', e); state.profile = null; }
  renderUser();
}

async function loadAll() {
  try {
    const [apps, satker, mon] = await Promise.all([API.listAplikasi(), API.listSatker(), API.listMonitoring()]);
    state.apps = apps;
    state.satker = satker;
    state.mon = new Map(mon.map((m) => [m.aplikasi_id, m]));
    state.loaded = true;
    hideError();
  } catch (e) {
    console.error(e);
    showError(API.errorMessage(e));
  }
  fillSatkerSelects();
  renderAll();
}

function satkerNames() {
  const set = new Set(state.satker.map((s) => s.nama));
  state.apps.forEach((a) => a.satker && set.add(a.satker));
  return [...set].sort((a, b) => a.localeCompare(b, 'id'));
}
function fillSatkerSelects() {
  const names = satkerNames();
  const fill = (sel, first) => {
    if (!sel) return;
    const cur = sel.value;
    sel.innerHTML = first + names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
  };
  fill($('fSatker'), '<option value="all">Semua Satker…</option>');
  fill($('mSatker'), '<option value="all">Semua Satker…</option>');
  fill($('f_satker'), '<option value="">Pilih satker…</option>');
}

/* ===================== Status monitoring ===================== */
function probe(m) {
  if (!m) return 'none';
  const s = m.http_public_status != null ? m.http_public_status : m.http_local_status;
  if (s == null) return 'none';
  return is2xx(s) ? 'up' : 'down';
}
function sslState(m) {
  if (!m || m.ssl_valid == null) return 'na';
  if (!m.ssl_valid) return 'invalid';
  if (m.ssl_days != null && m.ssl_days <= 14) return 'warn';
  return 'ok';
}
function localState(m) {
  if (!m || m.http_local_status == null) return 'na';
  return is2xx(m.http_local_status) ? 'ok' : 'bad';
}
function publicState(m) {
  if (!m || m.http_public_status == null) return m && m.http_local_status != null ? 'localonly' : 'na';
  return is2xx(m.http_public_status) ? 'ok' : 'bad';
}
function httpTag(s, ms) {
  if (s == null) return '<span class="tag n">N/A</span>';
  if (s === 0) return '<span class="tag r">⊗ Timeout / Down</span>';
  const t = ms != null ? ` (${esc(ms)}ms)` : '';
  if (is2xx(s)) return `<span class="tag g">✔ ${esc(s)}${s === 200 ? ' OK' : ''}${t}</span>`;
  return `<span class="tag r">⊗ ${esc(s)}${t}</span>`;
}
function sslTag(m) {
  const st = sslState(m);
  if (st === 'na') return '<span class="tag n">–</span>';
  const d = m.ssl_days != null ? ` (${esc(m.ssl_days)}h)` : '';
  if (st === 'invalid') return '<span class="tag r">Invalid / Kedaluwarsa</span>';
  if (st === 'warn') return `<span class="tag y">Perhatian${d}</span>`;
  return `<span class="tag g">Valid${d}</span>`;
}

/* ===================== Dashboard ===================== */
function renderDashboard() {
  const apps = state.apps.filter((a) => a.status !== 'Sampah');
  const total = apps.length;
  const cnt = (s) => apps.filter((a) => a.status === s).length;
  const aktif = cnt('Aktif'), susp = cnt('Suspended'), non = cnt('Non Aktif');
  const induk = state.satker.find((s) => s.jenis === 'induk');
  const jajaran = state.satker.filter((s) => s.jenis === 'jajaran');

  setText('dbTitle', (induk && induk.nama) || (state.profile && state.profile.satker) || 'MONSTER');
  setText('dbSub', `Halo, ${userLabel()}. Ringkasan sistem elektronik satker induk beserta ${jajaran.length} satker jajaran.`);

  // Lokasi server
  const polri = apps.filter((a) => a.lokasi_server === 'DC Polri').length;
  const nonPolri = apps.filter((a) => a.lokasi_server === 'DC Non Polri').length;
  setText('dbTotal', total);
  setText('dbDcPolri', polri);
  setText('dbDcNon', nonPolri);
  setText('dbDcPolriPct', `DC Polri · ${pct(polri, total)}%`);
  setText('dbDcNonPct', `DC Non Polri · ${pct(nonPolri, total)}%`);
  $('barDcPolri').style.width = pct(polri, total) + '%';
  $('barDcNon').style.width = pct(nonPolri, total) + '%';

  // Status aplikasi
  setText('stTotal', total);
  setText('stAktif', aktif);
  setText('stSusp', susp);
  setText('stNon', non);
  $('stBar').style.width = pct(aktif, total) + '%';

  // Ketersediaan website (hanya aplikasi Aktif)
  const act = apps.filter((a) => a.status === 'Aktif');
  let up = 0, down = 0, none = 0, sslOk = 0, sslBad = 0, pub = 0, intr = 0;
  act.forEach((a) => {
    const m = state.mon.get(a.id) || null;
    const p = probe(m);
    if (p === 'up') up++; else if (p === 'down') down++; else none++;
    const s = sslState(m);
    if (s === 'ok' || s === 'warn') sslOk++; else if (s === 'invalid') sslBad++;
    const ps = publicState(m);
    if (ps === 'ok' || ps === 'bad') pub++; else if (ps === 'localonly') intr++;
  });
  setText('avPct', up + down ? pct(up, up + down) : '–');
  $('avBar').style.width = (up + down ? pct(up, up + down) : 0) + '%';
  $('avText').innerHTML = `<b style="color:var(--ok)">${up} UP</b> · ${down} DOWN · ${none} belum dicek`;

  setText('sslValid', sslOk);
  const bad = $('sslBad');
  bad.textContent = `${sslBad} kedaluwarsa / tidak valid`;
  bad.className = 'tag ' + (sslBad ? 'r' : 'g');
  setText('sslScope', `${pub} publik · ${intr} intranet`);

  // Cakupan jajaran
  const covered = jajaran.filter((s) => apps.some((a) => a.satker === s.nama)).length;
  setText('cvN', covered);
  setText('cvM', jajaran.length);
  $('cvBar').style.width = pct(covered, jajaran.length) + '%';
  setText('cvSub', jajaran.length ? `${jajaran.length - covered} jajaran belum mendaftarkan aplikasi` : 'Belum ada data satker jajaran');

  // Waktu monitoring terakhir
  const last = [...state.mon.values()].map((m) => m.checked_at).filter(Boolean).sort().pop();
  $('dbUpdated').innerHTML = last
    ? `Data monitoring terakhir diperbarui <b>${esc(ago(last))}</b> (${esc(fmtDateTime(last))}).`
    : 'Belum ada data monitoring. Pengecekan otomatis belum dijalankan.';
}

/* ===================== Aplikasi ===================== */
const filt = { q: '', satker: 'all', status: 'all', layanan: 'all', dc: 'all' };
const statusClass = { Aktif: 'g', Suspended: 'r', 'Non Aktif': 'n', Sampah: 'n' };
const platLabel = { 'Web Application': 'WEB', Android: 'ANDROID', iOS: 'iOS', Desktop: 'DESKTOP' };

function filteredApps() {
  const q = filt.q.trim().toLowerCase();
  return state.apps.filter((a) =>
    (filt.status === 'all' || a.status === filt.status) &&
    (filt.satker === 'all' || a.satker === filt.satker) &&
    (filt.layanan === 'all' || a.bentuk_layanan === filt.layanan) &&
    (filt.dc === 'all' || a.lokasi_server === filt.dc) &&
    (!q || `${a.nama} ${a.domain}`.toLowerCase().includes(q)));
}

function renderApps() {
  const c = (s) => state.apps.filter((a) => a.status === s).length;
  setText('kTotal', state.apps.length);
  setText('kAktif', c('Aktif'));
  setText('kSusp', c('Suspended'));
  setText('kNon', c('Non Aktif'));
  setText('kSampah', c('Sampah'));
  $('st').options[0].textContent = `Semua Status (${state.apps.length})`;
  document.querySelectorAll('#kpis .kpi').forEach((k) => k.classList.toggle('on', k.dataset.f === filt.status));

  const tbody = $('rows');
  if (!state.loaded) { tbody.innerHTML = '<tr><td colspan="6" class="empty">Memuat data…</td></tr>'; return; }
  const list = filteredApps();
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">${state.apps.length
      ? 'Tidak ada aplikasi dengan filter ini. Ubah status atau kata kunci.'
      : 'Belum ada aplikasi terdaftar. Klik “+ Tambah Aplikasi Satker” untuk memulai.'}</td></tr>`;
    return;
  }
  tbody.innerHTML = list.map((a, i) => {
    const id = esc(a.id);
    const plats = (a.platform || []).map((p) => `<span class="tag n">◉ ${esc(platLabel[p] || p)}</span>`).join('') || '–';
    const trash = a.status === 'Sampah'
      ? `<li><button data-act="restore" data-id="${id}">↩ Pulihkan</button></li>`
      : `<li><button data-act="trash" data-id="${id}">🗑 Pindahkan ke Sampah</button></li>`;
    return `<tr>
  <td>${i + 1}</td>
  <td data-label="Aplikasi &amp; Satker"><span class="app-n">${esc(a.nama)}</span><span class="sub">▣ ${esc(a.satker)}</span><span class="mono">🌐 ${esc(a.domain)}</span></td>
  <td data-label="Platform"><div class="tags">${plats}</div></td>
  <td data-label="PIC"><div class="pic">
    <span><span class="tag b">Internal</span> ${esc(a.pic_internal)} <span class="hp">${esc(a.hp_internal)}</span></span>
    <span><span class="tag n">Eksternal</span> ${a.pic_eksternal ? esc(a.pic_eksternal) + ' <span class="hp">' + esc(a.hp_eksternal || '') + '</span>' : '–'}</span>
  </div></td>
  <td data-label="Status"><span class="tag ${statusClass[a.status] || 'n'}">${esc(a.status)}</span></td>
  <td data-label="Aksi" style="text-align:right"><div class="menu"><button class="btn sm" type="button" aria-haspopup="true">⋮ Aksi ▾</button>
    <ul><li><button data-act="detail" data-id="${id}">👁 Lihat Detail</button></li>
    <li><button data-act="edit" data-id="${id}">✎ Edit Formulir</button></li>
    <li><button data-act="pdf" data-id="${id}">⭳ Export PDF</button></li>
    ${trash}<hr>
    <li class="danger"><button data-act="delete" data-id="${id}">🗑 Hapus Permanen</button></li></ul></div></td></tr>`;
  }).join('');
}

async function rowAction(act, id) {
  const app = state.apps.find((a) => a.id === id);
  if (!app) return;
  try {
    if (act === 'detail') return openDetail(app);
    if (act === 'edit') return go('form/' + id);
    if (act === 'pdf') return printApp(app);
    if (act === 'trash') { await API.setStatus(id, 'Sampah'); toast(`“${app.nama}” dipindahkan ke Sampah.`, 'ok'); }
    if (act === 'restore') { await API.setStatus(id, 'Non Aktif'); toast(`“${app.nama}” dipulihkan (status Non Aktif).`, 'ok'); }
    if (act === 'delete') {
      if (!confirm(`Hapus permanen “${app.nama}”?\nData tidak dapat dikembalikan.`)) return;
      await API.deleteAplikasi(id);
      toast('Aplikasi dihapus permanen.', 'ok');
    }
    await loadAll();
  } catch (e) {
    console.error(e);
    toast('Aksi gagal: ' + API.errorMessage(e), 'err');
  }
}

/* ---------- Detail, cetak, export ---------- */
function detailHtml(a) {
  const row = (k, v) => `<dt>${esc(k)}</dt><dd>${v}</dd>`;
  const grp = (title, rows) => `<div class="dgrp"><h4>${esc(title)}</h4><dl>${rows.join('')}</dl></div>`;
  return [
    grp('IDENTITAS & SATUAN KERJA', [
      row('Satuan Kerja', dash(a.satker)), row('Platform', dash((a.platform || []).join(', '))),
      row('Bentuk Layanan', dash(a.bentuk_layanan)), row('Tanggal Pengajuan', esc(fmtDate(a.tanggal_pengajuan))),
      row('Sumber Anggaran', dash(a.sumber_anggaran)), row('Tahun Anggaran', dash(a.tahun_anggaran)),
      row('Status', dash(a.status)), row('Fungsi Utama', dash(a.fungsi_utama))]),
    grp('KONTAK PENANGGUNG JAWAB', [
      row('PIC Internal', dash(a.pic_internal)), row('HP Internal', dash(a.hp_internal)),
      row('PIC Eksternal', dash(a.pic_eksternal)), row('HP Eksternal', dash(a.hp_eksternal))]),
    grp('SERVER & JARINGAN', [
      row('Lokasi Server', dash(a.lokasi_server)), row('Jenis Server', dash(a.jenis_server)),
      row('Domain', dash(a.domain)), row('IP Publik', dash(a.ip_publik)), row('IP Lokal', dash(a.ip_lokal))]),
  ].join('');
}
function openDetail(a) {
  setText('detailTitle', a.nama);
  setText('detailSub', `${a.satker} · ${a.domain}`);
  $('detailBody').innerHTML = detailHtml(a);
  $('detail').dataset.id = a.id;
  $('detail').showModal();
}
function printApp(a) {
  if ($('detail').open) $('detail').close();
  $('printSheet').innerHTML = `<h1>MONSTER – Detail Aplikasi Satker</h1><h2>${esc(a.nama)}</h2>
    <p class="sub">Dicetak ${esc(fmtDateTime(new Date().toISOString()))}</p>${detailHtml(a)}`;
  document.body.classList.add('print-detail');
  window.print();
}
addEventListener('afterprint', () => document.body.classList.remove('print-detail'));

function exportCsv() {
  const cols = [['Nama', 'nama'], ['Satker', 'satker'], ['Platform', (a) => (a.platform || []).join(' | ')], ['Bentuk Layanan', 'bentuk_layanan'],
    ['Tanggal Pengajuan', 'tanggal_pengajuan'], ['Sumber Anggaran', 'sumber_anggaran'], ['Tahun Anggaran', 'tahun_anggaran'], ['Fungsi Utama', 'fungsi_utama'],
    ['PIC Internal', 'pic_internal'], ['HP Internal', 'hp_internal'], ['PIC Eksternal', 'pic_eksternal'], ['HP Eksternal', 'hp_eksternal'],
    ['Lokasi Server', 'lokasi_server'], ['Jenis Server', 'jenis_server'], ['Domain', 'domain'], ['IP Publik', 'ip_publik'], ['Status', 'status']];
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // cegah formula injection di Excel
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const list = filteredApps();
  if (!list.length) return toast('Tidak ada data untuk diexport.', 'err');
  const lines = [cols.map(([h]) => cell(h)).join(',')]
    .concat(list.map((a) => cols.map(([, k]) => cell(typeof k === 'function' ? k(a) : a[k])).join(',')));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `aplikasi-satker-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  toast(`${list.length} aplikasi diexport.`, 'ok');
}

/* ===================== Monitoring ===================== */
const mf = { q: '', satker: 'all', local: 'all', pub: 'all', ssl: 'all' };

function thumbHtml(m) {
  const u = m && safeUrl(m.screenshot_url);
  return `<div class="thumb"${u ? ` style="background-image:url('${u}')"` : ''}></div><span class="sub">📷 ${m && m.screenshot_at ? esc(ago(m.screenshot_at)) : 'belum ada'}</span>`;
}

function renderMonitoring() {
  const all = state.apps.filter((a) => a.status === 'Aktif').map((a) => ({ a, m: state.mon.get(a.id) || null }));
  const up = all.filter(({ m }) => probe(m) === 'up').length;
  const down = all.filter(({ m }) => probe(m) === 'down').length;
  const sslWarn = all.filter(({ m }) => ['warn', 'invalid'].includes(sslState(m))).length;
  const localOnly = all.filter(({ m }) => publicState(m) === 'localonly').length;
  const shots = all.filter(({ m }) => m && m.screenshot_url).length;
  setText('mTotal', all.length); setText('mUp', up); setText('mDown', down); setText('mSslWarn', sslWarn); setText('mLocalOnly', localOnly);
  setText('mTagSitus', `${all.length} situs aktif`);
  setText('mTagVisual', `Visual: ${shots} tangkapan`);

  const q = mf.q.trim().toLowerCase();
  const list = all.filter(({ a, m }) =>
    (!q || `${a.nama} ${a.domain} ${a.satker}`.toLowerCase().includes(q)) &&
    (mf.satker === 'all' || a.satker === mf.satker) &&
    (mf.local === 'all' || localState(m) === mf.local) &&
    (mf.pub === 'all' || publicState(m) === mf.pub) &&
    (mf.ssl === 'all' || sslState(m) === mf.ssl));

  const empty = state.loaded
    ? (all.length ? 'Tidak ada website dengan filter ini.' : 'Belum ada aplikasi berstatus Aktif untuk dimonitor.')
    : 'Memuat data…';
  $('mRows').innerHTML = list.length ? list.map(({ a, m }) => {
    const id = esc(a.id);
    return `<tr><td data-label="Visual">${thumbHtml(m)}</td>
  <td data-label="Aplikasi &amp; Satker"><span class="app-n">${esc(a.nama)}</span><span class="sub">${esc(a.satker)}</span><a class="mono" href="https://${esc(a.domain)}" target="_blank" rel="noopener noreferrer">${esc(a.domain)} ↗</a>${a.ip_lokal ? `<span class="tag n mono">LAN: ${esc(a.ip_lokal)}</span>` : ''}</td>
  <td data-label="HTTP Local">${httpTag(m && m.http_local_status, m && m.http_local_ms)}</td>
  <td data-label="HTTP Public">${httpTag(m && m.http_public_status, m && m.http_public_ms)}${m && m.cdn ? `<span class="sub">☁ ${esc(m.cdn)}</span>` : ''}</td>
  <td data-label="Sertifikat SSL">${sslTag(m)}${m && m.ssl_issuer ? `<span class="sub">${esc(m.ssl_issuer)}</span>` : ''}</td>
  <td data-label="Cek Status">${m && m.checked_at ? esc(ago(m.checked_at)) + '<span class="sub">HTTP &amp; SSL</span>' : '<span class="sub">Belum dicek</span>'}</td>
  <td data-label="Aksi"><button class="btn sm" type="button" data-check="${id}" title="Cek ulang">⟳</button> <button class="btn sm" type="button" data-shot="${id}" title="Ambil tangkapan layar">📷</button></td></tr>`;
  }).join('') : `<tr><td colspan="7" class="empty">${empty}</td></tr>`;

  $('cards').innerHTML = list.map(({ a, m }) => {
    const p = probe(m);
    const s = m && (m.http_public_status != null ? m.http_public_status : m.http_local_status);
    const label = p === 'none' ? 'Belum dicek' : s === 0 ? 'Timeout' : `${s}${s === 200 ? ' OK' : ''}`;
    const u = m && safeUrl(m.screenshot_url);
    const cdn = m && m.cdn ? ` <span class="tag y">${/cloudflare/i.test(m.cdn) ? 'CF' : esc(m.cdn)}</span>` : '';
    return `<div class="card vcard"><div class="thumb"${u ? ` style="background-image:url('${u}')"` : ''}><span class="tag ${p === 'up' ? '' : p === 'down' ? 'down' : 'none'}">${esc(label)}</span></div><div>
  <span class="app-n">${esc(a.nama)}</span><span class="sub">${esc(a.satker)}</span><span class="mono">${esc(a.domain)}</span>
  <dl><dt>HTTP Local</dt><dd>${httpTag(m && m.http_local_status, null)}</dd><dt>HTTP Public</dt><dd>${httpTag(m && m.http_public_status, null)}${cdn}</dd><dt>SSL</dt><dd>${sslTag(m)}</dd></dl></div></div>`;
  }).join('');
}

let checking = false;
async function runCheck(id, mode, btn) {
  if (checking) return toast('Pengecekan sedang berjalan, tunggu sebentar.', '');
  checking = true;
  const label = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '…'; }
  try {
    const res = await API.runCheck(id, mode);
    if (mode === 'screenshot') {
      toast('Tangkapan layar diperbarui.', 'ok');
    } else if (id && res && res.result) {
      const r = res.result;
      const http = r.http_public_status === 0 ? 'timeout / tidak merespons' : `HTTP ${r.http_public_status} (${r.http_public_ms}ms)`;
      const ssl = r.ssl_valid === null ? 'SSL tidak diketahui' : r.ssl_valid ? `SSL valid${r.ssl_days != null ? ` (${r.ssl_days} hari)` : ''}` : 'SSL tidak valid';
      toast(`${r.domain}: ${http}, ${ssl}.`, r.http_public_status >= 200 && r.http_public_status < 300 ? 'ok' : 'err');
    } else if (res) {
      const extra = (res.skipped ? `, ${res.skipped} dilewati (bukan host publik)` : '') + (res.remaining ? `, ${res.remaining} belum sempat dicek` : '');
      toast(`Pengecekan selesai: ${res.checked} website dicek${extra}.`, 'ok');
    }
    await loadAll();
  } catch (e) {
    console.error(e);
    toast(API.errorMessage(e), 'err');
  } finally {
    checking = false;
    if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = label; }
  }
}

/* ===================== Formulir ===================== */
const FIELDS = ['nama', 'satker', 'bentuk_layanan', 'tanggal_pengajuan', 'sumber_anggaran', 'tahun_anggaran', 'status',
  'fungsi_utama', 'pic_internal', 'pic_eksternal', 'hp_internal', 'hp_eksternal', 'jenis_server', 'domain', 'ip_publik'];
const fld = (n) => document.querySelector(`#appForm [name="${n}"]`);
const pillsEl = (n) => document.querySelector(`#appForm .pills[data-name="${n}"]`);

function setPills(name, values) {
  const group = pillsEl(name);
  group.querySelectorAll('button').forEach((b) => {
    const on = values.includes(b.dataset.value);
    b.classList.toggle('on', on);
    if (group.dataset.single) b.textContent = (on ? '◉ ' : '○ ') + b.dataset.value;
  });
}
const getPills = (name) => [...pillsEl(name).querySelectorAll('button.on')].map((b) => b.dataset.value);

function setFormMode(app) {
  const edit = !!app;
  state.editingId = edit ? app.id : null;
  setText('fCrumb', edit ? 'Edit Formulir' : 'Formulir Baru');
  setText('fHeading', edit ? 'Edit Aplikasi Satker' : 'Formulir Pendaftaran Aplikasi Satker');
  setText('fBadge', edit ? '✎ Edit' : '● Baru');
  setText('fSaveInfo', edit ? `▭ Mengedit: ${app.nama}` : '▭ Formulir baru');
  $('pgtitle').textContent = edit ? 'Edit Formulir Aplikasi' : titles.form;
}

function resetForm() {
  setFormMode(null);
  clearInvalid();
  FIELDS.forEach((n) => { const el = fld(n); if (el.tagName === 'SELECT') el.selectedIndex = 0; else el.value = ''; });
  fld('tahun_anggaran').value = String(new Date().getFullYear());
  const mine = state.profile && state.profile.satker;
  if (mine && [...fld('satker').options].some((o) => o.value === mine)) fld('satker').value = mine;
  setPills('platform', []);
  setPills('lokasi', ['DC Polri']);
  updateProgress();
}

function fillForm(a) {
  setFormMode(a);
  clearInvalid();
  const sel = fld('satker');
  if (a.satker && ![...sel.options].some((o) => o.value === a.satker)) sel.add(new Option(a.satker, a.satker));
  FIELDS.forEach((n) => { fld(n).value = a[n] ?? ''; });
  setPills('platform', a.platform || []);
  setPills('lokasi', [a.lokasi_server || 'DC Polri']);
  updateProgress();
}

async function openForm(id) {
  if (!id) return resetForm();
  let app = state.apps.find((a) => a.id === id);
  if (!app) {
    try { app = await API.getAplikasi(id); } catch (e) { console.error(e); }
  }
  if (!app) { toast('Aplikasi tidak ditemukan.', 'err'); return go('aplikasi'); }
  fillForm(app);
}

function readForm() {
  const val = (n) => { const v = fld(n).value.trim(); return v === '' ? null : v; };
  const tahun = parseInt(fld('tahun_anggaran').value, 10);
  const domain = (val('domain') || '').toLowerCase().replace(/^https?:\/\//, '').replace(/[\/?#].*$/, '');
  return {
    nama: val('nama'),
    satker: val('satker'),
    platform: getPills('platform'),
    bentuk_layanan: val('bentuk_layanan'),
    tanggal_pengajuan: val('tanggal_pengajuan'),
    sumber_anggaran: val('sumber_anggaran'),
    tahun_anggaran: Number.isFinite(tahun) ? tahun : null,
    fungsi_utama: val('fungsi_utama'),
    pic_internal: val('pic_internal'),
    hp_internal: val('hp_internal'),
    pic_eksternal: val('pic_eksternal'),
    hp_eksternal: val('hp_eksternal'),
    lokasi_server: getPills('lokasi')[0] || 'DC Polri',
    jenis_server: val('jenis_server'),
    domain: domain || null,
    ip_publik: val('ip_publik'),
    status: val('status') || 'Aktif',
  };
}

function validate(p) {
  const bad = (name, msg) => ({ el: fld(name), msg });
  if (!p.nama) return bad('nama', 'Nama aplikasi wajib diisi.');
  if (!p.satker) return bad('satker', 'Pilih satuan kerja.');
  if (!p.pic_internal) return bad('pic_internal', 'Nama PIC internal wajib diisi.');
  const hp = /^[0-9+\-\s()]{8,20}$/;
  if (!p.hp_internal) return bad('hp_internal', 'No. HP PIC internal wajib diisi.');
  if (!hp.test(p.hp_internal)) return bad('hp_internal', 'No. HP internal tidak valid.');
  if (p.hp_eksternal && !hp.test(p.hp_eksternal)) return bad('hp_eksternal', 'No. HP eksternal tidak valid.');
  if (!p.domain) return bad('domain', 'Domain utama wajib diisi.');
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(p.domain)) return bad('domain', 'Format domain tidak valid (contoh: contoh.polri.go.id).');
  if (p.ip_publik && !/^[0-9a-fA-F:.]{3,45}$/.test(p.ip_publik)) return bad('ip_publik', 'Format IP address tidak valid.');
  if (p.tahun_anggaran !== null && (p.tahun_anggaran < 2000 || p.tahun_anggaran > 2100)) return bad('tahun_anggaran', 'Tahun anggaran tidak valid.');
  return null;
}
function clearInvalid() { document.querySelectorAll('#appForm [aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid')); }

function updateProgress() {
  const els = FIELDS.map(fld);
  const filled = els.filter((e) => e.value.trim()).length + (getPills('platform').length ? 1 : 0) + (getPills('lokasi').length ? 1 : 0);
  const total = els.length + 2;
  $('pbar').style.width = Math.max(4, pct(filled, total)) + '%';
  setText('ptxt', `${filled} dari ${total} kolom terisi`);
}

async function saveForm() {
  if (state.saving) return;
  clearInvalid();
  const p = readForm();
  const err = validate(p);
  if (err) {
    toast(err.msg, 'err');
    err.el.setAttribute('aria-invalid', 'true');
    err.el.focus();
    return;
  }
  state.saving = true;
  const btn = $('btnSimpan');
  btn.disabled = true; btn.textContent = 'Menyimpan…';
  try {
    if (state.editingId) await API.updateAplikasi(state.editingId, p);
    else await API.createAplikasi(p);
    toast('Aplikasi berhasil disimpan.', 'ok');
    await loadAll();
    go('aplikasi');
  } catch (e) {
    console.error(e);
    toast('Gagal menyimpan: ' + API.errorMessage(e), 'err');
  } finally {
    state.saving = false;
    btn.disabled = false; btn.textContent = '✔ Simpan Aplikasi';
  }
}

/* ===================== Routing ===================== */
function go(h) {
  if (location.hash.slice(1) === h) route(); else location.hash = h;
}
function route() {
  const [v0, arg] = location.hash.slice(1).split('/');
  const v = Object.hasOwn(titles, v0) ? v0 : 'dashboard';
  document.querySelectorAll('.view').forEach((e) => e.classList.toggle('on', e.id === v));
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('on', a.dataset.v === (v === 'form' ? 'aplikasi' : v)));
  $('pgtitle').textContent = titles[v];
  if (v === 'form') openForm(arg || null);
  window.scrollTo(0, 0);
}

function renderAll() {
  renderDashboard();
  renderApps();
  renderMonitoring();
}

/* ===================== Event ===================== */
function closeMenus() { document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open')); }

function bindUi() {
  addEventListener('hashchange', route);

  const app = document.querySelector('.app');
  const sidebarToggle = $('sidebarToggle');
  const setSidebarOpen = (open) => {
    app.classList.toggle('sidebar-open', open);
    sidebarToggle.setAttribute('aria-expanded', String(open));
    sidebarToggle.setAttribute('aria-label', open ? 'Tutup navigasi' : 'Buka navigasi');
    document.body.classList.toggle('sidebar-locked', open);
  };
  sidebarToggle.addEventListener('click', () => setSidebarOpen(!app.classList.contains('sidebar-open')));
  document.addEventListener('click', (e) => {
    if (e.target.closest('.sidebar-backdrop') || e.target.closest('.nav a')) setSidebarOpen(false);
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && app.classList.contains('sidebar-open')) {
      setSidebarOpen(false);
      sidebarToggle.focus();
    }
  });
  addEventListener('resize', () => {
    if (innerWidth > 800) setSidebarOpen(false);
  });

  // Navigasi tombol [data-go]
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]');
    if (g) go(g.dataset.go);
  });

  // Logout (delegasi karena sidebar dimuat dinamis)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-logout]');
    if (!b) return;
    b.disabled = true;
    Auth.logout();
  });

  // Filter aplikasi
  $('q').addEventListener('input', (e) => { filt.q = e.target.value; renderApps(); });
  $('fSatker').addEventListener('change', (e) => { filt.satker = e.target.value; renderApps(); });
  $('st').addEventListener('change', (e) => { filt.status = e.target.value; renderApps(); });
  $('fLayanan').addEventListener('change', (e) => { filt.layanan = e.target.value; renderApps(); });
  $('fDc').addEventListener('change', (e) => { filt.dc = e.target.value; renderApps(); });
  $('kpis').addEventListener('click', (e) => {
    const b = e.target.closest('.kpi');
    if (!b) return;
    filt.status = b.dataset.f;
    $('st').value = b.dataset.f;
    renderApps();
  });
  $('btnExport').addEventListener('click', exportCsv);

  // Aksi baris + menu dropdown
  $('rows').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) rowAction(b.dataset.act, b.dataset.id);
  });
  document.addEventListener('click', (e) => {
    const menu = e.target.closest('.menu');
    document.querySelectorAll('.menu.open').forEach((x) => { if (x !== menu) x.classList.remove('open'); });
    const btn = e.target.closest('.menu > .btn');
    if (btn) {
      const m = btn.parentElement;
      if (m.classList.contains('open')) return m.classList.remove('open');
      m.classList.add('open');
      const ul = m.querySelector('ul'), r = m.getBoundingClientRect(), h = ul.offsetHeight;
      ul.style.position = 'fixed';
      ul.style.left = 'auto';
      ul.style.right = (innerWidth - r.right) + 'px';
      ul.style.top = Math.max(8, r.bottom + 4 + h > innerHeight ? r.top - h - 4 : r.bottom + 4) + 'px';
    } else if (menu && e.target.closest('[data-act]')) {
      menu.classList.remove('open');
    }
  });
  addEventListener('scroll', closeMenus, true);
  addEventListener('resize', closeMenus);

  // Detail
  $('detail').addEventListener('click', (e) => {
    if (e.target === $('detail') || e.target.closest('[data-close]')) $('detail').close();
  });
  $('detailPrint').addEventListener('click', () => {
    const a = state.apps.find((x) => x.id === $('detail').dataset.id);
    if (a) printApp(a);
  });

  // Monitoring
  $('mq').addEventListener('input', (e) => { mf.q = e.target.value; renderMonitoring(); });
  $('mSatker').addEventListener('change', (e) => { mf.satker = e.target.value; renderMonitoring(); });
  $('mLocal').addEventListener('change', (e) => { mf.local = e.target.value; renderMonitoring(); });
  $('mPublic').addEventListener('change', (e) => { mf.pub = e.target.value; renderMonitoring(); });
  $('mSsl').addEventListener('change', (e) => { mf.ssl = e.target.value; renderMonitoring(); });
  $('mRows').addEventListener('click', (e) => {
    const c = e.target.closest('[data-check]'), s = e.target.closest('[data-shot]');
    if (c) runCheck(c.dataset.check, 'check', c);
    if (s) runCheck(s.dataset.shot, 'screenshot', s);
  });
  $('btnCheckAll').addEventListener('click', (e) => runCheck(null, 'all', e.currentTarget));
  $('seg').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    document.querySelectorAll('#seg button').forEach((x) => x.classList.toggle('on', x === b));
    const k = b.dataset.m === 'k';
    $('tbl').style.display = k ? 'none' : '';
    $('cards').classList.toggle('on', k);
  });

  // Form
  document.querySelectorAll('#appForm .pills button').forEach((b) => b.addEventListener('click', () => {
    const group = b.parentElement;
    if (group.dataset.single) setPills(group.dataset.name, [b.dataset.value]);
    else b.classList.toggle('on');
    updateProgress();
  }));
  $('appForm').addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); updateProgress(); });
  $('appForm').addEventListener('change', updateProgress);
  $('btnSimpan').addEventListener('click', saveForm);
  document.querySelectorAll('.steps a').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); // jangan ubah hash agar tidak pindah halaman
    document.querySelectorAll('.steps a').forEach((x) => x.classList.toggle('on', x === a));
    document.querySelector(a.getAttribute('href')).scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));

  $('btnRetry').addEventListener('click', loadAll);
}

/* ===================== Mulai ===================== */
async function init(session) {
  state.user = session.user;
  bindUi();
  await loadSidebar();
  renderUser();
  route();
  await Promise.all([loadProfile(), loadAll()]);
  route(); // ulangi agar formulir ikut memakai profil dan daftar satker yang sudah dimuat
  API.subscribe(['aplikasi', 'monitoring'], debounce(loadAll, 500)); // sinkron otomatis saat data berubah
  setInterval(renderAll, 60000); // perbarui teks "x menit yang lalu"
}

/* Guard session: bila belum login, langsung ke /login */
Auth.requireSession().then((session) => {
  window.currentSession = session;
  document.documentElement.classList.remove('auth-pending');
  return init(session);
}).catch((e) => { console.error(e); showError(API.errorMessage(e)); });
