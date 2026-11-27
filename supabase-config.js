/*
 * KONFIGURASI SUPABASE GLOBAL
 * ---------------------------------------------------------------
 * File ini dimuat di SEMUA halaman (index.html, login.html, dst.)
 * setelah library supabase-js dari CDN. Hasilnya adalah satu client
 * bersama: window.db
 *
 * Urutan script di setiap halaman:
 *   1. https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2
 *   2. supabase-config.js   (file ini)
 *   3. auth.js
 *   4. script khusus halaman
 *
 * Ganti dua nilai di bawah dengan milik project Anda:
 * Supabase Dashboard -> Project Settings -> API
 *
 * PENTING: hanya pakai "anon public" key. JANGAN pernah menaruh
 * "service_role" key di file frontend.
 */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://oaeuxnreawcqvujizuor.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_SmhHSP1TZVCTvgRlBk0KtQ_pZS4frYE';

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    console.error('[supabase-config] Library supabase-js belum dimuat. Pastikan script CDN dipasang sebelum file ini.');
    return;
  }

  // Satu client untuk seluruh aplikasi.
  // persistSession   : session disimpan di localStorage, tetap login setelah refresh/tutup tab.
  // autoRefreshToken : token diperbarui otomatis sebelum kedaluwarsa.
  window.db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'monster-auth',
    },
  });

  // Nilai konfigurasi aplikasi yang boleh dipakai semua file.
  window.APP_CONFIG = Object.freeze({
    name: 'MONSTER',
    loginPath: '/login',
    homePath: '/',
  });
})();
