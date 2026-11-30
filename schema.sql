-- Jalankan di Supabase: SQL Editor -> New query -> paste -> Run.
-- Isi tabel hanya ciphertext (AES-GCM dari browser); server tidak bisa membaca nominal/kategori.

create table if not exists public.entries (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data       text not null check (char_length(data) between 20 and 4000 and data like 'v1.%'),
  created_at timestamptz not null default now()
);
create index if not exists entries_user_created_idx on public.entries (user_id, created_at);

alter table public.entries enable row level security;
alter table public.entries force row level security;

revoke all on public.entries from anon, public;
grant select, insert, update, delete on public.entries to authenticated;

drop policy if exists entries_select on public.entries;
drop policy if exists entries_insert on public.entries;
drop policy if exists entries_update on public.entries;
drop policy if exists entries_delete on public.entries;

create policy entries_select on public.entries for select to authenticated using (user_id = (select auth.uid()) and (select auth.jwt()->>'aal') = 'aal2');
create policy entries_insert on public.entries for insert to authenticated with check (user_id = (select auth.uid()) and (select auth.jwt()->>'aal') = 'aal2');
create policy entries_update on public.entries for update to authenticated using (user_id = (select auth.uid()) and (select auth.jwt()->>'aal') = 'aal2') with check (user_id = (select auth.uid()) and (select auth.jwt()->>'aal') = 'aal2');
create policy entries_delete on public.entries for delete to authenticated using (user_id = (select auth.uid()) and (select auth.jwt()->>'aal') = 'aal2');

-- ============================================================
-- LANGKAH 2 (jalankan SETELAH kamu berhasil membuat akunmu sendiri):
-- kunci pendaftaran total, jadi tidak ada akun baru yang bisa dibuat siapa pun.
-- (Lebih mudah: Authentication -> Sign In / Providers -> matikan "Allow new users to sign up".)
-- ============================================================
-- create or replace function public.block_signup() returns trigger language plpgsql as
-- $$ begin raise exception 'Pendaftaran ditutup'; end $$;
-- create trigger block_signup before insert on auth.users for each row execute function public.block_signup();
