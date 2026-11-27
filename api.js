/*
 * LAPISAN DATA GLOBAL  ->  window.API
 * Semua akses ke tabel Supabase lewat file ini, jadi file lain
 * tidak perlu tahu nama tabel atau cara query-nya.
 * Bergantung pada supabase-config.js (window.db).
 *
 * Contoh:
 *   const apps = await API.listAplikasi();
 *   await API.createAplikasi({ nama: '...', ... });
 */
(function () {
  'use strict';

  function client() {
    if (!window.db) throw new Error('Supabase belum terkonfigurasi (supabase-config.js belum dimuat).');
    return window.db;
  }

  // Lempar error bila query gagal, kembalikan data bila berhasil.
  function unwrap(res) {
    if (res.error) throw res.error;
    return res.data;
  }

  /** Pesan error ramah pengguna dalam bahasa Indonesia. */
  function errorMessage(err) {
    const msg = String((err && err.message) || err || '');
    const code = err && err.code;
    if (code === '42P01' || /does not exist|schema cache/i.test(msg)) {
      return 'Tabel belum dibuat. Jalankan supabase-schema.sql di SQL Editor Supabase.';
    }
    if (code === '42501' || /row-level security|permission denied/i.test(msg)) {
      return 'Anda tidak memiliki izin untuk aksi ini (cek policy RLS).';
    }
    if (code === 'PGRST301' || /jwt/i.test(msg)) return 'Sesi berakhir. Silakan masuk kembali.';
    if (code === '23505') return 'Data dengan nilai yang sama sudah ada.';
    if (code === '23514' || code === '23502') return 'Ada kolom yang tidak valid atau belum diisi.';
    if (/failed to fetch|network/i.test(msg)) return 'Tidak dapat terhubung ke server. Periksa koneksi internet.';
    return msg || 'Terjadi kesalahan.';
  }

  /** Ubah error dari Edge Function menjadi pesan yang jelas. */
  async function functionError(error) {
    const res = error && error.context;
    if (res && typeof res.status === 'number') {
      if (res.status === 404) return new Error('Edge Function "check-website" belum di-deploy di Supabase.');
      try {
        const b = await res.json();
        if (b && b.error) return new Error(b.error);
      } catch (_) { /* body bukan JSON */ }
      return new Error('Fungsi pengecekan mengembalikan error ' + res.status + '.');
    }
    // Gagal menghubungi fungsi: biasanya belum di-deploy (browser memblokir 404 tanpa header CORS) atau jaringan putus
    return new Error('Tidak dapat menghubungi fungsi "check-website". Pastikan sudah di-deploy di Supabase dan koneksi internet normal.');
  }

  const API = {
    errorMessage,

    /* ---------- Aplikasi ---------- */
    async listAplikasi() {
      return unwrap(await client().from('aplikasi').select('*').order('created_at', { ascending: false })) || [];
    },
    async getAplikasi(id) {
      return unwrap(await client().from('aplikasi').select('*').eq('id', id).maybeSingle());
    },
    async createAplikasi(payload) {
      return unwrap(await client().from('aplikasi').insert(payload).select().single());
    },
    async updateAplikasi(id, payload) {
      return unwrap(await client().from('aplikasi').update(payload).eq('id', id).select().single());
    },
    async setStatus(id, status) {
      return unwrap(await client().from('aplikasi').update({ status }).eq('id', id).select().single());
    },
    async deleteAplikasi(id) {
      unwrap(await client().from('aplikasi').delete().eq('id', id));
    },

    /* ---------- Satker ---------- */
    async listSatker() {
      return unwrap(await client().from('satker').select('*').order('nama', { ascending: true })) || [];
    },

    /* ---------- Monitoring ---------- */
    async listMonitoring() {
      return unwrap(await client().from('monitoring').select('*')) || [];
    },
    /**
     * Minta server mengecek website (Edge Function "check-website").
     *  - runCheck(id, 'check')       cek satu aplikasi
     *  - runCheck(id, 'screenshot')  perbarui tangkapan layar
     *  - runCheck(null)              cek semua aplikasi Aktif
     */
    async runCheck(aplikasiId, mode) {
      const body = aplikasiId ? { aplikasi_id: aplikasiId, mode: mode || 'check' } : { mode: 'all' };
      const { data, error } = await client().functions.invoke('check-website', { body });
      if (error) throw await functionError(error);
      return data;
    },

    /* ---------- Profil user yang sedang login ---------- */
    async getProfile(userId) {
      return unwrap(await client().from('profiles').select('*').eq('id', userId).maybeSingle());
    },

    /* ---------- Realtime ---------- */
    /** Panggil onChange setiap kali salah satu tabel berubah. Mengembalikan fungsi untuk berhenti. */
    subscribe(tables, onChange) {
      const db = client();
      const ch = db.channel('monster-sync');
      tables.forEach((t) => ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => onChange(t)));
      ch.subscribe();
      return () => db.removeChannel(ch);
    },
  };

  window.API = Object.freeze(API);
})();
