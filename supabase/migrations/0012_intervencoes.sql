-- M5 — Progressão e platô.
--
-- interventions: cada resposta a uma sugestão do motor (aceita ou recusada),
-- com o gatilho que a disparou e o degrau da escada (seção 8). Append-only:
-- a sugestão em si é calculada no celular a partir das séries; só a decisão
-- da pessoa é gravada. Aceitar uma troca de faixa, de exercício ou de séries
-- cria um slot novo com substituiu_slot_id (slots continuam sem UPDATE).
--
-- sessions.volume_pct: 80 quando a sessão começou dentro de uma semana com
-- séries reduzidas (gatilho D). Gravado no início, não muda depois.

create table public.interventions (
  id             uuid primary key,
  profile_id     uuid not null default auth.uid()
                 references public.profiles (id) on delete cascade,
  mesocycle_id   uuid not null references public.mesocycles (id) on delete cascade,
  slot_id        uuid references public.slots (id),
  novo_slot_id   uuid references public.slots (id),
  exercise_id    text references public.exercises (id),
  gatilho        text not null check (gatilho in ('A', 'B', 'C', 'D')),
  degrau         smallint check (degrau between 1 and 4),
  tipo           text not null check (tipo in ('faixa_reps', 'trocar_exercicio', 'mais_series', 'semana_leve', 'menos_series')),
  status         text not null check (status in ('aceita', 'recusada')),
  titulo         text not null,
  motivo         text not null,
  dados          jsonb not null default '{}',
  created_at     timestamptz not null default now()
);
create index interventions_profile_idx on public.interventions (profile_id);
create index interventions_mesocycle_idx on public.interventions (mesocycle_id);
create index interventions_slot_idx on public.interventions (slot_id);
create index interventions_novo_slot_idx on public.interventions (novo_slot_id);
create index interventions_exercise_idx on public.interventions (exercise_id);

alter table public.interventions enable row level security;

create policy "intervencao: dono lê" on public.interventions for select to authenticated using (profile_id = (select auth.uid()));
create policy "intervencao: dono insere" on public.interventions for insert to authenticated with check (
  profile_id = (select auth.uid())
  and exists (select 1 from public.mesocycles m where m.id = mesocycle_id and m.profile_id = (select auth.uid()))
);

revoke all on public.interventions from anon, authenticated;
grant select, insert on public.interventions to authenticated;

alter table public.sessions add column volume_pct smallint not null default 100 check (volume_pct between 50 and 100);
