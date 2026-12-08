# Especificação — App de Treino Personalizado (PWA)

Documento de arquitetura para iniciar o projeto no Claude Code.
Dois usuários (casal), custo recorrente zero, acesso por iPhone e Android.

---

## 1. Decisões fundamentais

| Decisão | Escolha | Motivo |
|---|---|---|
| Distribuição | PWA instalável (tela de início) | App Store exige US$ 99/ano; PWA roda em iOS e Android sem custo |
| Dados | Supabase free (Postgres + Auth + RLS) | Sync entre os dois celulares, histórico protegido de troca de aparelho |
| Contas | Cadastro no app (e-mail/senha ou Google), restrito a uma lista de e-mails autorizados (`allowed_emails`) | Os dois criam a própria conta sem mexer no painel; ninguém de fora consegue se cadastrar |
| Hospedagem | Cloudflare Worker só com arquivos estáticos (`wrangler.jsonc`) | Formato que o Cloudflare recomenda no lugar do Pages; gratuito; mesmo formato do `hidrata-app` |
| Fonte de verdade local | IndexedDB (Dexie) + fila de sincronização | Academia tem sinal ruim; treino nunca pode travar por rede |
| Motor de progressão | TypeScript puro, determinístico | Zero custo de API, roda offline, testável, resultado explicável |
| Nutrição | Estimativa de referência (sem diário alimentar) | Calcula meta e ajusta pela curva real de peso |
| Troca de série | Motor propõe, usuário aprova | Mantém controle humano e evita mudança que ninguém entendeu |

**Custo total do projeto: R$ 0.** Nenhuma chave de API paga, nenhum plano, nenhuma dependência comercial. Domínio próprio é opcional (o subdomínio gratuito da hospedagem resolve).

---

## 2. O que diferencia este app de uma planilha da internet

Quatro mecanismos, nesta ordem de importância:

1. **Triagem antes da prescrição.** Lesões, histórico familiar e sinais de alerta filtram o catálogo de exercícios antes de qualquer série ser montada.
2. **Autorregulação por RIR.** A carga de amanhã é função do que aconteceu hoje, não de um percentual fixo decidido semanas atrás.
3. **Detecção de platô com resposta graduada.** O app identifica estagnação real (e não um dia ruim) e aplica uma intervenção por vez.
4. **Substituição por equipamento disponível.** Cada academia tem um inventário cadastrado; o app só prescreve o que existe lá.

---

## 3. Stack

```
Frontend    React 19 + TypeScript + Vite + Tailwind CSS v4 (@tailwindcss/vite)
PWA         vite-plugin-pwa (Workbox) — service worker, manifest, offline shell
Ícones      @vite-pwa/assets-generator — PNGs gerados de public/icon.svg em dev
Local       Dexie + dexie-react-hooks (IndexedDB) — fonte de verdade durante o treino
Backend     Supabase: Auth (e-mail/senha + Google OAuth), Postgres, Row Level Security
Gráficos    Recharts
Testes      Vitest (motor), Playwright (fluxo crítico de sessão)
Hospedagem  Cloudflare Worker de arquivos estáticos — plano gratuito, `npm run deploy` (wrangler)
Catálogo    free-exercise-db (Unlicense, domínio público) curado e traduzido
```

**Endereços:** app em https://treino.raphaleskbom.workers.dev · Supabase `pndebjmytaasrlbtdfpb` (região us-west-2, Oregon) · código em `Onive4/personal-trainer-app`.

### Permissões do banco (regra para toda tabela nova)

O projeto Supabase não concede acesso automático da API às tabelas novas do schema `public`. Cada migração que cria tabela declara, explicitamente, os `grant` de `anon` e `authenticated` (por padrão: nada para `anon`; para `authenticated`, só as operações que o app usa, e `update` restrito às colunas editáveis). A RLS filtra as linhas por cima disso. Funções de trigger têm `execute` revogado de `anon` e `authenticated`. Depois de cada migração, rodar o verificador de segurança do Supabase.

### Limites dos planos gratuitos usados

| Serviço | Limite relevante | Situação no projeto |
|---|---|---|
| Supabase Free | 500 MB de banco, 50 mil usuários ativos/mês, pausa após 7 dias sem atividade | Dois usuários, só texto e números; pausa evitada pelo keep-alive |
| Supabase Auth (SMTP padrão) | Envia e-mail só para membros da organização, com limite baixo por hora | "Confirm email" desligado; a lista `allowed_emails` faz o papel de proteção |
| Supabase Auth (senhas vazadas) | Checagem contra senhas vazadas não está disponível no plano Free | Fica desligada; aviso do verificador aceito |
| Google OAuth (Google Cloud) | Gratuito; tela de consentimento em modo "Teste" aceita até 100 usuários de teste | Os dois e-mails cadastrados como usuários de teste; só escopos de e-mail e perfil |
| Cloudflare Workers Free | Requisições a arquivos estáticos são gratuitas e ilimitadas | App só de arquivos estáticos, sem código de servidor |
| GitHub Actions | Repositório público ilimitado; privado 2.000 min/mês. Cron é desativado após 60 dias sem commit | Keep-alive usa segundos por semana; reativar o workflow se o GitHub desligar |
| OpenStreetMap — Overpass API (busca de academias) | Gratuita, sem chave; uso justo (até ~10 mil consultas/dia por instância pública), às vezes lotada | Uma consulta por toque em "Buscar academias perto de mim"; com o principal lotado, tenta espelhos públicos e a busca por nome |
| OpenStreetMap — Nominatim (busca por nome, reserva) | Gratuito, no máximo 1 requisição por segundo, sem uso em massa | Só quando o Overpass falha, uma requisição por busca |

### Riscos da infraestrutura gratuita e mitigação

| Risco | Mitigação |
|---|---|
| Projeto Supabase free pausa após 7 dias sem atividade no banco | GitHub Actions com cron duas vezes por semana chamando a função `keep_alive()` (gratuito) |
| Login com Google dentro do PWA instalado no iOS pode voltar para o Safari em vez do app | E-mail e senha disponíveis como alternativa; validar no iPhone no fechamento do M0 |
| iOS descarta IndexedDB após ~7 dias de inatividade se não instalado na tela de início | Tela de onboarding obrigando a instalação + sync na nuvem como backup real |
| Plano gratuito do Supabase não faz backup automático | "Meus dados": cada pessoa salva um arquivo com os próprios registros e consegue restaurá-lo pelo app (M8) |
| Navegador pode apagar o IndexedDB quando falta espaço | O app pede armazenamento persistente (`navigator.storage.persist`); o navegador pode recusar, e a conta na nuvem continua valendo |
| Limite de 500 MB do banco | Dados são texto e números; o uso de dois usuários por anos não chega perto. Imagens de exercício vêm por URL do GitHub, não do nosso storage |
| PWA no iOS não tem prompt automático de instalação | Tela de instruções ilustrada no primeiro acesso (Compartilhar → Adicionar à Tela de Início) |

---

## 4. Modelo de dados

```
allowed_emails      email, created_at   (sem acesso pela API; trigger em auth.users
                    recusa cadastro de e-mail fora da lista)
profiles            id (= auth.users.id), nome, sexo, data_nascimento, altura_cm,
                    compartilhar_progresso, compartilhar_medidas, created_at   (criado por trigger no cadastro)
anamneses           id, profile_id, versao, respostas (jsonb), clearance_status
                    (liberado | orientar_avaliacao | liberado_por_registro),
                    constraints (text[]), nivel, objetivo, liberacao (jsonb: data,
                    profissional, registrado_em), data
measurements        id, profile_id, data, peso_kg, pescoco, cintura, quadril,
                    torax, braco_d, braco_e, coxa_d, coxa_e, panturrilha, bf_estimado
gyms                id, profile_id, nome, ativa (bool), equipamentos (text[]),
                    created_at, updated_at
exercises           id (= slug do free-exercise-db), nome_pt, nome_en, padrao_movimento,
                    musculo_primario, musculos_secundarios[], equipamento, nivel,
                    mecanica, unilateral, instrucoes_pt[], imagens[], contraindicacoes[]
programs            id, profile_id, nome, objetivo, dias_semana, criado_em, ativo, updated_at
mesocycles          id, program_id, profile_id, numero, semanas, enfase[], status
                    (proposto | aprovado | em_andamento | concluido), diagnostico (jsonb),
                    aprovado_em, created_at, updated_at
slots               id, mesocycle_id, profile_id, dia, ordem, exercise_id, padrao_movimento,
                    tipo (composto | acessorio), series_alvo, rep_min, rep_max,
                    rir_semana (int[]), substituiu_slot_id, motivo, created_at,
                    tipo inclui 'aerobico', com minutos (só no aeróbico),
                    tecnica (variação da última série; nulo = série normal)
sessions            id, mesocycle_id, profile_id, dia, semana, data_prevista,
                    data_realizada, readiness (jsonb), status (em_andamento |
                    concluida | abandonada), trocas (jsonb), esforcos (jsonb:
                    slot_id → leve | na_medida | pesado), volume_pct,
                    pausas (jsonb: [{ de, ate }], ate nulo = pausado agora),
                    gym_id, iniciada_em, terminada_em, created_at, updated_at
set_logs            id, session_id, slot_id, exercise_id, serie_num, tipo_carga
                    (kg | placas | peso_corporal | elastico | tempo), carga, placas, reps,
                    rir, minutos (só tempo), e1rm, recorde, gym_id, maquina_label,
                    observacao, substitui_id, anulada, tecnica (variação feita nesta
                    série; nulo = série normal), profile_id, created_at
nutrition_targets   id, profile_id, data, tmb, tdee, kcal_alvo, proteina_g, gordura_g,
                    carbo_g, objetivo, peso_alvo_semana_pct, motivo
interventions       id, profile_id, mesocycle_id, slot_id, novo_slot_id, exercise_id,
                    gatilho (A–D), degrau (0–4), tipo, status (aceita | recusada),
                    titulo, motivo, dados (jsonb), created_at — append-only
sync_outbox         id, tabela, operacao, payload (jsonb), tentativas, status
```

**Anamnese, medidas e metas são append-only pela API** (só `select` e `insert` para `authenticated`). Refazer a anamnese ou registrar liberação médica cria uma versão nova; corrigir medida cria registro novo; cada meta grava o `motivo` que a gerou. Os ids são gerados no celular (`crypto.randomUUID`), então reenviar a fila é idempotente (`insert … on conflict do nothing`). As três tabelas são lidas só pelo dono; a leitura mútua de medidas para os painéis entra no M6.

**Sincronização (versão do M1, com lotes):** `src/db/sync.ts` envia a fila em ordem ao abrir o app, quando o sinal volta, quando o app volta para a tela e a cada 30 s enquanto houver pendência. Inserts seguidos da mesma tabela vão num envio só (até 200 linhas): aprovar um treino são ~4 requisições em vez de ~40, o que evita treino pela metade no servidor quando o app é fechado logo depois. Lote recusado é reenviado item a item para isolar o problema. Sem rede, para e espera; recusa do servidor conta tentativa e desiste após 5. Depois do envio, `baixarDados` espelha no Dexie o que está no servidor. **Conflitos (M4):** séries são append-only, então não há conflito nelas. Linhas editáveis (academias, programas, mesociclos, sessões) levam `updated_at`: o update da fila só sobrescreve linha mais velha no servidor (`… where updated_at < novo`), e `baixarDados` só aceita a versão do servidor se não for mais velha que a local — vale a edição mais nova, venha de onde vier. Tabelas que crescem (`slots`, `sessions`, `set_logs`) são baixadas em páginas de 1000.

**RLS obrigatório:** toda tabela com `profile_id` filtra por `auth.uid()`. Os dois perfis são separados; cada um vê o próprio treino. Isso vale também para quem compartilha a evolução: as tabelas continuam fechadas, e a outra pessoa recebe só os campos que a função `progresso_compartilhado()` escolhe (M7). A anamnese nunca sai.

**`set_logs` é append-only.** Correção gera um novo registro com `substitui_id`, nunca UPDATE. Isso elimina conflito de sincronização: dois celulares nunca escrevem a mesma linha.

**Carga em placas não é comparável entre academias.** `set_logs` guarda `gym_id` e `maquina_label`. O gráfico de evolução separa séries por máquina e marca visualmente a descontinuidade quando a academia muda.

---

## 5. Anamnese e triagem

### 5.1 Seções do questionário

1. **Identificação** — idade, sexo, altura, peso atual.
2. **Histórico de treino** — tempo de treino contínuo, experiência anterior, frequência atual, exercícios que já domina com técnica.
3. **Triagem de prontidão (sinais de alerta)** — dor no peito em repouso ou esforço; tontura ou desmaio; perda de consciência; pressão alta sem controle; uso de medicação cardíaca ou para pressão; orientação médica para fazer atividade apenas supervisionada; dor em osso ou articulação que piora com atividade física.
4. **Histórico familiar** — doença cardiovascular precoce (homens antes dos 55, mulheres antes dos 65), diabetes, hipertensão.
5. **Lesões e limitações** — por região (ombro, cervical, lombar, quadril, joelho, tornozelo, punho/cotovelo), com status (ativa / em reabilitação / resolvida) e movimentos que provocam dor.
6. **Contexto** — dias disponíveis por semana, minutos por sessão, academia ativa, horas de sono, nível de estresse, atividade diária fora do treino.
7. **Objetivo** — hipertrofia, força, emagrecimento, condicionamento ou saúde geral; onde quer mais resultado (pernas e glúteos, parte de cima ou corpo todo por igual); e, opcional, até três músculos em especial.

### 5.2 Lógica de triagem

- Qualquer resposta positiva na seção 3 → `clearance_status = "orientar_avaliacao"`. O app **não gera programa**; exibe tela recomendando liberação médica antes de iniciar.
- Existe um registro explícito de liberação ("já tenho liberação médica", com data e profissional) que desbloqueia a geração. A decisão é do usuário e fica registrada.
- Lesões viram `constraints[]` legíveis pelo motor. Exemplos: `sem_carga_axial`, `sem_desenvolvimento_acima_cabeca`, `flexao_joelho_limitada`, `sem_impacto`, `evitar_amplitude_maxima_ombro`.
- Cada `constraint` casa com `exercises.contraindicacoes[]` e remove o exercício do pool antes da montagem.
- **Regra de conversão (implementada em `src/engine/anamnese.ts`):** lesão **ativa** → restrições padrão da região + as dos movimentos que doem; **em reabilitação** → só as dos movimentos marcados (ou as da região, se nenhum foi marcado); **resolvida** → nenhuma. Padrão por região: ombro → `sem_desenvolvimento_acima_cabeca`, `evitar_amplitude_maxima_ombro`; cervical → `cervical_sensivel`, `sem_carga_axial`; lombar → `sem_carga_axial`, `sem_flexao_lombar_carregada`, `sem_hiperextensao_lombar`; quadril e joelho → `flexao_joelho_limitada`, `sem_impacto`; tornozelo → `sem_impacto`; punho/cotovelo → `sem_extensao_punho`, `sem_apoio_punho`. A tela de avaliação mostra cada restrição com a lesão que a causou.
- Nível pelo tempo de treino contínuo: menos de 6 meses iniciante, 6 a 24 intermediário, mais de 24 avançado.
- Sinal de alerta sem liberação também bloqueia a meta calórica (a orientação é passar por médico antes).
- No M1 a etapa "Contexto" não pergunta a academia ativa: o cadastro de academias chega no M2.

### 5.3 Observação legal importante

O PAR-Q+ é material protegido por direito autoral e sua licença exige uso do questionário inteiro, sem alterações. Portanto: **o app usa um questionário próprio**, inspirado na lógica de estratificação de risco (pergunta de alerta → resposta positiva → recomendação de avaliação), e aponta o usuário para o PAR-Q+ oficial quando ele quiser a liberação formal. Não copiar o formulário.

---

## 6. Motor de montagem do treino

### 6.1 Volume semanal por músculo

| Nível | Séries/semana por músculo | Frequência mínima |
|---|---|---|
| Iniciante (< 6 meses) | 8–10 | 2x |
| Intermediário (6–24 meses) | 12–18 | 2x |
| Avançado (> 24 meses) | 16–22 | 2x |

A frequência de 2x é a referência para os músculos do foco, quando há dias suficientes. Com a divisão por músculos que trabalham juntos (6.2), alguns grupos têm um dia próprio só e recebem o resto como coadjuvantes.

Músculos prioritários (os do foco e os escolhidos) entram no topo da faixa; os demais no piso. Com foco em uma metade do corpo, os grupos da outra metade ficam em manutenção: de ~2/3 do piso até o piso (intermediário: 8–12). O teto nunca é ultrapassado na montagem inicial — subir volume é uma das intervenções reservadas para quando o platô aparecer.

### 6.2 Divisão por dias disponíveis

| Dias | Corpo todo por igual | Pernas e glúteos | Parte de cima |
|---|---|---|---|
| 2 | Corpo inteiro A / B | Corpo inteiro A / B com mais perna | Corpo inteiro A / B |
| 3 | Peito, ombros e tríceps / Pernas completas / Costas e bíceps | Quadríceps e glúteos / Parte de cima / Glúteos e posterior | Igual ao corpo todo |
| 4 | Quadríceps e glúteos / Costas e bíceps / Posterior e glúteos / Peito, ombros e tríceps | Quadríceps e glúteos / Costas e bíceps / Glúteos e posterior / Peito, ombros e tríceps | Peito e tríceps / Costas e bíceps / Pernas completas / Ombros, peito e tríceps |
| 5 | Quadríceps e glúteos / Costas e bíceps / Peito e tríceps / Posterior e glúteos / Costas e ombros | Os 4 acima + Pernas e glúteos | Os 4 acima + Costas e bíceps |
| 6 | Peito e tríceps / Costas e bíceps / Quadríceps e glúteos / Ombros, peito e tríceps / Costas e bíceps / Posterior e glúteos | Os 5 acima + Costas e ombros | Igual ao corpo todo |

Cada dia junta músculos que trabalham nos mesmos movimentos: quem empurra (peito, ombros, tríceps) ou quem puxa (costas, bíceps). Há duas exceções: "Costas e ombros", que dá aos ombros um dia longe do peito, e o foco em pernas com 3 dias, em que sobra um dia só para toda a parte de cima. No foco em parte de cima com 5 dias, um músculo de perna escolhido em especial ganha um exercício no segundo dia de costas. Com o mesmo número de séries na semana, dividir ou treinar o corpo todo [dá resultado parecido](https://pubmed.ncbi.nlm.nih.gov/38595233/): a divisão atende à preferência dos dois. O ganho por treino diminui [depois de umas 11 séries por músculo](https://sportrxiv.org/index.php/server/preprint/view/537) (estudo preliminar), e por isso o músculo do foco aparece em dois dias sempre que cabe.

Nos dias de pernas e glúteos, glúteo tem exercício próprio (elevação de quadril, abdutora, glúteo na polia), não só o trabalho indireto do agachamento.

### 6.3 Faixas de repetição por objetivo

| Objetivo | Compostos | Acessórios | RIR alvo |
|---|---|---|---|
| Força | 3–6 | 6–10 | 1–2 |
| Hipertrofia | 5–8 | 8–15 | 1–3 |
| Emagrecimento | 6–10 | 10–15 | 2–3 |
| Condicionamento / saúde | 8–15 | 10–15 | 2–4 |

No emagrecimento a carga é mantida de propósito: o estímulo preserva massa muscular enquanto o déficit calórico faz o trabalho.

### 6.4 Equilíbrio de padrões de movimento

Toda semana precisa cobrir: agachamento, dobradiça de quadril, empurrar horizontal, empurrar vertical, puxar horizontal, puxar vertical, unilateral de perna e anti-extensão de tronco. Regra de validação: volume de puxar ≥ volume de empurrar. O gerador rejeita a própria saída e remonta se a regra falhar.

### 6.5 Seleção de exercício por slot

Filtro (eliminatório): equipamento disponível na academia ativa → nenhuma contraindicação ativa → nível compatível.
Ordenação: padrão de movimento pedido pelo slot → exercício conhecido (básico, comum ou específico; ver "Revisão do gerador" no M5) adequado ao conhecimento declarado → no fim de uma fase, o exercício principal em que a força subiu continua (a sequência de pesos não zera), o que travou sai e os menores variam; num plano refeito no meio do caminho, o contrário: preferência pelo que a pessoa já fez, para aproveitar o histórico de peso.

---

## 7. Progressão dentro do mesociclo

Mesociclo padrão: 4 a 6 semanas de acúmulo + 1 semana de deload.

**Rampa de esforço:** semana 1 em RIR 3 → última semana de acúmulo em RIR 1 → deload em RIR 4–5 com metade do volume e cerca de 70% da carga.

**Dupla progressão autorregulada**, avaliada por slot ao fim de cada sessão:

```
se todas as séries atingiram rep_max com RIR >= alvo:
    próxima sessão: aumentar carga
      (+2,5 kg superiores, +5 kg inferiores, +1 placa em máquina)
      e voltar para rep_min
senão se reps dentro da faixa:
    próxima sessão: mesma carga, +1 rep por série
senão se reps < rep_min ou RIR 0 antes de rep_min:
    manter carga
    se repetir na sessão seguinte: reduzir carga 5–10%
```

**e1RM (1RM estimado), fórmula de Epley ajustada por RIR:**

```
reps_efetivas = reps + rir
e1rm = carga × (1 + reps_efetivas / 30)
```

O ajuste por RIR é o que torna o número comparável entre uma série levada ao limite e outra parada com folga. Para séries em placas, o e1RM é calculado apenas dentro da mesma máquina e da mesma academia.

---

## 8. Detecção de platô e resposta

### 8.1 Gatilhos (janela móvel de 4 sessões do mesmo slot)

| Gatilho | Condição | Interpretação |
|---|---|---|
| A — Platô real | e1RM sem subir em 3+ sessões **e** RIR relatado ≤ alvo | O estímulo parou de funcionar |
| B — Fadiga acumulada | e1RM caiu ≥ 5% do melhor do bloco com esforço mantido | Precisa de deload, não de mais carga |
| C — Volume estagnado | Volume-carga (Σ carga × reps) estável por 2 semanas | Sobrecarga progressiva parou |
| D — Recuperação ruim | Readiness baixa em 3 sessões seguidas | Reduzir volume em 20% antes de concluir platô |

Readiness é um check-in de 10 segundos no início da sessão: sono, dor muscular e estresse em escala de 1 a 5.

### 8.2 Escada de intervenção

Aplicar **uma intervenção por vez**, nesta ordem. Mudar duas coisas ao mesmo tempo torna impossível saber o que funcionou.

0. Só em exercício menor sem variação: fazer a última série de um jeito diferente (ver "Revisão da divisão" no M5). É a mudança mais leve.
1. Trocar a faixa de repetições do slot (ex.: 8–12 → 5–8). Não vale para exercício contado em segundos.
2. Trocar a variação do exercício, mantendo o padrão de movimento.
3. Aumentar volume do músculo em 2 séries, se estiver abaixo do teto do nível.
4. Deload e novo mesociclo com ênfase diferente.

Cada intervenção aplicada fica registrada com a data e o gatilho que a disparou — é o histórico que explica ao usuário por que o treino mudou.

---

## 9. Revisão de mesociclo (tela de aprovação)

Ao fim do bloco, o app apresenta:

**Diagnóstico** — recordes batidos; variação de e1RM por exercício; aderência (sessões feitas ÷ previstas); volume realizado vs. planejado; músculos que progrediram e que travaram; variação de medidas e peso.

**Proposta** — ênfase do próximo bloco; trocas de exercício com o motivo de cada uma; ajustes de volume; mudança de faixa de repetições.

O usuário aprova, edita exercício por exercício, ou pede outra proposta. Nada entra em vigor sem aprovação.

---

## 10. Substituição de exercício

Acionada pelo botão "não tem esse equipamento" dentro da sessão.

Critérios eliminatórios: mesmo músculo primário; equipamento disponível na academia ativa; sem conflito com as contraindicações do usuário.
Pontuação para ordenar: mesmo padrão de movimento (peso 3); mesma condição unilateral/bilateral (peso 1); nível compatível (peso 1).

**Regra de fallback (validada no catálogo):** cinco exercícios não têm nenhuma alternativa estrita, isto é, nenhum outro exercício com o mesmo músculo primário **e** o mesmo padrão de movimento. Quando não houver candidato estrito, o motor relaxa o critério de padrão e busca apenas pelo músculo primário, avisando na tela que a alternativa muda o padrão do movimento. Sem essa regra, o botão de substituir retorna vazio nesses casos.

**Como ficou implementado (`src/engine/substitution.ts`):** os candidatos do mesmo músculo saem todos de uma lista só, ordenada pela pontuação; como o mesmo padrão vale 3 pontos, os estritos sempre vêm primeiro, e os de outro padrão só completam as 3 vagas, marcados com "muda o padrão do movimento". Há um segundo degrau de fallback: `Thigh_Adductor` é o único exercício de adutores, então, quando não existe nenhum candidato do mesmo músculo primário, o motor busca exercícios que trabalham esse músculo como secundário, também com aviso. Empate é desfeito pelo nome, para o resultado ser sempre o mesmo. Peso corporal conta como disponível em qualquer academia. Um teste garante que, com a academia completa, todo exercício do catálogo tem alternativa.

Mostra as 3 melhores opções com imagem e instruções. Ao trocar, o novo exercício herda o slot (a contagem de volume semanal continua intacta) mas começa histórico de carga próprio, e o gráfico marca que as cargas não são comparáveis.

---

## 11. Nutrição — estimativa de referência

**Gasto energético basal (Mifflin-St Jeor):**

```
homens:   10 × peso_kg + 6,25 × altura_cm − 5 × idade + 5
mulheres: 10 × peso_kg + 6,25 × altura_cm − 5 × idade − 161
```

**Gasto total:** basal × fator de atividade (1,2 sedentário · 1,375 leve · 1,55 moderado · 1,725 intenso), escolhido pela atividade diária e corrigido pela frequência real de treino registrada.

**Meta calórica:** emagrecimento −10% a −20% · hipertrofia +5% a +10% · manutenção 0%. Valores usados na meta inicial: emagrecimento −15%, hipertrofia +7,5%, demais objetivos 0%.

**Macros:** proteína 1,6 a 2,2 g/kg · gordura 0,8 a 1,0 g/kg · carboidrato preenche o restante. Valores usados: proteína 2,0 g/kg no emagrecimento, 1,8 na hipertrofia e força, 1,6 nos demais; gordura 0,8 g/kg. O ajuste adaptativo é proposto na tela de nutrição e só vale depois que o usuário aprova; ele compara as médias de 7 dias de hoje e de 14 dias atrás (cada uma com pelo menos 3 pesagens).

**Ritmo alvo de peso:** −0,5% a −1,0% do peso corporal por semana (emagrecimento); +0,25% a +0,5% (hipertrofia).

**Ajuste adaptativo:** média móvel de 7 dias do peso. Se por 2 semanas a variação real ficar fora da faixa alvo, ajustar calorias em ±10% e avisar o usuário com o número que motivou o ajuste.

**Gordura corporal por circunferência (fórmula da Marinha dos EUA, métrica, em cm):**

```
homens:   495 / (1,0324 − 0,19077 × log10(cintura − pescoço) + 0,15456 × log10(altura)) − 450
mulheres: 495 / (1,29579 − 0,35004 × log10(cintura + quadril − pescoço) + 0,22100 × log10(altura)) − 450
```

**Enquadramento obrigatório na interface:** são estimativas para orientar ajuste, não prescrição. Qualquer condição de saúde, uso de medicação, gestação ou restrição alimentar → encaminhar para nutricionista. O app nunca propõe meta calórica abaixo do basal estimado.

---

## 12. Telas

| Tela | Conteúdo |
|---|---|
| Onboarding | Instalação na tela de início, criação de conta (e-mail/senha ou Google) e login; cada conta é um perfil |
| Anamnese | Questionário em etapas, com progresso salvo |
| Medidas | Entrada de peso e circunferências, histórico, gráficos |
| Academias | Cadastro de academias e checklist de equipamentos, seleção da ativa |
| Proposta de bloco | Diagnóstico + próximo mesociclo para aprovar ou editar |
| Treino do dia | **Tela mais importante.** Lista de exercícios, série por série |
| Sessão (série) | Carga ou placas, reps, RIR, cronômetro de descanso, número da última vez |
| Histórico | Sessões passadas, recordes |
| Evolução | e1RM por exercício, volume por músculo, peso e medidas |
| Nutrição | Meta atual, curva de peso, histórico de ajustes |

### Regras de usabilidade dentro da academia

A tela de sessão é usada de pé, com uma mão, celular suado, às vezes sem sinal:

- Alvos de toque de 48 px no mínimo; nada de campos pequenos lado a lado.
- **O número da última vez aparece ao lado do campo atual** ("Última vez · ter., 01/12: 22 kg × 10"). É o recurso de maior valor prático dos apps bem avaliados.
- Registrar uma série não pode exigir rolagem nem mais de dois toques.
- Cronômetro de descanso dispara sozinho ao confirmar a série.
- Nenhuma ação espera resposta de rede. Grava local, sincroniza depois.
- Recorde detectado dá retorno visual imediato.

---

## 13. Milestones

Cada um termina funcionando e implantado. Nada de integração acumulada para o fim.

**M0 — Fundação**
Scaffold Vite + React + TS + Tailwind; PWA com manifest, ícones e service worker; Dexie configurado; Supabase com Auth e RLS; dois perfis; deploy no Cloudflare (Worker de arquivos estáticos); GitHub Action de keep-alive.
*Pronto quando:* instala na tela de início do iPhone e do Android, abre offline, login funciona.

**M1 — Anamnese e perfil**
Questionário em etapas; lógica de triagem e `constraints[]`; registro de liberação médica; medidas corporais; cálculo nutricional e metas.
*Pronto quando:* os dois perfis completam a anamnese e cada um tem suas restrições e metas calculadas.

**M2 — Catálogo e academias**
Catálogo **já pronto** em `data/` — 190 exercícios curados, com nome em português, cues de execução, contraindicações e chave de equipamento granular; basta importar para o banco. Falta: cadastro de academias com o checklist de `data/equipamentos.json`, busca e motor de substituição.
*Pronto quando:* dá para procurar um exercício e ver 3 alternativas válidas para a academia ativa.

Decisões do M2:
- **Equipamentos dentro da academia** (`gyms.equipamentos text[]`) em vez da tabela `gym_equipment`: marcar o checklist é uma gravação só, que funciona offline e sincroniza sem conflito (vale a versão com `updated_at` mais recente). Pela API a academia aceita `insert` e `update` só de `nome`, `ativa`, `equipamentos` e `updated_at`; só uma fica ativa por pessoa. Cada pessoa cadastra a própria academia.
- **Catálogo em dois lugares, mesma fonte:** o app lê `data/exercises.pt.json` empacotado (carregado sob demanda e guardado pelo service worker, funciona offline); a tabela `exercises` no Supabase existe para as chaves estrangeiras dos treinos (M3 em diante) e é só leitura pela API. A carga é gerada por `scripts/gerar-seed-exercicios.mjs` (migração `0006`, idempotente). Mudou o catálogo → regerar e aplicar de novo.
- **Imagens do catálogo:** continuam vindo do GitHub por URL; o service worker guarda até 400 já vistas (cache `imagens-exercicios`) para aparecerem sem sinal.

Arquivos do catálogo:

| Arquivo | Conteúdo |
|---|---|
| `data/exercises.pt.json` | 190 exercícios prontos para importar |
| `data/equipamentos.json` | 62 chaves de equipamento em 6 categorias — é o checklist da tela de academia |
| `data/vocabulario.json` | os 11 padrões de movimento e as 10 contraindicações, com rótulo em português |
| `scripts/curadoria/` | blocos da curadoria + `build.py`, para regerar ou ampliar o catálogo |

**M3 — Gerador de programa**
Motor de montagem (volume, divisão, padrões de movimento, seleção de exercício); tela de proposta e aprovação.
*Pronto quando:* a partir das duas anamneses, saem dois programas diferentes e coerentes, aprovados em tela.

Decisões do M3 (implementadas em `src/engine/volume.ts` e `src/engine/builder.ts`):
- **Grupos de volume:** peito, costas (dorsais + meio das costas), ombros, quadríceps, posterior de coxa, glúteos, bíceps, tríceps, panturrilha e abdômen. Panturrilha e abdômen têm metade da faixa da tabela 6.1. Trapézio, antebraço, lombar, adutores e abdutores só recebem volume indireto. Uma série conta 1 para o músculo primário e 0,5 para cada secundário.
- **Tempo por sessão:** ~10 min de aquecimento + ~2,5 min por série. 60 min → 20 séries.
- **Montagem:** cada dia da divisão tem um molde fixo de padrões (compostos primeiro, acessórios, abdômen por último). Compostos começam com 3 séries e acessórios com 2 (mínimo 2, máximo 5 por exercício). Depois: corta o que não cabe no tempo → respeita o teto da faixa (podendo tirar um exercício repetido, nunca o único de um padrão obrigatório) → sobe séries de quem está abaixo da meta, prioritários primeiro, sem passar do teto de nenhum grupo → garante puxar ≥ empurrar. Duas passadas, porque cada ajuste mexe nos outros. O que ficar abaixo da meta vira aviso na proposta, com o motivo (tempo ou teto dos músculos que trabalham junto).
- **Escolha do exercício:** depois do filtro eliminatório, pontua: exercício ainda não usado na semana (10), mecânica do tipo do slot (3), peso livre se o usuário domina o padrão ou máquina/cabo se não domina (1), diferente do bloco anterior (1). Empate: no composto, o que envolve mais músculos; no acessório, o mais isolado; depois o slug. "Outra proposta" alterna entre os melhores (até 1 ponto abaixo do primeiro).
- **Bloco:** iniciante 4 semanas, intermediário 5, avançado 6, mais 1 de descarga. RIR desce linearmente dentro da faixa do objetivo (hipertrofia 3→1, força 2→1, emagrecimento 3→2, condicionamento e saúde 4→2); descarga em RIR 4 (5 quando o objetivo começa em 4), metade das séries.
- **Aprovação:** a proposta fica só no aparelho (tabela local `propostas`) com as trocas feitas à mão. Aprovar grava programa, mesociclo e slots de uma vez. Mesmo objetivo e mesmos dias → novo mesociclo no mesmo programa; senão, programa novo e o anterior fica inativo. Pela API, `programs` só altera `ativo`, `mesocycles` só altera `status`, e `slots` não muda.

Ajustes de simplicidade (pedido dos usuários depois do M3, antes do M4):
- **Linguagem:** a interface não usa jargão. RIR aparece como esforço em palavras (Leve, Moderado, Forte, Bem forte) e como instrução ("pare quando ainda conseguir fazer mais 2 repetições"); "mesociclo/bloco" é "fase", "descarga" é "semana leve", "anamnese" é "questionário inicial"; padrões de movimento, tabela de volume e motivos técnicos ficam fora da tela. O "Por que esse treino?" (recolhido) explica a montagem em frases simples geradas pelo motor (`explicacao`); `avisos` só traz o que pede ação. A nutrição mostra a meta e os macros; gasto basal e total ficam em "Como a meta foi calculada".
- **Pergunta de conhecimento:** "Você conhece os exercícios e aparelhos da academia?" (não / alguns / sim) substitui a lista de padrões dominados. Não → só exercícios de nível iniciante, máquinas e cabos (+4) e repetição do mesmo exercício na semana para aprender; alguns → máquinas e cabos com peso menor (+1) e variedade; sim → peso livre (+1) e variedade. Anamneses antigas deduzem a resposta pela lista antiga. O mesmo exercício nunca aparece duas vezes no mesmo treino se houver outra opção.
- **Aeróbico (time-based, sem zonas de frequência cardíaca):** todo treino termina com aeróbico. Emagrecimento, saúde e condicionamento reservam a parte dos 150 min/semana da OMS que cabe em até 30% da sessão (mínimo 10 min); hipertrofia e força reservam 10 min. O tempo que sobrar depois da musculação vai para o aeróbico (até 30 min, ou 20 em hipertrofia/força). A intensidade é descrita sem números ("ritmo em que ainda dá para conversar"). Aparelho escolhido pela academia e pelas restrições (sem impacto → nada de corrida, corda); varia entre os dias. Sem aparelho de aeróbico marcado, vira caminhada e a proposta avisa.
- **Uso do tempo:** aquecimento estimado em 5 min. Depois de garantir o piso de volume, os músculos não prioritários sobem até o meio da faixa da tabela 6.1 se houver tempo. Cada dia mostra a duração estimada.
- **Catálogo ampliado para 237** (`scripts/curadoria/c5_ampliacao.mjs`): 10 aeróbicos (padrão `aerobico`, músculo `cardio`, categoria de equipamento "aerobico": esteira, bicicleta ergométrica e horizontal, elíptico, escada, remo, corda) e 37 de musculação para lacunas (máquinas e cabos comuns no Brasil, adutores, panturrilha, antebraço, abdômen). Carga no banco pela migração `0009` (idempotente).
- **Academia pelo GPS:** "Buscar academias perto de mim" usa a localização só nessa hora e consulta o OpenStreetMap (Overpass, `leisure=fitness_centre` em 3 km). As consultas começam todas juntas: o servidor principal tem 3 s de preferência; depois vale o primeiro Overpass (principal ou dois espelhos públicos) ou a busca por nome do Nominatim ("academia") se ela achou pelo menos 3; se nenhum Overpass responder em 8 s, fica a busca por nome. Nada da localização é guardado; a academia continua sendo só um nome. Se não achar, digita-se o nome. O checklist ganhou "Marcar tudo" / "Desmarcar tudo".

**M4 — Execução e registro**
Tela de sessão; registro de carga/placas/reps/RIR; cronômetro; detecção de recorde; check-in de readiness; fila de sincronização e resolução offline.
*Pronto quando:* um treino inteiro é registrado em modo avião e sincroniza ao voltar o sinal.

Decisões do M4 (migração `0010`, motor em `src/engine/progression.ts`, telas em `src/features/sessao/`):
- **Qual treino:** o próximo dia da sequência depois da última sessão concluída; a semana avança a cada volta completa (sessões concluídas ÷ dias), limitada ao total da fase. Faltou um dia? Continua de onde parou. Dá para escolher outro dia. Depois de todas as sessões, avisa que a fase terminou (a revisão é do M5).
- **Como você está hoje?** Sono, dor muscular e estresse de 1 (ruim) a 5 (ótimo), opcional. Média ≤ 2,5 ou algum item em 1 = prontidão baixa: a tela sugere fazer menos; o gatilho D usa isso no M5.
- **Registrar série (revisto após o teste dos usuários):** cada exercício mostra a lista das séries recomendadas, como um checklist. A próxima série vem aberta com peso e repetições já preenchidos (série anterior de hoje; senão a mesma série da última vez; na semana leve ~70% do peso) e um botão **✓ Feito** — um toque se nada mudou. As outras aparecem tracejadas com o valor previsto; as feitas ficam verdes com "Editar". "+ Mais uma série" acrescenta séries extras. Acima, "Da última vez: …". A pergunta de repetições de reserva por série foi retirada (confundia quem não é do meio); no lugar, ao fim de cada exercício, a pergunta opcional **"Como foi esse exercício?" (Leve / Na medida / Pesado)**, gravada em `sessions.esforcos` e usada pela progressão no M5. `set_logs.rir` fica nulo. "Como escolher o peso?" explica a faixa de repetições em palavras e abre sozinho na primeira vez num exercício.
- **Tipo de carga** pelo aparelho: máquinas, cadeiras, mesa flexora, polias e crossover em placas; peso do corpo e elástico só repetições; aeróbico em minutos; o resto em kg. A pessoa alterna e a escolha vale pela última série registrada.
- **Corrigir e apagar:** "Editar" numa série feita abre os campos com "Salvar correção" (registro novo com `substitui_id`), "Apagar série" (registro novo com `anulada`) e "Cancelar". Nada é apagado de fato. Apagou uma série do meio? A próxima a fazer é a que ficou vaga.
- **Descanso:** começa sozinho ao registrar — 2 min nos exercícios principais, 1 min 30 nos complementares; +30 s e pular. Guarda a hora de término (não a contagem), vibra e toca um bipe no fim. Não roda antes do aeróbico nem depois da última série. A tela fica acesa durante o treino (Wake Lock, onde houver).
- **Recorde (como um leigo entende):** maior peso já usado no exercício, ou, com o mesmo peso, mais repetições do que nunca — contando as séries de hoje; a primeira vez num exercício não é recorde. Placas só comparam na mesma máquina e academia; sem carga, compara repetições. O aviso diz qual dos dois foi. O e1RM continua gravado em `set_logs` para os gráficos do M6.
- **Trocar só hoje:** aparelho ocupado → 3–4 alternativas do motor de substituição; vale só para a sessão (`sessions.trocas`) e a série grava o exercício feito.
- **Resumo:** duração, séries, exercícios, aeróbico e recordes (o "peso total levantado" saiu: não dizia nada útil para quem treina).
- **Esforço da semana na tela do programa:** em frases ("as últimas repetições ficam bem difíceis"), sem contar repetições de reserva.

**M5 — Progressão e platô**
Dupla progressão autorregulada; cálculo de e1RM; os quatro gatilhos; escada de intervenção; deload; revisão de mesociclo com diagnóstico.
*Pronto quando:* os testes de cenário passam e um platô simulado gera a intervenção certa, com justificativa.

Decisões do M5 (migração `0012`, motor em `src/engine/progression.ts`, `plateau.ts` e `revisao.ts`, telas em `src/features/progresso/`):
- **Dupla progressão adaptada ao "Como foi?"** (o RIR por série saiu no M4): olha o último treino do exercício fora da semana leve. Todas as séries no topo da faixa e não foi "Pesado" → sobe o peso e volta ao mínimo da faixa; chegou ao topo mas foi "Pesado" → repete o peso; dentro da faixa → mesmo peso, +1 repetição; abaixo do mínimo → mantém, e se repetir no treino seguinte baixa ~10%. Sem carga e no topo → "deixe mais difícil" (mais devagar ou +1 série). A sugestão já vem preenchida na série e aparece como "Hoje: 14 kg (+2 kg)" com o motivo numa frase. A pessoa ajusta como quiser.
- **Incrementos:** halteres e parte de cima +2 kg (halteres no Brasil vão de 2 em 2); pernas com barra ou máquina +4 kg; pesos abaixo de 8 kg +1 kg; máquina com placas +1 placa. Substitui os +2,5/+5 kg da seção 7.
- **Força estimada (e1RM):** Epley sem o ajuste por RIR (`carga × (1 + reps/30)`), usada só por dentro (gatilhos e "evoluiu/travou"). Na tela aparecem séries reais ("12 kg × 10 → 14 kg × 8").
- **Gatilhos** (janela dos últimos 4 treinos do exercício no mesmo dia da semana, fora da semana leve, só depois do último ajuste aceito nele): A = força sem subir em 3 treinos e nenhum deles "Leve"; B = último treino ≥ 5% abaixo do melhor da fase, caindo, e não "Leve"; C = Σ peso × repetições igual (±3%) em 3 treinos de 2 semanas diferentes; D = "Como você está hoje?" baixo nas 3 últimas sessões. Prioridade D > B > A/C.
- **Respostas:** D → "Uma semana com menos séries" (`sessions.volume_pct` = 80 por uma volta de treinos). B ou degrau 4 → semana leve adiantada: as próximas sessões são da semana leve e, depois de uma volta, a fase termina. A/C → escada por exercício: 1) nova faixa (8–12 → 5–8; faixa baixa sobe); 2) trocar por um parecido (mesmo padrão e músculo, disponível e ainda não usado no treino); 3) +2 séries se o grupo ficar até o teto do nível; 4) semana leve adiantada. Degrau sem opção é pulado.
- **Nada sem aprovação:** o motor calcula as sugestões no aparelho; a pessoa vê cartão com título, motivo, "Aceitar" e "Agora não". `interventions` (append-only) grava a resposta com gatilho, degrau, tipo, título e motivo. Recusada não volta até haver um treino novo. Aceitar faixa, troca ou séries cria slot novo com `substituiu_slot_id`; o treino passa a usar só os slots em vigor. "Mudanças nesta fase" lista os ajustes aceitos.
- **Fim da fase:** treinos feitos ÷ previstos, recordes, melhor série no começo e no fim de cada exercício (evoluiu > +2%, travou, caiu < −2%), músculos que evoluíram e travaram, peso no começo e no fim. "Ver a próxima fase" monta a proposta com prioridade para todos os músculos escolhidos no questionário e mais um que travou, mantém os exercícios principais que evoluíram e evita os exercícios que travaram (−6 na pontuação, motivo "no lugar de um exercício que parou de evoluir"). A proposta mostra "Montado a partir da fase que terminou"; aprovar marca a fase anterior como concluída e guarda o diagnóstico no novo mesociclo.

Revisão do gerador depois do primeiro uso real (migração `0013`, `src/engine/builder.ts`, `volume.ts`, `scripts/curadoria/c6_familiaridade.cjs`). Os treinos dos dois saíram parecidos: o foco em glúteo e quadríceps virou um exercício a mais numa semana com 4 treinos de parte de cima de 6; apareceram exercícios raros (face pull, Pallof press, pull-through) para quem conhece poucos aparelhos; e barra fixa e flexão ganhavam ponto como "peso livre".
- **Foco do treino** (`respostas.objetivo.foco`): "Onde você quer mais resultado?" — pernas e glúteos, parte de cima ou corpo todo por igual. O sexo só define a opção que já vem marcada (feminino → pernas e glúteos; masculino → corpo todo); a pessoa troca. O foco escolhe a divisão (tabela 6.2) e põe os grupos dele no topo da faixa; a outra metade fica em manutenção (6.1) e o tempo que sobra vai para o aeróbico, em vez de subir bíceps e tríceps até o meio da faixa. Músculos em especial: até 3 (antes 2). Anamneses antigas deduzem o foco pelos músculos escolhidos (todos de perna → pernas e glúteos; todos de cima → parte de cima).
- **Familiaridade do catálogo** (classificação manual de 237 exercícios): básico (68 — o que toda academia brasileira usa: supino, puxada, remada baixa, leg press, extensora, flexora, hack, elevação de quadril, abdutora, elevação lateral, rosca, tríceps na polia, abdominal), comum (108) e específico (61 — variações raras e de reabilitação). Pontos na escolha: não conhece → básico +8, comum −4; conhece alguns → básico +6; conhece bem → básico +3, comum +2; específico −20 para todos (só entra sem alternativa; na troca manual aparece normalmente, depois dos mais conhecidos). Variedade: exercício ainda não usado na semana vale 0 / 5 / 10 conforme o conhecimento.
- **Peso do corpo na academia:** barra fixa, paralelas, flexão, elástico e afins perdem 5 pontos fora do abdômen; "peso livre" (+1 para quem conhece bem) é só barra, halteres e anilha.
- **Volume:** acessório para em 4 séries (composto em 5). No corte do teto, sai primeiro o tipo de exercício mais repetido na semana e do dia mais cheio; grupo sem corte possível (ex.: tirar puxada quebraria puxar ≥ empurrar) é retomado depois dos outros cortes. Abdutora conta como glúteo.
- **Catálogo:** adução na polia passa a ter adutores como músculo primário (estava como quadríceps); panturrilha deixa de ser secundária de agachamento, leg press, terra e elevação de quadril (ela só estabiliza).
- **Proposta guardada:** leva a versão do motor (`VERSAO_MOTOR` = 2) e é refeita ao abrir se o motor, o questionário ou a academia mudaram.

Revisão da tela do treino depois do primeiro uso real (migração `0014`, `src/engine/tempo.ts`, `src/features/sessao/`). Um treino aberto de manhã só para olhar e terminado à noite deu 8 h de duração (a conta era "Começar" → "Terminar"); e o "Próximo exercício" voltava para o primeiro que faltava, mesmo que ele tivesse sido pulado por estar ocupado.
- **Ver antes de começar:** em "Treino de hoje", o dia escolhido mostra os exercícios, séries e repetições. O tempo só começa em "Começar treino".
- **Duração = tempo ativo** (`duracaoAtiva`): tira as pausas (`sessions.pausas`) e limita cada trecho sem registro — até 15 min antes da primeira série, 20 min entre séries (o aeróbico soma os minutos dele, porque é registrado de uma vez) e 10 min da última série até "Terminar". Em andamento, o trecho final usa os 20 min (15 se ainda não há série). Vale também para sessões antigas, que não têm pausas. Não pausa sozinho ao sair da tela: celular bloqueado e app de música no meio do treino são o caso normal.
- **Relógio e pausa:** "Tempo de treino" no topo com "Pausar"; pausado, uma faixa "Treino pausado · Continuar" e o descanso para. Registrar uma série continua o treino; terminar fecha a pausa aberta.
- **Cancelar:** sem nenhuma série registrada, "Abriu sem querer? Cancelar este treino" (dois toques) marca a sessão como `abandonada` — não conta para a sequência nem para a fase.
- **Ordem livre:** "Pular por agora · fazer depois" leva ao próximo exercício que falta, sem marcar nada; na lista ("escolher") o pulado aparece como "para depois". "Próximo exercício" segue em frente a partir do atual e só no fim da lista volta aos que ficaram. O exercício aberto sobrevive a recarregar a página (`sessionStorage`).
- **Fiz todas iguais:** depois da primeira série, um toque registra as séries que faltam com o mesmo peso e repetições da última feita (uma linha de `set_logs` por série, como se fossem registradas uma a uma).

Revisão da divisão, da memória de peso e das séries (migração `0016`; `src/engine/builder.ts`, `historico.ts`, `tecnicas.ts`; `src/features/sessao/`). Os dias de "Parte de cima" misturavam peito, costas, ombros, bíceps e tríceps; o último peso quase nunca aparecia, porque cada dia usa exercícios diferentes; e todas as séries eram iguais.
- **Divisão:** a tabela 6.2 passou a juntar músculos que trabalham juntos. `VERSAO_MOTOR` = 3. Planos já aprovados continuam como estão: cada pessoa monta, revisa e aprova o novo. Músculo em especial sem exercício próprio entra num dia da mesma metade do corpo.
- **Última vez no treino:** um cartão mostra data, peso e repetições do último treino daquele exercício, e "Histórico" abre os últimos 5, com a mudança entre eles (semana leve não é comparada). Os campos já vêm preenchidos e podem ser alterados. Na primeira vez, aparece o peso usado num exercício parecido (mesmo músculo e movimento), só como referência: nunca preenche o campo. "Treino de hoje" mostra a última vez de cada exercício.
- **Variações da última série** (`slots.tecnica`): segurar no final, descida lenta, pausa no meio, baixar o peso e continuar, respirar e continuar. "Um lado por vez" não é variação, e sim exercício próprio do catálogo, com histórico separado. No máximo 2 por treino (1 para iniciante), só em exercício menor de máquina, polia ou halter, da semana 2 em diante e fora da semana leve. Cada uma explica como fazer, para que serve e o que anotar, e tem "Fazer normal".
- **Cuidado:** sinal de alerta no questionário (mesmo liberado), restrição ativa ou nível iniciante → só descida lenta e pausa. Todas lembram de não prender a respiração.
- **Não promete crescer mais:** [baixar o peso e continuar](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10390395/) e [treinar um lado por vez](https://pubmed.ncbi.nlm.nih.gov/39794667/) empatam com a série comum, e variar demais [pode atrapalhar](https://pubmed.ncbi.nlm.nih.gov/35438660/). Não foi achado estudo sobre segurar no final. Serve para variar e, às vezes, poupar tempo.
- **Progressão:** a série com variação fica gravada (`set_logs.tecnica`), mas não decide se o peso sobe.
- **Platô:** a variação é o degrau 0 da escada (8.2).
- **Prancha em segundos:** `contaSegundos` (prancha e prancha lateral) usa 20–40 s também nos planos antigos; o número fica em `set_logs.reps`.
- **Halteres:** o campo diz "Peso de um halter (kg)".
- **Sem rolagem:** ao confirmar uma série, a tela sobe só o necessário para a próxima ficar acima do cronômetro. A medida (quilos, placas, sem peso) fica recolhida depois da primeira vez, e o aviso de recorde flutua sem empurrar os botões.
- **Vale para todo treino novo:** primeira montagem, "Montar um treino novo", "Outra opção" e fim de fase passam por `montarMesociclo`, então divisão, variações e memória de peso entram sempre. Entre um plano e outro, a variação alterna: evita a que o exercício, ou o músculo, já teve (`tecnicasAnteriores`). Mudou foco, dias, academia ou restrição: a divisão e os exercícios acompanham.
- **Fora por enquanto:** dois exercícios seguidos sem descanso (bi-set), que exige outra tela de treino.

**M6 — Dashboards**
Evolução de e1RM por exercício; volume semanal por músculo; peso com média móvel; medidas; aderência.
*Pronto quando:* dá para responder "o que progrediu nos últimos 3 meses" em uma tela.

Decisões do M6 (sem migração; motor em `src/engine/evolucao.ts`, telas em `src/features/evolucao/`):
- **Período:** 1 mês (4 semanas), 3 meses (13 semanas) ou tudo, sempre a partir de uma segunda-feira. A escolha vale para a tela geral e a do exercício.
- **O que conta como treino feito:** sessão concluída com ao menos uma série válida. A data é a das séries, não a de quando o treino foi aberto.
- **Força por exercício:** cada treino vira um ponto (a melhor série do dia, por `carga × (1 + reps/30)`; sem carga, repetições). Compara o melhor dos 2 primeiros com o melhor dos 2 últimos treinos do período (1 de cada lado com menos de 4), e são essas as séries escritas na tela: "subiu" acima de 2%; "parou" (±2%) e "caiu" só a partir de 4 treinos, e antes disso aparece "ainda é cedo". Semana leve fica de fora. Só compara a mesma medida, e placas só na mesma academia e máquina. O gráfico não mostra o número estimado, só as séries reais. A revisão de fim de fase (seção 9) continua com a média, porque decide trocas.
- **Séries por músculo:** média das semanas inteiras, com o peso 1 / 0,5 da seção 6.1, ao lado do que o treino em vigor pede. Sem semana inteira, mostra a última semana com treino.
- **Frequência:** feitos e previstos por semana, pelo plano em vigor no fim dela. A semana do começo e a atual aparecem, mas não entram na porcentagem; semana sem treino entra.
- **Peso e medidas:** pesagens e média de 7 dias (mínimo de 3 pesagens na janela, como na seção 11); medidas com a primeira e a última do período, sem cor de bom ou ruim. Correção no mesmo dia vale no lugar da anterior.
- **Histórico:** treinos anteriores por data e o detalhe de cada um. A duração some quando as séries foram anotadas de uma vez (menos de 1 min por série em média).
- **Recharts** (MIT, gratuito, sem serviço) só nas linhas de força e peso, num arquivo separado que o service worker guarda: abre sem sinal. As barras e a frequência são HTML.
- **Treino preso:** aprovar uma fase nova fecha o treino que ficou aberto na anterior (com séries, concluído com a hora da última; sem séries, cancelado). A verificação roda também ao abrir o app com sinal, e o treino preso nunca aparece no lugar do novo. Terminar sem nenhuma série cancela; sessões vazias antigas são ignoradas na sequência, na fase e nas contas.
- **Fora do M6:** um ver a evolução do outro, feito no M7.

**M7 — Evolução compartilhada**
Cada pessoa escolhe se a outra pode ver seus treinos e, à parte, seu peso e medidas. Só leitura, nas mesmas telas de evolução e histórico.
*Pronto quando:* cada um vê o que o outro liberou, e nada além disso.

Decisões do M7 (migração `0015`; `src/api/compartilhado.ts`, `src/features/evolucao/compartilhado.ts`):
- **Duas chaves, desligadas por padrão:** `compartilhar_progresso` (treinos) e `compartilhar_medidas` (peso e medidas). Cada um muda só as próprias, em Evolução → "Compartilhar minha evolução". Uma não depende da outra nem de reciprocidade.
- **Uma porta só:** a função `progresso_compartilhado()` é `security definer`, não recebe parâmetro e devolve, campo por campo, as outras contas que liberaram algo. Nenhuma policy das tabelas foi aberta. O verificador do Supabase avisa que usuários logados podem executá-la: é intencional. A policy antiga de `profiles` abria a linha inteira (nascimento, altura) e foi trocada por "só o dono".
- **Nunca sai do servidor:** anamnese, restrições, liberação, "Como você está hoje?", "Como foi esse exercício?", observações, motivos dos exercícios, diagnóstico da fase (só os nomes dos dias), sugestões do motor, nutrição, sexo, nascimento e altura. A gordura estimada também não: com cintura e pescoço, dá para calcular a altura a partir dela.
- **Vale para todas as contas de `allowed_emails`.** Hoje são duas. Antes de autorizar um terceiro e-mail, é preciso escolher com quem compartilhar.
- **No aparelho:** a cópia fica na tabela `compartilhados` do Dexie, separada dos dados de quem olha, e é trocada inteira a cada busca (ao abrir o app, ao voltar para ele e ao abrir evolução ou histórico, no máximo uma por minuto). Sem sinal, mostra a última, com a data. Desligou? O servidor para de enviar quando a escolha chega, e a cópia some na busca seguinte.
- **Escolha ainda não enviada** aparece como pendente na tela, e o perfil baixado do servidor não a desfaz.

**M8 — Cópia de segurança**
Tela "Meus dados": salvar um arquivo com os próprios registros e restaurá-lo pelo app. Lembrete mensal na tela inicial.
*Pronto quando:* uma cópia salva e restaurada numa conta vazia traz de volta os mesmos treinos, medidas e plano.

Decisões do M8 (sem migração e sem biblioteca; `src/db/copia.ts`, `src/features/dados/`):
- **O arquivo** é JSON com extensão `.txt`, porque o menu de compartilhar do Android não aceita `.json`. Sai do Dexie: funciona sem sinal e inclui o que está na fila. Com sinal, a tela sincroniza antes (até 8 s). No celular abre o menu de compartilhar; no computador, baixa.
- **Entra:** sexo, nascimento e altura do perfil e as 10 tabelas da pessoa. **Não entra:** a evolução compartilhada pela outra pessoa, rascunhos, propostas não aprovadas e as chaves de compartilhar (numa conta nova, começam desligadas). Sem senha: a tela avisa.
- **Formato:** `formato: 1`. As colunas de cada tabela estão listadas em `COLUNAS`. **Migração que cria coluna precisa incluí-la ali**, com valor padrão (`=`) para os arquivos antigos. O número do formato só muda se um app antigo não conseguir mais ler o arquivo.
- **Conferência:** o arquivo é lido inteiro antes de gravar; tabela faltando, tipo errado ou registro de outro dono recusa tudo. Ao salvar, registro com problema fica fora e é avisado.
- **Restaurar só acrescenta.** Linha que já existe nunca é trocada. Com sinal, compara também com o servidor: o que sumiu só de lá é reenviado na versão do aparelho. A gravação local é uma transação só; o envio usa a fila normal, pai antes do filho, e reenviar não duplica.
- **Cópia de outra conta** só entra em conta vazia, confirmada pelo servidor (celular que ainda não baixou os dados também parece vazio). Todos os ids são trocados por novos, inclusive dentro dos campos livres, para não bater com os da conta antiga. Por isso o cartão do questionário inicial oferece "Tenho uma cópia dos meus dados" antes da primeira resposta.
- **Lembrete:** 30 dias depois do primeiro treino, da última cópia ou da última dispensa. As datas ficam só no aparelho.

---

## 14. Testes do motor

O motor é função pura: entra estado, sai prescrição. Isso permite testar sem interface.

Cenários mínimos em `src/engine/__tests__/`:

1. Iniciante, hipertrofia, 3 dias, sem restrição → meta de volume no piso (o tempo que sobrar pode subir até o meio da faixa, nunca acima do teto), exercícios de nível iniciante, padrões equilibrados, aeróbico no fim de cada treino, dias de peito, ombros e tríceps / pernas completas / costas e bíceps.
2. Intermediário com dor lombar ativa → nenhum exercício com carga axial no programa.
3. Sinal de alerta positivo na triagem → geração bloqueada, tela de avaliação médica.
4. Carga estagnada 4 sessões com RIR no alvo → gatilho A, intervenção 1 (troca de faixa de repetições); em exercício menor que aceita variação, intervenção 0.
5. e1RM caindo 7% com esforço mantido → gatilho B, deload antecipado.
6. Readiness baixa 3 sessões seguidas → redução de volume, sem concluir platô.
7. Academia sem leg press → substituição retorna alternativa de mesmo padrão e músculo.
8. Peso parado 2 semanas em déficit → ajuste de −10% nas calorias, com registro do motivo.
9. Todo foco, com 3 dias ou mais → peito e costas nunca no mesmo dia, nem bíceps e tríceps, fora o dia único de parte de cima da tabela 6.2 (`divisao.test.ts`).
10. Variações → limite por treino, só as leves para quem precisa de cuidado, e série com variação fora da decisão de peso.
11. Fases seguidas → o principal que evolui fica, o que travou sai, os menores e as variações mudam, e a divisão continua valendo.

---

## 15. Fora de escopo (por decisão)

Rede social e feed · integração com relógio · vídeo demonstrativo próprio · diário alimentar com busca de alimentos · cardio estruturado com zonas de frequência cardíaca (o aeróbico do app é por tempo e percepção de esforço) · compartilhamento público de treino.

Nenhum deles é necessário para o objetivo, e cada um traria custo, dependência externa ou obrigação de conteúdo que não se sustenta de graça.
