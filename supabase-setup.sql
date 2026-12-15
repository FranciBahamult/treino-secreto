-- ============================================================================
-- Treino Secreto - Melhores do Ano 2026 (Supabase)
-- ----------------------------------------------------------------------------
-- Como aplicar:
--   1. Supabase > SQL Editor > New query
--   2. Cole TODO este arquivo e clique em "Run"
--   3. Em Authentication > Providers, habilite Google.
--   4. Em Authentication > URL Configuration, adicione a URL do app em
--      Site URL / Redirect URLs (ex.: https://seu-dominio.surge.sh).
--   5. Crie o bucket de Storage para fotos (instruções no final).
-- ============================================================================
-- Reexecutável (idempotente): seguro rodar novamente para atualizar o schema.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1) Academias (para votação por academia)
-- ----------------------------------------------------------------------------
create table if not exists public.ts_academias (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  cidade text,
  estado text,
  foto_url text,
  constraint ts_academias_nome_len check (char_length(trim(nome)) between 2 and 100),
  constraint ts_academias_estado_len check (estado is null or char_length(trim(estado)) <= 40),
  constraint ts_academias_cidade_len check (cidade is null or char_length(trim(cidade)) <= 80)
);

comment on table public.ts_academias is 'Academias do Treino Secreto (usadas na votação por academia).';

alter table public.ts_academias enable row level security;

drop policy if exists "ts_academias_select_public" on public.ts_academias;
create policy "ts_academias_select_public"
on public.ts_academias
for select
to anon, authenticated
using (true);

drop policy if exists "ts_academias_insert_own" on public.ts_academias;
create policy "ts_academias_insert_own"
on public.ts_academias
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "ts_academias_update_own" on public.ts_academias;
create policy "ts_academias_update_own"
on public.ts_academias
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "ts_academias_delete_own" on public.ts_academias;
create policy "ts_academias_delete_own"
on public.ts_academias
for delete
to authenticated
using (auth.uid() = user_id);

grant select on public.ts_academias to anon, authenticated;
grant insert, update, delete on public.ts_academias to authenticated;

create index if not exists ts_academias_nome_idx on public.ts_academias (nome);

-- ----------------------------------------------------------------------------
-- 2) Candidatos
-- ----------------------------------------------------------------------------
create table if not exists public.ts_candidatos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text,
  apelido text not null,
  modalidade text,
  academia text,
  academia_id uuid references public.ts_academias(id) on delete set null,
  foto_url text,
  constraint ts_candidatos_apelido_len check (char_length(trim(apelido)) between 2 and 60)
);

comment on table public.ts_candidatos is 'Candidatos do Treino Secreto - Melhores do Ano.';

-- Migração segura para bases existentes (adiciona vínculo com academia)
alter table public.ts_candidatos
  add column if not exists academia_id uuid references public.ts_academias(id) on delete set null;

create index if not exists ts_candidatos_academia_id_idx on public.ts_candidatos (academia_id);
create index if not exists ts_candidatos_apelido_idx on public.ts_candidatos (apelido);

alter table public.ts_candidatos enable row level security;

drop policy if exists "ts_candidatos_select_public" on public.ts_candidatos;
create policy "ts_candidatos_select_public"
on public.ts_candidatos
for select
to anon, authenticated
using (true);

drop policy if exists "ts_candidatos_insert_own" on public.ts_candidatos;
create policy "ts_candidatos_insert_own"
on public.ts_candidatos
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "ts_candidatos_update_own" on public.ts_candidatos;
create policy "ts_candidatos_update_own"
on public.ts_candidatos
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "ts_candidatos_delete_own" on public.ts_candidatos;
create policy "ts_candidatos_delete_own"
on public.ts_candidatos
for delete
to authenticated
using (auth.uid() = user_id);

grant select on public.ts_candidatos to anon, authenticated;
grant insert, update, delete on public.ts_candidatos to authenticated;

-- ----------------------------------------------------------------------------
-- 3) Votos (1 voto por usuário por enquete)
--    - enquete 'melhores-2026' => votação geral (todos os atletas)
--    - enquete 'academia-<id>'  => votação isolada por academia
-- ----------------------------------------------------------------------------
create table if not exists public.ts_votos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references auth.users(id) on delete cascade,
  candidato_id uuid not null references public.ts_candidatos(id) on delete cascade,
  enquete text not null default 'melhores-2026',
  constraint ts_votos_unico_por_usuario unique (user_id, enquete)
);

comment on table public.ts_votos is 'Votos do Treino Secreto (um por usuário por enquete).';

alter table public.ts_votos enable row level security;

drop policy if exists "ts_votos_select_own" on public.ts_votos;
create policy "ts_votos_select_own"
on public.ts_votos
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "ts_votos_insert_own" on public.ts_votos;
create policy "ts_votos_insert_own"
on public.ts_votos
for insert
to authenticated
with check (auth.uid() = user_id);

revoke all on public.ts_votos from anon, authenticated;
grant select, insert on public.ts_votos to authenticated;

create index if not exists ts_votos_enquete_candidato_idx on public.ts_votos (enquete, candidato_id);

-- ----------------------------------------------------------------------------
-- 4) RPC: meu voto (para avisar se já votou)
-- ----------------------------------------------------------------------------
create or replace function public.ts_meu_voto(p_enquete text default 'melhores-2026')
returns table (
  voto_id uuid,
  candidato_id uuid,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select v.id as voto_id, v.candidato_id, v.created_at
  from public.ts_votos v
  where v.user_id = auth.uid()
    and v.enquete = p_enquete
  limit 1;
$$;

revoke all on function public.ts_meu_voto(text) from anon, public;
grant execute on function public.ts_meu_voto(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 5) RPC: contagem de votos (pública, sem expor quem votou)
-- ----------------------------------------------------------------------------
create or replace function public.ts_contagem_votos(p_enquete text default 'melhores-2026')
returns table (
  candidato_id uuid,
  total_votos bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select v.candidato_id, count(*)::bigint as total_votos
  from public.ts_votos v
  where v.enquete = p_enquete
  group by v.candidato_id
  order by total_votos desc;
$$;

revoke all on function public.ts_contagem_votos(text) from anon, public;
grant execute on function public.ts_contagem_votos(text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6) Storage (fotos de candidatos e logos de academias)
-- ----------------------------------------------------------------------------
-- Crie o bucket no painel: Storage > New bucket
--   Nome: candidatos-fotos
--   Public bucket: ON (para exibir as fotos no app)
--
-- Depois rode as policies abaixo (ajuste se usar outro nome de bucket):

insert into storage.buckets (id, name, public)
values ('candidatos-fotos', 'candidatos-fotos', true)
on conflict (id) do update set public = true;

drop policy if exists "ts_fotos_public_read" on storage.objects;
create policy "ts_fotos_public_read"
on storage.objects
for select
to anon, authenticated
using (bucket_id = 'candidatos-fotos');

drop policy if exists "ts_fotos_auth_upload" on storage.objects;
create policy "ts_fotos_auth_upload"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'candidatos-fotos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "ts_fotos_auth_update_own" on storage.objects;
create policy "ts_fotos_auth_update_own"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'candidatos-fotos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "ts_fotos_auth_delete_own" on storage.objects;
create policy "ts_fotos_auth_delete_own"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'candidatos-fotos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- ----------------------------------------------------------------------------
-- Recarrega o cache de schema do PostgREST
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';
