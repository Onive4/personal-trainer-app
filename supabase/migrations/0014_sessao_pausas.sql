-- Pausas do treino: a duração passa a contar só o tempo ativo ("Revisão da tela do treino" na especificação).
-- Lista de { de, ate } em ISO 8601; ate null = pausado agora. Editável pelo dono.

alter table public.sessions add column pausas jsonb not null default '[]';

grant update (pausas) on public.sessions to authenticated;
