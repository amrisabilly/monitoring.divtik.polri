-- =====================================================================
--  MONSTER – skema database Supabase
--  Jalankan SEKALI di: Supabase Dashboard -> SQL Editor -> New query
--  Aman dijalankan ulang (idempotent). Tabel "aplikasi" yang sudah
--  Anda buat sebelumnya tidak dihapus; hanya kolom yang kurang ditambah.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. SATKER  (daftar satuan kerja; dipakai untuk dropdown dan cakupan)
-- ---------------------------------------------------------------------
create table if not exists satker (
  id         uuid primary key default gen_random_uuid(),
  nama       text not null unique,
  jenis      text not null default 'jajaran' check (jenis in ('induk','jajaran')),
  created_at timestamptz default now()
);

-- Contoh awal. Tambahkan satker lainnya lewat Table Editor.
insert into satker (nama, jenis) values
  ('POLDA DIY',                 'induk'),
  ('POLDA DIY - BIDHUMAS',      'jajaran'),
  ('POLDA DIY - DITRESKRIMSUS', 'jajaran'),
  ('POLDA DIY - ROLOG',         'jajaran'),
  ('POLDA DIY - DITINTELKAM',   'jajaran'),
  ('POLDA DIY - DITLANTAS',     'jajaran')
on conflict (nama) do nothing;

-- ---------------------------------------------------------------------
-- 2. APLIKASI
-- ---------------------------------------------------------------------
create table if not exists aplikasi (
  id                uuid primary key default gen_random_uuid(),
  nama              text not null,
  satker            text not null default 'POLDA DIY',
  platform          text[] default '{}',
  bentuk_layanan    text,
  tanggal_pengajuan date,
  sumber_anggaran   text,
  tahun_anggaran    int,
  fungsi_utama      text,
  pic_internal      text not null,
  hp_internal       text not null,
  pic_eksternal     text,
  hp_eksternal      text,
  lokasi_server     text default 'DC Polri',
  jenis_server      text,
  domain            text not null,
  ip_publik         text,
  status            text not null default 'Aktif'
                    check (status in ('Aktif','Suspended','Non Aktif','Sampah')),
  created_at        timestamptz default now()
);

alter table aplikasi add column if not exists ip_lokal   text;
alter table aplikasi add column if not exists updated_at timestamptz default now();
alter table aplikasi add column if not exists created_by uuid default auth.uid();

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists aplikasi_updated_at on aplikasi;
create trigger aplikasi_updated_at before update on aplikasi
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- 3. MONITORING  (hasil pengecekan terakhir per aplikasi)
--    Diisi oleh Edge Function / job server memakai service_role.
--    Dari website hanya boleh dibaca.
-- ---------------------------------------------------------------------
create table if not exists monitoring (
  aplikasi_id        uuid primary key references aplikasi(id) on delete cascade,
  http_local_status  int,
  http_local_ms      int,
  http_public_status int,
  http_public_ms     int,
  cdn                text,
  ssl_valid          boolean,
  ssl_days           int,
  ssl_issuer         text,
  screenshot_url     text,
  screenshot_at      timestamptz,
  checked_at         timestamptz default now()
);

-- ---------------------------------------------------------------------
-- 4. PROFILES  (nama tampilan, satker, dan peran tiap akun login)
-- ---------------------------------------------------------------------
create table if not exists profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  nama       text,
  satker     text,
  role       text not null default 'user' check (role in ('admin','user')),
  created_at timestamptz default now()
);

-- Profil dibuat otomatis setiap kali akun baru dibuat di Authentication.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, nama) values (new.id, split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Buat profil untuk akun yang sudah ada sebelum skema ini dijalankan.
insert into profiles (id, nama)
select id, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table aplikasi   enable row level security;
alter table satker     enable row level security;
alter table monitoring enable row level security;
alter table profiles   enable row level security;

-- aplikasi: user yang sudah login boleh baca dan tulis
drop policy if exists "user login boleh baca"  on aplikasi;
drop policy if exists "user login boleh tulis" on aplikasi;
create policy "user login boleh baca"  on aplikasi
  for select to authenticated using (true);
create policy "user login boleh tulis" on aplikasi
  for all to authenticated using (true) with check (true);

-- satker: hanya baca (ubah lewat Table Editor)
drop policy if exists "satker baca" on satker;
create policy "satker baca" on satker
  for select to authenticated using (true);

-- monitoring: hanya baca (service_role melewati RLS untuk menulis)
drop policy if exists "monitoring baca" on monitoring;
create policy "monitoring baca" on monitoring
  for select to authenticated using (true);

-- profiles: user hanya bisa membaca profilnya sendiri
drop policy if exists "profil sendiri" on profiles;
create policy "profil sendiri" on profiles
  for select to authenticated using (auth.uid() = id);

-- ---------------------------------------------------------------------
-- 6. REALTIME  (halaman otomatis ter-update saat data berubah)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['aplikasi','monitoring'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 7. (OPSIONAL) Isi data contoh dari tampilan lama.
--    Hapus tanda komentar "--" pada baris di bawah bila ingin dipakai.
-- ---------------------------------------------------------------------
-- insert into aplikasi (nama, satker, domain, status, pic_internal, hp_internal, lokasi_server) values
--  ('Tribratanews DIY',            'POLDA DIY - BIDHUMAS',      'tribratanews.jogja.polri.go.id', 'Sampah',    '-', '-', 'DC Polri'),
--  ('website',                     'POLDA DIY',                 'tribratanewsbantul.id',          'Aktif',     '-', '-', 'DC Non Polri'),
--  ('Website Ditreskrimsus Jogja', 'POLDA DIY - DITRESKRIMSUS', 'ditreskrimsusjogja.id',          'Non Aktif', '-', '-', 'DC Non Polri'),
--  ('LPSE JOGJA',                  'POLDA DIY - ROLOG',         'lpse.jogja.polri.go.id',         'Sampah',    '-', '-', 'DC Polri'),
--  ('SKCK JOGJA',                  'POLDA DIY - DITINTELKAM',   'skck.jogja.polri.go.id',         'Sampah',    '-', '-', 'DC Polri'),
--  ('PJR JOGA',                    'POLDA DIY - DITLANTAS',     'pjr.jogja.polri.go.id',          'Sampah',    '-', '-', 'DC Polri');
