-- ============================================================================
-- MARKAZ AT-TA'ALLUM — SQL 13: MODUL KUIS INTERAKTIF SUPABASE
-- Jalankan seluruh skrip ini di Supabase Dashboard -> SQL Editor -> Run
-- Terhubung otomatis dengan tabel markaz_program, markaz_mata_pelajaran,
-- dan markaz_pengguna yang sudah ada.
-- ============================================================================

create table if not exists public.markaz_kuis (
  id text primary key,
  judul text not null,
  id_program text references public.markaz_program(id) on delete set null,
  nama_program text not null default '',
  id_mata_pelajaran text references public.markaz_mata_pelajaran(id) on delete set null,
  nama_mata_pelajaran text not null default '',
  deskripsi text not null default '',
  id_pengajar text references public.markaz_pengguna(id) on delete set null,
  nama_pengajar text not null default '',
  status text not null default 'published' check (status in ('draft', 'published')),
  daftar_soal jsonb not null default '[]'::jsonb,
  jumlah_soal integer not null default 0,
  dibuat_pada timestamptz not null default now(),
  diperbarui_pada timestamptz not null default now()
);

create table if not exists public.markaz_hasil_kuis (
  id text primary key,
  id_kuis text not null references public.markaz_kuis(id) on delete cascade,
  judul_kuis text not null default '',
  id_program text references public.markaz_program(id) on delete set null,
  id_santri text not null references public.markaz_pengguna(id) on delete cascade,
  nama_santri text not null default '',
  skor integer not null default 0 check (skor >= 0 and skor <= 100),
  jumlah_benar integer not null default 0,
  total_soal integer not null default 0,
  selesai_pada timestamptz not null default now()
);

create index if not exists idx_markaz_kuis_status on public.markaz_kuis (status, diperbarui_pada desc);
create index if not exists idx_markaz_kuis_program on public.markaz_kuis (id_program);
create index if not exists idx_markaz_hasil_kuis_santri on public.markaz_hasil_kuis (id_santri, selesai_pada desc);
create index if not exists idx_markaz_hasil_kuis_kuis on public.markaz_hasil_kuis (id_kuis, selesai_pada desc);

-- Trigger otomatis memperbarui kolom diperbarui_pada
create or replace function public.markaz_kuis_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.diperbarui_pada := now();
  return new;
end;
$$;

drop trigger if exists trg_markaz_kuis_updated_at on public.markaz_kuis;
create trigger trg_markaz_kuis_updated_at
  before update on public.markaz_kuis
  for each row execute function public.markaz_kuis_touch_updated_at();

-- Helper RLS aman berbasis tabel markaz_pengguna
create or replace function public.markaz_kuis_adalah_pengelola()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.markaz_pengguna p
    where p.id_pengguna_auth = auth.uid()
      and p.status = 'active'
      and p.peran in ('teacher', 'admin', 'executive')
  );
$$;

create or replace function public.markaz_kuis_milik_auth(p_id_pengguna text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.markaz_pengguna p
    where p.id = p_id_pengguna
      and p.id_pengguna_auth = auth.uid()
      and p.status = 'active'
  );
$$;

-- Aktifkan Row Level Security (RLS)
alter table public.markaz_kuis enable row level security;
alter table public.markaz_hasil_kuis enable row level security;

-- Kebijakan RLS untuk tabel markaz_kuis
drop policy if exists "Pengelola dan santri dapat membaca kuis" on public.markaz_kuis;
create policy "Pengelola dan santri dapat membaca kuis"
  on public.markaz_kuis
  for select
  to authenticated
  using (
    public.markaz_kuis_adalah_pengelola()
    or (
      status = 'published'
      and exists (
        select 1 from public.markaz_pengguna p
        where p.id_pengguna_auth = auth.uid() and p.status = 'active'
      )
    )
  );

drop policy if exists "Pengelola dapat membuat kuis" on public.markaz_kuis;
create policy "Pengelola dapat membuat kuis"
  on public.markaz_kuis
  for insert
  to authenticated
  with check (public.markaz_kuis_adalah_pengelola());

drop policy if exists "Pengelola dapat mengubah kuis" on public.markaz_kuis;
create policy "Pengelola dapat mengubah kuis"
  on public.markaz_kuis
  for update
  to authenticated
  using (public.markaz_kuis_adalah_pengelola())
  with check (public.markaz_kuis_adalah_pengelola());

drop policy if exists "Pengelola dapat menghapus kuis" on public.markaz_kuis;
create policy "Pengelola dapat menghapus kuis"
  on public.markaz_kuis
  for delete
  to authenticated
  using (public.markaz_kuis_adalah_pengelola());

-- Kebijakan RLS untuk tabel markaz_hasil_kuis
drop policy if exists "Santri membaca skor sendiri dan pengelola membaca semua" on public.markaz_hasil_kuis;
create policy "Santri membaca skor sendiri dan pengelola membaca semua"
  on public.markaz_hasil_kuis
  for select
  to authenticated
  using (
    public.markaz_kuis_adalah_pengelola()
    or public.markaz_kuis_milik_auth(id_santri)
  );

drop policy if exists "Santri menyimpan hasil kuis sendiri" on public.markaz_hasil_kuis;
create policy "Santri menyimpan hasil kuis sendiri"
  on public.markaz_hasil_kuis
  for insert
  to authenticated
  with check (public.markaz_kuis_milik_auth(id_santri));

drop policy if exists "Pengelola dapat menghapus hasil kuis" on public.markaz_hasil_kuis;
create policy "Pengelola dapat menghapus hasil kuis"
  on public.markaz_hasil_kuis
  for delete
  to authenticated
  using (public.markaz_kuis_adalah_pengelola());

-- Aktifkan Supabase Realtime agar kuis baru langsung muncul di dashboard murid!
do $$
begin
  alter publication supabase_realtime add table public.markaz_kuis;
exception
  when duplicate_object then null;
  when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.markaz_hasil_kuis;
exception
  when duplicate_object then null;
  when others then null;
end $$;

-- ============================================================================
-- TABEL TESTIMONI BERANDA (index.html — Tambah Testimoni)
-- ============================================================================
create table if not exists public.markaz_testimoni (
  id text primary key,
  nama text not null check (char_length(trim(nama)) between 2 and 60),
  peran text not null default 'Murid Markaz' check (char_length(trim(peran)) between 2 and 70),
  rating integer not null default 5 check (rating between 1 and 5),
  pesan text not null check (char_length(trim(pesan)) between 10 and 320),
  disetujui boolean not null default true,
  dibuat_pada timestamptz not null default now()
);

create index if not exists idx_markaz_testimoni_created on public.markaz_testimoni (dibuat_pada desc);

alter table public.markaz_testimoni enable row level security;

drop policy if exists "Publik dapat membaca testimoni disetujui" on public.markaz_testimoni;
create policy "Publik dapat membaca testimoni disetujui"
  on public.markaz_testimoni
  for select
  to anon, authenticated
  using (disetujui = true);

drop policy if exists "Publik dapat menambahkan testimoni" on public.markaz_testimoni;
create policy "Publik dapat menambahkan testimoni"
  on public.markaz_testimoni
  for insert
  to anon, authenticated
  with check (
    disetujui = true
    and char_length(trim(nama)) between 2 and 60
    and char_length(trim(pesan)) between 10 and 320
    and rating between 1 and 5
  );

drop policy if exists "Pengelola dapat menghapus testimoni" on public.markaz_testimoni;
create policy "Pengelola dapat menghapus testimoni"
  on public.markaz_testimoni
  for delete
  to authenticated
  using (public.markaz_kuis_adalah_pengelola());

-- ============================================================================
-- KEBIJAKAN HAPUS TAGIHAN & PEMBAYARAN (Admin & Eksekutif)
-- ============================================================================
do $$
begin
  drop policy if exists "Admin dan eksekutif dapat menghapus tagihan" on public.markaz_tagihan;
  create policy "Admin dan eksekutif dapat menghapus tagihan"
    on public.markaz_tagihan
    for delete
    to authenticated
    using (
      exists (
        select 1 from public.markaz_pengguna p
        where p.id_pengguna_auth = auth.uid()
          and p.status = 'active'
          and p.peran in ('admin', 'executive')
      )
    );
exception
  when undefined_table then null;
end $$;

do $$
begin
  drop policy if exists "Admin dan eksekutif dapat menghapus pembayaran" on public.markaz_pembayaran;
  create policy "Admin dan eksekutif dapat menghapus pembayaran"
    on public.markaz_pembayaran
    for delete
    to authenticated
    using (
      exists (
        select 1 from public.markaz_pengguna p
        where p.id_pengguna_auth = auth.uid()
          and p.status = 'active'
          and p.peran in ('admin', 'executive')
      )
    );
exception
  when undefined_table then null;
end $$;


