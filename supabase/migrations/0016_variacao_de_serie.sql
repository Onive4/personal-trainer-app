-- Variações de série (src/engine/tecnicas.ts): um jeito diferente de fazer a última série de
-- alguns exercícios. null = série normal, inclusive em tudo o que já existe.
--
-- slots.tecnica: a variação que o plano pede. set_logs.tecnica: a que a pessoa fez de fato
-- (ela pode escolher fazer a série normal). As duas tabelas seguem sem UPDATE pela API; os
-- grants de select e insert são da tabela inteira e já valem para as colunas novas.

alter table public.slots add column tecnica text
  check (tecnica in ('segurar_final', 'descida_lenta', 'reduzir_continuar', 'pausa', 'respirar_continuar'));
alter table public.set_logs add column tecnica text
  check (tecnica in ('segurar_final', 'descida_lenta', 'reduzir_continuar', 'pausa', 'respirar_continuar'));

grant select, insert on public.slots, public.set_logs to authenticated;

-- Degrau 0 da escada de platô: variar a última série antes de mudar o exercício.
alter table public.interventions drop constraint interventions_degrau_check;
alter table public.interventions add constraint interventions_degrau_check check (degrau between 0 and 4);
alter table public.interventions drop constraint interventions_tipo_check;
alter table public.interventions add constraint interventions_tipo_check
  check (tipo in ('variar_serie', 'faixa_reps', 'trocar_exercicio', 'mais_series', 'semana_leve', 'menos_series'));
