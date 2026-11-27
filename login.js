/* Logika halaman login. Bergantung pada supabase-config.js dan auth.js. */
(async function () {
  'use strict';

  // Bila sudah punya session aktif, langsung masuk ke aplikasi.
  if (await Auth.redirectIfLoggedIn()) return;

  const form = document.getElementById('login-form');
  const emailEl = document.getElementById('email');
  const passEl = document.getElementById('password');
  const btn = document.getElementById('login-btn');
  const alertEl = document.getElementById('login-alert');
  const togglePw = document.getElementById('toggle-pw');

  function showAlert(message, type) {
    alertEl.textContent = message;
    alertEl.className = 'login-alert' + (type ? ' ' + type : '');
    alertEl.hidden = false;
  }

  function clearAlert() {
    alertEl.hidden = true;
    alertEl.textContent = '';
    emailEl.removeAttribute('aria-invalid');
    passEl.removeAttribute('aria-invalid');
  }

  function setLoading(loading) {
    btn.disabled = loading;
    btn.textContent = loading ? 'Memproses…' : 'Masuk';
  }

  togglePw.addEventListener('click', () => {
    const show = passEl.type === 'password';
    passEl.type = show ? 'text' : 'password';
    togglePw.setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert();

    const email = emailEl.value.trim();
    const password = passEl.value;

    if (!email || !password) {
      if (!email) emailEl.setAttribute('aria-invalid', 'true');
      if (!password) passEl.setAttribute('aria-invalid', 'true');
      showAlert('Email dan kata sandi wajib diisi.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await Auth.login(email, password);
      if (error) {
        showAlert(Auth.errorMessage(error));
        passEl.value = '';
        passEl.focus();
        setLoading(false);
        return;
      }
      // Berhasil: session sudah tersimpan oleh supabase-js. Arahkan ke tujuan awal atau dashboard.
      window.location.replace(Auth.consumeNext());
    } catch (err) {
      console.error(err);
      showAlert(Auth.errorMessage(err));
      setLoading(false);
    }
  });
})();
