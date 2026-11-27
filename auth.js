/*
 * MODUL AUTH GLOBAL  ->  window.Auth
 * Bergantung pada supabase-config.js (window.db, window.APP_CONFIG).
 *
 * Pemakaian di halaman terproteksi:
 *   const session = await Auth.requireSession();   // redirect ke /login bila belum login
 *
 * Pemakaian di halaman login:
 *   await Auth.redirectIfLoggedIn();
 *   const { error } = await Auth.login(email, password);
 */
(function () {
  'use strict';

  const cfg = window.APP_CONFIG || { loginPath: '/login', homePath: '/' };
  const NEXT_KEY = 'monster-next';

  function ready() {
    if (!window.db) throw new Error('Supabase belum terkonfigurasi (supabase-config.js belum dimuat).');
    return window.db;
  }

  /** Ambil session aktif, atau null bila belum login. */
  async function getSession() {
    const { data, error } = await ready().auth.getSession();
    if (error) {
      console.error('[Auth] getSession gagal:', error);
      return null;
    }
    return data.session || null;
  }

  /** Ambil user aktif, atau null. */
  async function getUser() {
    const session = await getSession();
    return session ? session.user : null;
  }

  /** Login dengan email dan password. */
  async function login(email, password) {
    return ready().auth.signInWithPassword({ email, password });
  }

  /** Logout lalu arahkan ke halaman login. */
  async function logout() {
    await ready().auth.signOut();
    window.location.replace(cfg.loginPath);
  }

  /**
   * Guard halaman terproteksi.
   * Bila tidak ada session: simpan tujuan awal, lalu redirect ke /login.
   * Bila ada: kembalikan session dan pantau perubahan (logout di tab lain, token kedaluwarsa).
   */
  async function requireSession() {
    const session = await getSession();
    if (!session) {
      try { sessionStorage.setItem(NEXT_KEY, window.location.pathname + window.location.hash); } catch (_) {}
      window.location.replace(cfg.loginPath);
      return new Promise(() => {}); // hentikan eksekusi script setelahnya
    }

    ready().auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT' || !s) window.location.replace(cfg.loginPath);
    });
    return session;
  }

  /** Dipakai di halaman login: bila sudah login, langsung masuk ke aplikasi. */
  async function redirectIfLoggedIn() {
    const session = await getSession();
    if (session) {
      window.location.replace(consumeNext());
      return true;
    }
    return false;
  }

  /** Ambil tujuan awal sebelum diarahkan ke login (hanya path internal yang aman). */
  function consumeNext() {
    let next = cfg.homePath;
    try {
      const saved = sessionStorage.getItem(NEXT_KEY);
      sessionStorage.removeItem(NEXT_KEY);
      if (saved && saved.startsWith('/') && !saved.startsWith('//') && !saved.startsWith(cfg.loginPath)) {
        next = saved;
      }
    } catch (_) {}
    return next;
  }

  /** Terjemahkan pesan error Supabase ke bahasa Indonesia. */
  function errorMessage(error) {
    const msg = (error && error.message ? error.message : '').toLowerCase();
    if (msg.includes('invalid login credentials')) return 'Email atau kata sandi salah.';
    if (msg.includes('email not confirmed')) return 'Email belum dikonfirmasi. Hubungi administrator.';
    if (msg.includes('rate limit') || msg.includes('too many')) return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.';
    if (msg.includes('failed to fetch') || msg.includes('network')) return 'Tidak dapat terhubung ke server. Periksa koneksi internet.';
    return 'Gagal masuk. Silakan coba lagi.';
  }

  window.Auth = Object.freeze({
    getSession,
    getUser,
    login,
    logout,
    requireSession,
    redirectIfLoggedIn,
    consumeNext,
    errorMessage,
  });
})();
