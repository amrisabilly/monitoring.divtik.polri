-- =====================================================================
--  MONSTER – jadwal pengecekan website otomatis (tiap 5 menit)
--
--  Prasyarat:
--    1. Edge Function "check-website" sudah di-deploy
--    2. Secret CRON_SECRET sudah diatur di Edge Functions -> Secrets
--       (isinya HARUS sama dengan nilai 'monster_cron_secret' di bawah)
--    3. Siapkan publishable key dari Project Settings -> API Keys
--
--  Jalankan di SQL Editor. Ganti dua placeholder secret sebelum menjalankan.
-- =====================================================================

-- 1. Aktifkan ekstensi (atau lewat Database -> Extensions)
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 2. Simpan kredensial di Vault (terenkripsi).
--    Buat CRON_SECRET acak yang baru dan gunakan nilai yang sama di Edge Functions -> Secrets.
--    Gunakan publishable key (sb_publishable_...), BUKAN secret/service_role key.
do $$
declare
  secret_id uuid;
begin
  select id into secret_id from vault.decrypted_secrets where name = 'monster_project_url' limit 1;
  if secret_id is null then
    perform vault.create_secret('https://oaeuxnreawcqvujizuor.supabase.co', 'monster_project_url');
  else
    perform vault.update_secret(secret_id, 'https://oaeuxnreawcqvujizuor.supabase.co');
  end if;

  select id into secret_id from vault.decrypted_secrets where name = 'monster_cron_secret' limit 1;
  if secret_id is null then
    perform vault.create_secret('<CRON_SECRET_BARU>', 'monster_cron_secret');
  else
    perform vault.update_secret(secret_id, '<CRON_SECRET_BARU>');
  end if;

  select id into secret_id from vault.decrypted_secrets where name = 'monster_supabase_apikey' limit 1;
  if secret_id is null then
    perform vault.create_secret('sb_publishable_SmhHSP1TZVCTvgRlBk0KtQ_pZS4frYE', 'monster_supabase_apikey');
  else
    perform vault.update_secret(secret_id, 'sb_publishable_SmhHSP1TZVCTvgRlBk0KtQ_pZS4frYE');
  end if;
end
$$;

-- 3. Ganti jadwal yang ada agar memakai header apikey.
select cron.unschedule(jobid)
from cron.job
where jobname = 'monster-cek-website';

select cron.schedule(
  'monster-cek-website',
  '*/5 * * * *',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'monster_project_url')
               || '/functions/v1/check-website',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'apikey',        (select decrypted_secret from vault.decrypted_secrets where name = 'monster_supabase_apikey'),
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
