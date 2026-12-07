-- M7 — Evolução compartilhada.
--
-- Cada pessoa decide sobre os próprios dados, em duas chaves desligadas por
-- padrão: compartilhar_progresso (treinos) e compartilhar_medidas (peso e medidas).
--
-- As tabelas continuam fechadas: a RLS só deixa o dono ler. A outra pessoa
-- recebe os dados pela função progresso_compartilhado(), que escolhe campo por
-- campo. Nunca saem daqui: anamnese, restrições, readiness, esforços,
-- observações, motivos dos exercícios, diagnóstico da fase, nutrição, sexo,
-- nascimento e altura. bf_estimado também não: com cintura e pescoço, a altura
-- pode ser calculada a partir dele.

-- A policy antiga abria a linha inteira do perfil (nascimento, altura) para
-- quem tivesse acesso ao progresso. Agora só o dono lê o perfil.
drop policy "ler proprio perfil ou compartilhado" on public.profiles;
create policy "ler proprio perfil" on public.profiles for select to authenticated
  using (id = (select auth.uid()));

alter table public.profiles add column compartilhar_medidas boolean not null default false;
grant update (compartilhar_medidas) on public.profiles to authenticated;

-- security definer de propósito: é a única porta para os dados do outro. Não
-- recebe parâmetro; quem chama vem do auth.uid() e nunca aparece no resultado.
create function public.progresso_compartilhado()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'nome', p.nome,
    'treinos', case when p.compartilhar_progresso then jsonb_build_object(
      'sessoes', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id, 'mesocycle_id', s.mesocycle_id, 'dia', s.dia, 'semana', s.semana,
          'data_realizada', s.data_realizada, 'iniciada_em', s.iniciada_em,
          'terminada_em', s.terminada_em, 'pausas', s.pausas)), '[]'::jsonb)
        from public.sessions s
        where s.profile_id = p.id and s.status = 'concluida'
      ),
      'series', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', l.id, 'session_id', l.session_id, 'exercise_id', l.exercise_id,
          'serie_num', l.serie_num, 'tipo_carga', l.tipo_carga, 'carga', l.carga,
          'placas', l.placas, 'reps', l.reps, 'minutos', l.minutos, 'recorde', l.recorde,
          'gym_id', l.gym_id, 'maquina_label', l.maquina_label,
          'substitui_id', l.substitui_id, 'anulada', l.anulada, 'created_at', l.created_at)
          order by l.created_at, l.id), '[]'::jsonb)
        from public.set_logs l
        join public.sessions s on s.id = l.session_id
        where l.profile_id = p.id and s.profile_id = p.id and s.status = 'concluida'
      ),
      'fases', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id, 'semanas', m.semanas, 'aprovado_em', m.aprovado_em,
          'dias', coalesce(m.diagnostico -> 'dias', '[]'::jsonb), 'dias_semana', g.dias_semana)), '[]'::jsonb)
        from public.mesocycles m
        join public.programs g on g.id = m.program_id
        where m.profile_id = p.id and g.profile_id = p.id
      ),
      -- Séries que o plano em vigor pede (mesma escolha de programaAtual no app).
      'plano', (
        select coalesce(jsonb_agg(jsonb_build_object('exercise_id', x.exercise_id, 'series_alvo', x.series_alvo)), '[]'::jsonb)
        from public.slots x
        where x.profile_id = p.id
          and x.tipo <> 'aerobico'
          and x.mesocycle_id = (
            select m.id from public.mesocycles m
            where m.program_id = (
              select g.id from public.programs g
              where g.profile_id = p.id and g.ativo order by g.criado_em desc limit 1
            )
            order by m.numero desc limit 1
          )
          and not exists (select 1 from public.slots n where n.substituiu_slot_id = x.id and n.profile_id = p.id)
      )
    ) end,
    'medidas', case when p.compartilhar_medidas then (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'data', m.data, 'peso_kg', m.peso_kg, 'pescoco', m.pescoco, 'cintura', m.cintura,
        'quadril', m.quadril, 'torax', m.torax, 'braco_d', m.braco_d, 'braco_e', m.braco_e,
        'coxa_d', m.coxa_d, 'coxa_e', m.coxa_e, 'panturrilha', m.panturrilha, 'created_at', m.created_at)), '[]'::jsonb)
      from public.measurements m
      where m.profile_id = p.id
    ) end
  ) order by p.nome), '[]'::jsonb)
  from public.profiles p
  where p.id <> (select auth.uid())
    and (p.compartilhar_progresso or p.compartilhar_medidas)
    -- Conta apagada com token ainda válido não lê nada.
    and exists (select 1 from public.profiles eu where eu.id = (select auth.uid()));
$$;

revoke all on function public.progresso_compartilhado() from public, anon, authenticated;
grant execute on function public.progresso_compartilhado() to authenticated;
