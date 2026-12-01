-- Correções de músculo no catálogo (mesmas de scripts/curadoria/c6_familiaridade.cjs).
-- A familiaridade (básico/comum/específico) só existe em data/exercises.pt.json:
-- o motor roda no aparelho e esta tabela é só espelho.

-- Adução na polia trabalha adutores, não quadríceps.
update public.exercises set musculo_primario = 'adutores' where id = 'Cable_Hip_Adduction';

-- Panturrilha só estabiliza em agachamento, leg press, terra e elevação de quadril: não conta como volume.
update public.exercises
set musculos_secundarios = array_remove(musculos_secundarios, 'panturrilha')
where musculo_primario <> 'panturrilha' and 'panturrilha' = any (musculos_secundarios);
