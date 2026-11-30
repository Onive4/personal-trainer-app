-- M4 — Sessões de treino e séries registradas.
--
-- sessions: um treino feito (ou em andamento). Editável só em readiness,
-- status, trocas, terminada_em e updated_at. Conflito entre aparelhos: vale
-- o updated_at mais novo (o cliente só sobrescreve linha mais velha).
--
-- set_logs: append-only. Correção = registro novo com substitui_id; desfazer
-- = registro novo com anulada = true. Nunca UPDATE nem DELETE pela API.
-- ids gerados no celular: reenviar a fila não duplica.

create table public.sessions (
  id              uuid primary key,
  mesocycle_id    uuid not null references public.mesocycles (id) on delete cascade,
  profile_id      uuid not null default auth.uid()
                  references public.profiles (id) on delete cascade,
  dia             smallint not null check (dia between 1 and 6),
  semana          smallint not null check (semana between 1 and 8),
  data_prevista   date,
  data_realizada  date not null,
  readiness       jsonb,
  status          text not null default 'em_andamento'
                  check (status in ('em_andamento', 'concluida', 'abandonada')),
  -- Troca só desta sessão (aparelho ocupado): slot_id → slug do exercício.
  trocas          jsonb not null default '{}',
  gym_id          uuid references public.gyms (id) on delete set null,
  iniciada_em     timestamptz not null,
  terminada_em    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index sessions_profile_idx on public.sessions (profile_id);
create index sessions_mesocycle_idx on public.sessions (mesocycle_id);
create index sessions_gym_idx on public.sessions (gym_id);

create table public.set_logs (
  id             uuid primary key,
  session_id     uuid not null references public.sessions (id) on delete cascade,
  profile_id     uuid not null default auth.uid()
                 references public.profiles (id) on delete cascade,
  slot_id        uuid references public.slots (id),
  exercise_id    text not null references public.exercises (id),
  serie_num      smallint not null check (serie_num between 1 and 20),
  tipo_carga     text not null check (tipo_carga in ('kg', 'placas', 'peso_corporal', 'elastico', 'tempo')),
  carga          numeric(6, 2) check (carga >= 0),
  placas         smallint check (placas >= 0),
  reps           smallint check (reps between 0 and 200),
  rir            smallint check (rir between 0 and 10),
  minutos        smallint check (minutos between 1 and 240),
  e1rm           numeric(7, 2),
  recorde        boolean not null default false,
  gym_id         uuid references public.gyms (id) on delete set null,
  maquina_label  text,
  observacao     text,
  substitui_id   uuid references public.set_logs (id),
  anulada        boolean not null default false,
  created_at     timestamptz not null default now(),
  check ((tipo_carga = 'tempo') = (minutos is not null)),
  check (tipo_carga <> 'kg' or carga is not null),
  check (tipo_carga <> 'placas' or placas is not null)
);
create index set_logs_profile_idx on public.set_logs (profile_id);
create index set_logs_session_idx on public.set_logs (session_id);
create index set_logs_slot_idx on public.set_logs (slot_id);
create index set_logs_exercise_idx on public.set_logs (exercise_id);
create index set_logs_gym_idx on public.set_logs (gym_id);
create index set_logs_substitui_idx on public.set_logs (substitui_id);

alter table public.sessions enable row level security;
alter table public.set_logs enable row level security;

create policy "sessao: dono lê" on public.sessions for select to authenticated using (profile_id = (select auth.uid()));
create policy "sessao: dono insere" on public.sessions for insert to authenticated with check (
  profile_id = (select auth.uid())
  and exists (select 1 from public.mesocycles m where m.id = mesocycle_id and m.profile_id = (select auth.uid()))
);
create policy "sessao: dono altera" on public.sessions for update to authenticated
  using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));

create policy "serie: dono lê" on public.set_logs for select to authenticated using (profile_id = (select auth.uid()));
create policy "serie: dono insere" on public.set_logs for insert to authenticated with check (
  profile_id = (select auth.uid())
  and exists (select 1 from public.sessions s where s.id = session_id and s.profile_id = (select auth.uid()))
);

revoke all on public.sessions, public.set_logs from anon, authenticated;
grant select, insert on public.sessions, public.set_logs to authenticated;
grant update (readiness, status, trocas, terminada_em, updated_at) on public.sessions to authenticated;
