-- Tabella parcheggi liberi
create table if not exists public.parcheggi (
  id uuid primary key default gen_random_uuid(),
  lat double precision not null,
  lng double precision not null,
  stato text not null default 'libero' check (stato in ('libero', 'occupato', 'scaduto', 'rimosso')),
  nota text,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  occupied_at timestamptz
);

create index if not exists parcheggi_stato_idx on public.parcheggi (stato);
create index if not exists parcheggi_created_at_idx on public.parcheggi (created_at desc);
create index if not exists parcheggi_expires_at_idx on public.parcheggi (expires_at);

-- RLS: versione prototipo pubblica.
-- Chiunque può leggere, creare segnalazioni e disattivare i marker.
alter table public.parcheggi enable row level security;

drop policy if exists "lettura pubblica parcheggi" on public.parcheggi;
create policy "lettura pubblica parcheggi"
on public.parcheggi
for select
to anon, authenticated
using (true);

drop policy if exists "inserimento pubblico parcheggi" on public.parcheggi;
create policy "inserimento pubblico parcheggi"
on public.parcheggi
for insert
to anon, authenticated
with check (stato = 'libero');

drop policy if exists "aggiornamento pubblico parcheggi" on public.parcheggi;
create policy "aggiornamento pubblico parcheggi"
on public.parcheggi
for update
to anon, authenticated
using (true)
with check (stato in ('occupato', 'scaduto', 'rimosso'));

-- Funzione opzionale per segnare scaduti i parcheggi vecchi.
-- Puoi eseguirla manualmente o tramite cron/scheduled function.
create or replace function public.scadi_parcheggi_vecchi()
returns void
language sql
as $$
  update public.parcheggi
  set stato = 'scaduto'
  where stato = 'libero'
    and expires_at is not null
    and expires_at < now();
$$;

-- Per Supabase Realtime:
-- dopo aver creato la tabella, vai su Database > Replication
-- e abilita la tabella public.parcheggi, oppure usa:
-- alter publication supabase_realtime add table public.parcheggi;
