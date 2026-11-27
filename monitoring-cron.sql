-- =====================================================================
--  MONSTER – jadwal pengecekan website otomatis (tiap 5 menit)
--
--  Prasyarat:
--    1. Edge Function "check-website" sudah di-deploy
--    2. Secret CRON_SECRET sudah diatur di Edge Functions -> Secrets
--       (isinya HARUS sama dengan nilai 'monster_cron_secret' di bawah)
--
--  Jalankan di SQL Editor. Ganti dua nilai bertanda <...> sebelum menjalankan.
-- =====================================================================

-- 1. Aktifkan ekstensi (atau lewat Database -> Extensions)
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 2. Simpan alamat project dan kata sandi jadwal di Vault (terenkripsi)
select vault.create_secret('https://oaeuxnreawcqvujizuor.supabase.co', 'monster_project_url');
select vault.create_secret('29E2AB08384CE78F913D95467ECD7A37EA830A26286DE9C88558E9F8626F14E3', 'monster_cron_secret');

-- 3. Jadwalkan: panggil fungsi dengan mode "all" tiap 5 menit
select cron.schedule(
  'monster-cek-website',
  '*/5 * * * *',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'monster_project_url')
               || '/functions/v1/check-website',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'monster_cron_secret')
    ),
    body    := jsonb_build_object('mode', 'all'),
    timeout_milliseconds := 150000
  );
  $$
);

-- ---------------------------------------------------------------------
--  Perintah bantu
-- ---------------------------------------------------------------------
-- Lihat riwayat jadwal:
--   select status, return_message, start_time from cron.job_run_details order by start_time desc limit 10;
-- Lihat respons terakhir dari fungsi:
--   select status_code, content, created from net._http_response order by created desc limit 5;
-- Hentikan jadwal:
--   select cron.unschedule('monster-cek-website');
-- Bersihkan riwayat lama (opsional, agar tabel tidak membengkak):
--   delete from cron.job_run_details where end_time < now() - interval '7 days';
