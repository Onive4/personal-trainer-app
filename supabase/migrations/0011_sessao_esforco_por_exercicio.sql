-- Ajuste do M4 depois do teste dos usuários: a pergunta "quantas repetições
-- ainda daria para fazer" em cada série confundiu. No lugar, uma pergunta só,
-- opcional, no fim de cada exercício: "Como foi?" (leve | na_medida | pesado).
-- Fica na sessão, editável: slot_id → resposta.

alter table public.sessions add column esforcos jsonb not null default '{}';

grant update (esforcos) on public.sessions to authenticated;
