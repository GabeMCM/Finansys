---
task_id: "TASK-003"
status: "WAITING_APPROVAL"
agent: "frontend-engineer"
skill: "design-craft"
design_direction: "Precision Ledger Editorial — Extensão Etapa 4 (Reservas Financeiras, Saldo Livre e Alerta de Reserva Descoberta)"
related_documents:
  - "docs/product/TASK-003-requirements.md"
  - "docs/architecture/TASK-003-architecture.md"
  - "docs/decisions/TASK-003-adr.md"
  - "docs/ui/TASK-001-design.md"
  - "docs/ui/TASK-002-design.md"
  - ".tasks/active/TASK-003.md"
---

# Proposta de Direção Visual e Arquitetura de Interface — Etapa 4 (Reservas Financeiras)

> **Estado:** Aguardando aprovação explícita do Product Owner (`WAITING_APPROVAL`) antes de iniciar a implementação em `apps/web/src/features/reserves/` e integrações correlatas.

---

## 1. Sumário Executivo e Continuidade Estética

Esta especificação estende o sistema visual **`Precision Ledger Editorial`** definido em [TASK-001-design.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/ui/TASK-001-design.md) e [TASK-002-design.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/ui/TASK-002-design.md) para materializar integralmente a **Etapa 4 — Reservas Financeiras, Alocação por Contexto/Conta, Quatro Saldos e Detector de Reserva Descoberta**:

1. **Nova Tela Principal de Reservas (`ReservesPage.tsx` em `/reserves`):** Gestão de objetivos financeiros com metas opcionais, progresso determinístico, cálculo de aporte mensal sugerido, vinculação opcional a conta financeira (ou alocação global) e fila ágil de confirmação de aportes programados;
2. **Fluxos Transacionais Sem Dupla Contagem:** `ReserveDrawer` (cadastro/edição, moeda herdada, cronograma recorrente), `ReserveContributionDrawer` (aporte virtual vs. transferência bancária atômica), `ReserveRedemptionDrawer` (devolução ao saldo livre vs. utilização direta em despesa real — inclusive pagamento misto), e conclusão/cancelamento seguro com devolução atômica de saldo restante;
3. **Atalho Integrado no Extrato e Visão Geral (`"Pagar utilizando uma reserva"`):** Ação direta em despesas pendentes/atrasadas ([SettleEntryModal](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryActionModals.tsx) e [EntryDetailDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryDetailDrawer.tsx)) abatendo simultaneamente Saldo Bancário, Saldo Reservado e Saldo Comprometido (`PD-05`);
4. **Integração Completa de [FourBalanceStrip.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/FourBalanceStrip.tsx) e [UncoveredReserveBanner.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/UncoveredReserveBanner.tsx):** Consumo real do resumo determinístico dos 4 saldos (`GET /contexts/:contextId/balances-summary` e visão consolidada) e sinalização não-bloqueante em dois níveis (conta vinculada + liquidez do contexto);
5. **Ativação da Navegação `Reservas` na Sidebar do [AppShell.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/layout/AppShell.tsx):** Mantendo ainda ocultos os módulos futuros das Etapas 5 e 6 (`Cartões & Faturas`, `Relatórios & DRE`).

### 1.1. Princípios Estéticos e Cognitivos Específicos da Etapa 4

- **Neutralidade Contábil Visual (`RNF-032`):** Reservas e aportes representam patrimônio destinado e **não** receitas ou despesas no DRE. Portanto:
  - Aportes e saldos acumulados utilizam exclusivamente o registro neutro institucional (`--flow-neutral: #334866` / `--flow-neutral-bg: #edf1f7` e `--accent-primary: #164e63` na barra de progresso);
  - Devoluções ao saldo livre **nunca** recebem verde de receita (`--semantic-income`);
  - Aportes **nunca** recebem vermelho de despesa (`--semantic-expense`).
- **Combate à "Ilusão de Liquidez" com Clareza Contínua:** A faixa horizontal dos Quatro Saldos permanece estruturada em contêiner contínuo dividido por *hairlines* `1px` (evitando cards soltos desconectados), tornando explícita a equação `Saldo Livre = Saldo Bancário − Saldo Reservado − Saldo Comprometido`.
- **Soberania Não-Bloqueante com Orientação Acionável:** Alertas de `Reserva Descoberta` nunca interrompem o fluxo real de pagamentos no caixa, mas aparecem imediatamente com o déficit exato em valor e ações objetivas (`[Fazer transferência de cobertura]` / `[Ver reservas afetadas]`).
- **Diretriz Inegociável de Linguagem 100% Humana (`RF-068` / `RF-070`):** Zero exposição de enums crus (`CONTRIBUTION`, `RETURN_TO_FREE`, `EXPENSE_UTILIZATION`, `REVERSAL`, `UNCOVERED_RESERVE_ACCOUNT`, `UNCOVERED_RESERVE_CONTEXT`, `RESERVE_INSUFFICIENT_BALANCE`, `ACCOUNT_HAS_ACTIVE_RESERVES`), status HTTP (`422`, `404`), identificadores UUID ou nomes de campos técnicos em qualquer tela, toast, banner, tooltip ou trilha de auditoria.

---

## 2. Design System, Tokens e Linguagem Humana

### 2.1. Tokens Aplicados (Sem Novos Hexes Supérfluos)

A Etapa 4 reutiliza integralmente os pares já verificados (contraste WCAG 2.1 AA+ $\ge 5.98:1$) de [tokens.css](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/styles/tokens.css):

| Elemento Visual | Token CSS Utilizado | Propósito Semântico na Etapa 4 |
| :--- | :--- | :--- |
| **Saldo Reservado / Aporte / Meta Global** | `--flow-neutral` (`#334866` / `#8ca8cc`) + `--flow-neutral-bg` (`#edf1f7` / `#19222e`) | Sinaliza destinação patrimonial neutra no DRE |
| **Barra de Progresso da Meta (0–100%)** | Trilha `--bg-surface-active`, preenchimento `--accent-primary` (`#164e63` / `#1b6a85`) | Progresso limpo de `4px` de altura sem gradientes |
| **Meta Atingida (`>= 100%`) / Reserva Concluída** | `--semantic-income` (`#15693f` / `#57c48b`) + `--semantic-income-bg` | Confirmação discreta de objetivo alcançado |
| **Reserva Descoberta (Nível 1 e Nível 2)** | `--semantic-warning` (`#854000` / `#f2b256`) + `--semantic-warning-bg` + borda `3px` `--semantic-warning-accent` | Alerta sóbrio não-bloqueante de cobertura insuficiente |
| **Saldo Livre Negativo** | `--semantic-expense` (`#b42318` / `#f2746b`) com sinal `−` explícito | Destaca quando reservas + compromissos excedem liquidez |

### 2.2. Catálogo de Selos e Rótulos Humanos (`RF-070`)

| Conceito Interno | Rótulo Exibido na UI (PT-BR) | Estilo Visual |
| :--- | :--- | :--- |
| `linkedAccountId === null` | `Global no contexto` | Badge `--flow-neutral-bg` + `--flow-neutral` |
| `linkedAccountId !== null` | `Vinculada · [Nome da Conta]` *(+ `Baixa liquidez` se `isLiquid = false`)* | Badge `--bg-surface-subtle` + ícone `Landmark` `12px` |
| Cobertura Nível 1/2 íntegra | `Coberta` *(ou omitido em estado normal para reduzir ruído)* | Discreto em `--text-muted` quando detalhado |
| Déficit na conta vinculada | `Descoberta na conta (−R$ 450,00)` | `--semantic-warning-bg` + ícone `AlertTriangle` |
| Status `ACTIVE` / `COMPLETED` / `CANCELLED` | `Ativa` · `Concluída` · `Cancelada` | `ToneBadge` (`accent` / `income` / `neutral`) |
| `CONTRIBUTION` *(virtual)* | `Aporte na reserva` | Ícone `ArrowDownLeft` / cor `--flow-neutral` |
| `CONTRIBUTION` *(com `linkedTransferId`)* | `Aporte com transferência` | Ícone `ArrowLeftRight` / cor `--flow-neutral` |
| `RETURN_TO_FREE` | `Devolução ao saldo livre` | Ícone `RotateCcw` / cor `--text-secondary` |
| `EXPENSE_UTILIZATION` | `Utilização em despesa` | Ícone `Receipt` / cor `--text-primary` + link à despesa |
| `REVERSAL` | `Estorno de movimentação` | Badge `--semantic-warning-bg` |

### 2.3. Humanização de Erros, Avisos e Auditoria (`humanizeError.ts` & `AuditLogPage.tsx`)

| Origem Interna | Mensagem / Rótulo em Português Claro (Sem Termos Técnicos) |
| :--- | :--- |
| `RESERVE_INSUFFICIENT_BALANCE` | *"O valor informado supera o saldo acumulado disponível nesta reserva. Ajuste o valor ou verifique as movimentações recentes."* |
| `RESERVE_NON_ZERO_BALANCE` | *"Esta reserva ainda possui saldo acumulado. Devolva o saldo restante ao saldo livre ou utilize-o em uma despesa antes de encerrar."* |
| `RESERVE_IMMUTABLE_STATE` | *"Reservas concluídas ou canceladas ficam protegidas no histórico e não aceitam novas movimentações."* |
| `RESERVE_ACCOUNT_CURRENCY_MISMATCH` | *"Uma reserva vinculada a conta deve utilizar a mesma moeda da conta escolhida. Selecione outra conta ou utilize uma reserva global."* |
| `RESERVE_CONTEXT_MISMATCH` | *"A conta ou despesa selecionada pertence a outro contexto financeiro. Utilize apenas recursos do mesmo contexto desta reserva."* |
| `ACCOUNT_HAS_ACTIVE_RESERVES` | *"Esta conta possui reservas ativas vinculadas a ela. Transfira ou desvincule essas reservas na tela de Reservas antes de arquivar a conta."* |
| `RESERVE_REVERSAL_LINKED_ENTRY` *(aviso)* | *"O estorno devolveu o valor ao saldo da reserva, mas a quitação da despesa vinculada permaneceu ativa no extrato bancário. Estorne a despesa separadamente se o pagamento não ocorreu."* |
| `UNCOVERED_RESERVE_ACCOUNT` *(aviso)* | *"A conta [Nome da Conta] ficou com saldo real abaixo das reservas vinculadas a ela (déficit de [Valor]). Os lançamentos reais continuam liberados."* |
| `UNCOVERED_RESERVE_CONTEXT` *(aviso)* | *"A liquidez disponível em [Contexto] está abaixo do total destinado às reservas líquidas (déficit de [Valor])."* |

- **Auditoria (`/audit`):** Adicionar entidade `financial_reserve` (*"Reserva Financeira"*), `reserve_movement` (*"Movimento de Reserva"*), `reserve_schedule` (*"Cronograma de Reserva"*) e ações traduzidas (*"Reserva financeira criada"*, *"Reserva financeira atualizada"*, *"Reserva concluída"*, *"Reserva cancelada"*, *"Aporte registrado na reserva"*, *"Resgate devolvido ao saldo livre"*, *"Reserva utilizada em despesa"*, *"Movimentação de reserva estornada"*, *"Cronograma de aportes atualizado"*), formatando `accumulatedBalanceMinor`, `targetAmountMinor`, `deficitMinor` e datas civis `dd/mm/aaaa`.

---

## 3. Navegação (`AppShell`), `FourBalanceStrip` e `UncoveredReserveBanner`

### 3.1. Ativação do Item `Reservas` na Sidebar e RBAC (`AppShell.tsx`)

No grupo **`PLANEJAMENTO`** ativado na Etapa 3 (logo abaixo de `Ciclos Anuais` ou em ordem natural: `Recorrências`, `Reservas`, `Ciclos Anuais`, `Compromissos`, `Simulador What-If`), adiciona-se exclusivamente **`Reservas`** (`/reserves`, ícone `PiggyBank` ou `Vault` de `lucide-react`), visível para quem possui `reserve:read` no contexto (todos os perfis padrão `OWNER`, `MANAGER`, `OPERATOR`, `VIEWER` possuem `reserve:read`, enquanto botões de criação/aporte/resgate exigem `reserve:manage`).

- **Continuidade da Decisão 4 (PO):** Itens futuros das Etapas 5 e 6 (`Cartões & Faturas`, `Relatórios & DRE`) permanecem **ocultos** sem badges `"Em breve"`.
- **Navegação Mobile (`< 1024px`):** O item **`Reservas`** passa a constar no grupo `Planejamento` dentro do menu `"Mais"`, preservando os 5 slots fixos da barra inferior (`Resumo`, `Extrato`, `[+]`, `Contas`, `Mais`).

### 3.2. Evolução do `FourBalanceStrip` (`OverviewPage`, `ReservesPage` e `ConsolidatedPage`)

O componente [FourBalanceStrip.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/FourBalanceStrip.tsx) deixa de receber `reservedMinor={0}` hardcoded e passa a consumir diretamente `ContextFourBalancesSummaryDto` (`GET /contexts/:contextId/balances-summary`), mantendo sua estrutura editorial contínua em `hairlines` `1px` sem síndrome do card infinito:

```text
+---------------------------------------------------------------------------------------------------+
| SALDO BANCÁRIO (REAL)    −  SALDO RESERVADO          −  SALDO COMPROMETIDO     =  SALDO LIVRE [i] |
| R$ 5.000,00                 R$ 2.500,00                 R$ 800,00                 R$ 1.700,00     |
| 2 contas ativas · BRL       2 reservas ativas           3 obrigações (fim mês)    Disponível real |
| (Liq.: R$ 4.000 · Invest.: R$ 1.000)                                                               |
+---------------------------------------------------------------------------------------------------+
| [Formula aberta ao clicar em (i)]: Saldo Livre = Saldo Bancário − Saldo Reservado − Comprometido  |
+---------------------------------------------------------------------------------------------------+
```

- **Detalhamento Sutil de Baixa Liquidez (`RF-039`, `PD-01`):** Quando o contexto possuir contas com `isLiquid = false` (`illiquidBankBalanceMinor !== 0`), exibe uma sublinha discreta sob o Saldo Bancário (`"Liquidez imediata: R$ 4.000,00 · Baixa liquidez: R$ 1.000,00"`) sem criar blocos extras.
- **Sinalização de Saldo Livre Negativo:** Se `freeBalanceMinor < 0`, o valor aparece em `--semantic-expense` com sinal explícito (`−R$ 600,00`) e subtexto `"Reservas e compromissos excedem o saldo atual"`.
- **Consolidação Multimoeda (`/consolidated`):** Exibe também o `FourBalanceStrip` consolidado na moeda de visualização (`GET /contexts/consolidated/balances-summary`), preservando transparência no rodapé expansível quando houver moedas distintas componentes.

### 3.3. Posicionamento e Refinamento do `UncoveredReserveBanner`

O banner [UncoveredReserveBanner.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/UncoveredReserveBanner.tsx) é alimentado tanto por `meta.warnings` em tempo real (após cada mutação no Extrato, Contas, Transferências ou Reservas) quanto por `activeWarnings` retornado em `balances-summary`, permanecendo visível no topo de trabalho do `AppShell`, `OverviewPage` e `ReservesPage` enquanto existir déficit:

```text
+---------------------------------------------------------------------------------------------------+
| [!] RESERVA DESCOBERTA   [Déficit de cobertura: -R$ 450,00]                                    [x]|
|     Na conta "Poupança", o saldo atual (R$ 1.550,00) ficou R$ 450,00 abaixo das reservas          |
|     vinculadas (R$ 2.000,00). Seus lançamentos reais continuam liberados normalmente.             |
|     [v Ver detalhes dos 2 níveis (2)]   [Fazer transferência de cobertura]   [Ver reservas]       |
+---------------------------------------------------------------------------------------------------+
```

- **Separação Explícita dos Dois Níveis no Detalhamento (`PD-01`):**
  - **Nível 1 (Conta vinculada):** Lista conta por conta com saldo insuficiente frente às reservas vinculadas a ela (`"Conta 'Poupança': disponível R$ 1.550,00 para R$ 2.000,00 reservados — déficit de R$ 450,00"`), mantendo **zero falso positivo** para investimentos dedicados frente ao contexto.
  - **Nível 2 (Liquidez do contexto):** Lista apenas quando as contas líquidas do contexto forem menores que a soma de reservas globais + reservas vinculadas a contas líquidas (`"Liquidez imediata de 'Finanças Pessoais': R$ 1.900,00 para R$ 2.500,00 dependentes dessa liquidez — déficit de R$ 600,00"`).
- **Ação Direta Sem Atrito:** Clicar em **`[Fazer transferência de cobertura]`** abre o `QuickEntryDrawer` diretamente na aba `Transferência` pré-preenchida com a conta descoberta como **conta de destino** e o valor exato do déficit sugerido!

---

## 4. Tela Principal de Reservas (`ReservesPage.tsx` em `/reserves`)

### 4.1. Arquitetura Visual e Layout Desktop (`1280px+`)

```text
+---------------------------------------------------------------------------------------------------+
| ● Pessoal · BRL · Finanças Pessoais                     [+ Nova Reserva]                          |
+---------------------------------------------------------------------------------------------------+
| [FourBalanceStrip: Bancário R$ 5.000,00 − Reservado R$ 2.500,00 − Comprom. R$ 800,00 = Livre 1.700]|
+---------------------------------------------------------------------------------------------------+
| APORTES PROGRAMADOS DESTE MÊS (Nov/2026) · Sem impacto no DRE nem no Saldo Comprometido           |
|  · Reserva de Emergência (dia 05/11)    R$ 500,00 (Virtual)       [Confirmar agora] [Pular mês]   |
|  · IPTU 2027 (dia 10/11)                R$ 100,00 (CC -> Poupança)[Confirmar agora] [Pular mês]   |
+---------------------------------------------------------------------------------------------------+
| Situação: [Ativas v]  |  Alocação: [Todas v]  |  Buscar... [        ]  | Visão: [Cards] [Tabela]  |
+---------------------------------------------------------------------------------------------------+
| +------------------------------+ +------------------------------+ +------------------------------+ |
| | Reserva de Emergência        | | IPTU 2027                    | | Viagem Europa                | |
| | [Global no contexto]         | | [Vinculada · Poupança] [!]   | | [Global no contexto]         | |
| |                              | |   Déficit na conta: -R$ 200  | |                              | |
| | Acumulado:     R$ 1.500,00   | | Acumulado:     R$ 1.000,00   | | Acumulado:     R$ 2.400,00   | |
| | Meta:         R$ 10.000,00   | | Meta:          R$ 1.200,00   | | Meta:          R$ 6.000,00   | |
| | [====-------------]  15,0%   | | [==============---]  83,3%   | | [=======----------]  40,0%   | |
| | Sem prazo · Sugerido: —      | | Alvo 03/2027 · 4 meses        | | Alvo 12/2027 · 12 meses      | |
| |                              | | Sugerido: R$ 50,00/mês       | | Sugerido: R$ 300,00/mês      | |
| | [+ Aportar] [Resgatar / Usar]| | [+ Aportar] [Resgatar / Usar]| | [+ Aportar] [Resgatar / Usar]| |
| | [Cronograma]      [Detalhes] | | [Cronograma]      [Detalhes] | | [Cronograma]      [Detalhes] |
| +------------------------------+ +------------------------------+ +------------------------------+ |
+---------------------------------------------------------------------------------------------------+
```

### 4.2. Regras de Composição e Densidade

1. **Faixa Compacta de Aportes Programados do Mês (`PD-02`, `PD-04`):**
   - Aparece no topo apenas quando existirem ocorrências programadas abertas para o mês civil corrente (`GET /contexts/:contextId/reserves/scheduled-contributions`).
   - Explicita em subtítulo sereno: *"Aportes programados são metas internas de alocação e não entram no Saldo Comprometido nem geram despesa no DRE."*
   - Ação **`[Confirmar agora]`** executa `confirm-occurrence` em 1 clique (ou abre o drawer já preenchido se precisar escolher conta de origem); **`[Pular mês]`** registra omissão pontual via `skip-occurrence`.
2. **Grid Estrutural Contido (`Cards` vs. `Tabela Densa`):**
   - Por padrão em `Cards`, limita-se a **grid CSS uniforme com bordas `hairlines` `1px` (`--border-hairline`) e fundo `--bg-surface`**, sem elevações pesadas nem excesso de metadados decorativos; cada unidade tem sempre 4 zonas fixas: (1) Título + Badge de alocação/cobertura, (2) Acumulado vs. Meta + Barra `4px` determinística (`progressPercentBps`), (3) Prazo com contagem clara de **dias/meses restantes** (ex.: `"Faltam 120 dias · 31/03/2027"` ou badge `"Prazo atingido"`) + Aporte mensal sugerido, (4) Ações diretas.
   - O alternador **`[Tabela]`** oferece uma `DataLedgerTable` de alta densidade para usuários com muitas metas ou contexto empresarial.
   - Reservas com `status !== "ACTIVE"` (`Concluída` / `Cancelada`) ficam no filtro de situação correspondente, mantendo visual sereno somente leitura (`[Detalhes / Histórico]`).
3. **Sinalização de Permissão (`RF-069`):**
   - Perfis `Operador` e `Visualizador` (com `reserve:read` e sem `reserve:manage`) visualizam integralmente o `FourBalanceStrip`, o banner de cobertura, todos os cards/tabela e o histórico *append-only*, com botões `[+ Nova Reserva]`, `[+ Aportar]`, `[Resgatar / Usar]` e `[Confirmar agora]` ocultos de forma limpa.

---

## 5. Especificação dos Drawers, Modais e Fluxos Transacionais

### 5.1. `ReserveDrawer` — Criação, Edição e Cronograma de Aportes (`RF-036`, `RF-041`)

Largura `480px` em desktop (`Bottom Sheet` em mobile):

1. **Bloco 1 — Identificação e Alocação (`PD-03`):**
   - **Nome da reserva** e **Descrição / Finalidade (opcional)**;
   - **Onde os recursos desta reserva ficam lastreados?** (`role="radiogroup"`):
     - `(o) Reserva global do contexto`: utiliza a liquidez geral das contas líquidas do contexto; libera seleção da moeda da reserva (padrão: moeda do contexto).
     - `( ) Vinculada a uma conta específica`: seletor de contas ativas do contexto (exibindo nome, moeda e sinalizador `Baixa liquidez` quando aplicável). Ao selecionar uma conta, o campo **Moeda da reserva** é **herdado e travado** na moeda da conta com explicação: *"Moeda definida pela conta vinculada para garantir comparação exata de cobertura."*
   - **Aviso ao editar vínculo:** Se estiver editando uma reserva já com saldo acumulado e alterar a conta vinculada, exibe nota informativa avisando que a cobertura da nova conta será recalculada imediatamente.
2. **Bloco 2 — Meta, Prazo e Orientador Mensal:**
   - **Valor-meta (opcional)** e **Data desejada (opcional)**;
   - **Caixa Orientativa em Tempo Real:** Sempre que houver Valor-meta e Data desejada, exibe o **aporte mensal sugerido** calculado com exatidão (`(Meta - Acumulado) / Meses restantes`, ex.: `"Para alcançar R$ 6.000,00 até Dez/2027 faltam 12 meses: aporte sugerido de R$ 300,00/mês."`) com botão 1-clique `[Usar este valor no cronograma]`.
3. **Bloco 3 (Expansível) — Cronograma Recorrente de Aportes (`PD-04`) ou Aporte Inicial:**
   - Na criação: toggle opcional `"Fazer primeiro aporte agora"` (escolhendo `Virtual` ou `Transferência` + valor).
   - Seção `"Programar aportes mensais recorrentes"` (`PUT /reserves/:reserveId/schedule`): Valor planejado, Frequência (`Mensal`, `Quinzenal`, etc. via `recurrence-calendar.ts`), Dia nominal, Data inicial, Modalidade preferencial (`Aporte Virtual` vs `Transferência Bancária`) e Conta sugerida de origem.

### 5.2. `ReserveContributionDrawer` — Aporte na Reserva (`RF-037`)

```text
+-------------------------------------------------------------------+
| Aportar na Reserva: IPTU 2027                                  [x]|
| Saldo atual na reserva: R$ 800,00 · Vinculada à conta: Poupança   |
+-------------------------------------------------------------------+
| Modalidade do aporte:                                             |
| ( ) Aporte Virtual (Alocação Interna)                             |
|     Separa dinheiro que já está na conta vinculada/contexto.      |
|     Não cria transferência bancária nem despesa no DRE.           |
|                                                                   |
| (o) Aporte com Transferência Bancária                             |
|     Transfere dinheiro de outra conta para a Poupança e credita   |
|     esta reserva na mesma operação neutra.                        |
+-------------------------------------------------------------------+
| Conta de origem:  [ Conta Corrente (Saldo: R$ 4.000,00) v ]       |
| Conta de destino: [ Poupança (vinculada à reserva) 🔒 ]           |
| Valor do aporte:  [ R$ 400,00 ]     Data: [ 27/11/2026 ]          |
+-------------------------------------------------------------------+
| Prévia contábil da operação:                                      |
| · Conta Corrente:  R$ 4.000,00 -> R$ 3.600,00                     |
| · Poupança:        R$   800,00 -> R$ 1.200,00                     |
| · Reserva IPTU:    R$   800,00 -> R$ 1.200,00                     |
| · Impacto no DRE:  R$ 0,00 (Aporte neutro, não é despesa)         |
+-------------------------------------------------------------------+
| [Cancelar]                                     [Confirmar Aporte] |
+-------------------------------------------------------------------+
```

- **Proteção Não-Bloqueante (`RF-037.3`):** Se o usuário escolher `Aporte Virtual` em um valor que faça a reserva superar o saldo atual da conta vinculada ou a liquidez do contexto, exibe faixa âmbar discreta: *"Atenção: este aporte deixará a reserva acima da disponibilidade atual por R$ X — você ainda pode registrar e regularizar depois via transferência."*

### 5.3. `ReserveRedemptionDrawer` — Devolução ao Saldo Livre ou Utilização em Despesa (`RF-038`)

Drawer com controle segmentado no topo separando claramente as duas finalidades:

1. **Aba 1 — `Devolver ao Saldo Livre` (`RETURN_TO_FREE`):**
   - Exibe saldo máximo disponível na reserva + atalho **`[Usar saldo total]`**;
   - Validação imediata se `amountMinor > accumulatedBalanceMinor`: *"O valor excede o saldo acumulado disponível de R$ X nesta reserva"* (`Cenário 09`);
   - Caixa informativa neutra: *"Devolver recursos ao Saldo Livre não contabiliza receita no DRE."*
   - Toggle opcional (quando a reserva ou o usuário quiser mover dinheiro de volta entre contas): `"Transferir também este valor para outra conta bancária"` (seleciona Conta Origem -> Conta Destino, executando tudo atomicamente).
2. **Aba 2 — `Utilizar em Despesa Real` (`EXPENSE_UTILIZATION` — Zero Dupla Contagem):**
   - **Seleção da Despesa:** Controle entre:
     - `(o) Quitar despesa já lançada`: select pesquisável listando despesas `Atrasada`, `Pendente`, `Parcialmente realizada` ou `Prevista` do mesmo contexto, exibindo descrição, vencimento e saldo restante;
     - `( ) Criar e quitar nova despesa agora`: descrição, categoria/subcategoria e data de competência.
   - **Suporte Transparente a Pagamento Misto (`ADR-014`):**
     - `Valor resgatado da reserva`: (máximo = saldo da reserva);
     - `Valor total liquidado na conta bancária`: pré-preenchido igual ao valor da reserva (ou ao saldo restante da despesa), editável para valores maiores quando parte vier do Saldo Livre!
     - `Conta financeira de pagamento` + `Data da liquidação`;
     - Se `valorPagoBanco > valorDaReserva`, explicita automaticamente: *"Pagamento misto: R$ 900,00 virão da reserva + R$ 300,00 do saldo livre/conta."*
   - **Quadro de Transparência Anti-Dupla Contagem (`Cenário 04`):**
     - Resume: `Banco: -R$ 1.200,00 · Reserva: -R$ 1.200,00 · Despesa: Realizada (1 única vez no DRE) · Saldo Livre restante: Preservado (sem dupla dedução)`.

### 5.4. `ReserveDetailDrawer` & `ReserveClosingModal` — Extrato *Append-Only*, Estorno e Encerramento Seguro

- **`ReserveDetailDrawer`:**
  - Apresenta cabeçalho com saldo acumulado, cobertura, progressão da meta e **Tabs internas**:
    1. **`Histórico de Movimentações`:** Tabela/lista paginada *append-only* (`GET /reserves/:reserveId/movements`) exibindo data civil, tipo humanizado (`Aporte na reserva`, `Aporte com transferência`, `Devolução ao saldo livre`, `Utilização em despesa`, `Estorno de movimentação`), link clicável para a despesa vinculada (quando houver), valor com sinal neutro e botão **`[Estornar]`** (se não tiver sido estornada e usuário possuir `reserve:manage`).
    2. **`Cronograma & Planejado vs. Realizado` (`RF-041.1`):** Exibe o comparativo anual mês a mês `Aporte Planejado vs. Aporte Realizado` (reutilizando o padrão visual limpo de tabela densa da Etapa 3), além de botões `[Configurar cronograma]` / `[Pausar]`.
  - **Modal de Estorno de Movimentação (`RF-038.4`):** Exige justificativa obrigatória (`reason`). Se a movimentação estornada for `EXPENSE_UTILIZATION`, exibe opção explícita (desmarcada por padrão): `[ ] Estornar também a liquidação bancária da despesa vinculada no extrato`, explicando em português claro o efeito de cada escolha.
- **`ReserveClosingModal` (`Concluir` ou `Cancelar` — `RF-036.3`, `Cenário 09`):**
  - Se saldo acumulado `=== 0`: confirmação direta (exigindo motivo se `Cancelar`).
  - Se saldo acumulado `> 0`: impede encerramento com dinheiro preso e exibe painel de regularização imediata:
    - *"Esta reserva ainda possui **R$ 800,00** acumulados. Para concluir/cancelar sem deixar recursos presos, devolva o saldo restante ao Saldo Livre agora:"*
    - Checkbox/confirmação pré-selecionada `"Devolver R$ 800,00 ao Saldo Livre nesta mesma operação"` (+ opção de transferência bancária caso vinculada a conta de poupança/investimento) ou botão `"Prefiro utilizar em uma despesa antes"`.

---

## 6. Integração `"Pagar utilizando uma reserva"` no Extrato (`PD-05`)

Para resolver o intervalo temporário em que uma despesa já vencida/pendente (`IPTU R$ 1.200,00`) e a reserva criada para ela coexistem abatendo o Saldo Livre (`PD-05` Opção A):

1. **Na [EntryDetailDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryDetailDrawer.tsx) e lista de pendências da [OverviewPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/overview/OverviewPage.tsx):**
   - Para toda despesa aberta (`EXPENSE` em `PLANNED`, `PENDING`, `PARTIALLY_SETTLED`, `OVERDUE`), quando o contexto possuir ao menos uma reserva ativa com saldo `> 0` e o usuário tiver permissões `reserve:manage` + `entry:settle`:
     - Exibir botão secundário claro **`[Pagar utilizando uma reserva]`** ao lado do botão primário `[Liquidar]`, abrindo o fluxo já com a despesa pré-selecionada na aba `Utilizar em Despesa Real`!
2. **Dentro do [SettleEntryModal](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryActionModals.tsx) e do [QuickEntryDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx):**
   - No `SettleEntryModal`: adicionar toggle/seção recolhível discreta abaixo do campo de valor: **`[ ] Utilizar saldo acumulado de uma reserva financeira`** (visível quando existirem reservas ativas com saldo `> 0` no contexto e usuário tiver `reserve:manage`). Ao marcar, exibe dropdown com as reservas disponíveis (ex.: `"IPTU 2027 · Saldo disponível: R$ 1.200,00"`) e o campo `"Valor abatido da reserva"` (preenchido automaticamente com `min(saldoReserva, valorLiquidacao)`), mostrando em linha informativa: *"O pagamento reduzirá o Saldo Bancário, o Saldo Reservado e o Saldo Comprometido de uma só vez, restaurando seu Saldo Livre sem dupla contagem."*
   - No `QuickEntryDrawer` (aba `Despesa` com `"Já pago"` selecionado): oferecer opção discreta equivalente **`[ ] Quitar utilizando uma reserva ativa`**, acionando a operação atômica de criação + liquidação vinculada sem passar pelo fluxo completo da página de Reservas (inclusive no atalho global `N`).
3. **Na Gestão de Contas ([AccountsPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/accounts/AccountsPage.tsx)):**
   - Ao tentar arquivar uma conta que possua reservas ativas vinculadas, caso retorne `ACCOUNT_HAS_ACTIVE_RESERVES`, exibe modal/toast orientativo com link direto `[Ir para Reservas vinculadas]` para desvincular ou concluir antes do arquivamento.

---

## 7. Estados Vazios, Responsividade, Acessibilidade e Motion Design

### 7.1. Estado Vazio Orientativo (`RNF-013`)

| Contexto | Título | Orientação Funcional | CTA Primário |
| :--- | :--- | :--- | :--- |
| **Sem reservas em `[Contexto]`** | *"Nenhuma reserva criada em [Contexto]"* | *"Separe parte do seu saldo bancário para emergência, metas anuais (IPTU, IPVA) ou projetos sem distorcer suas despesas no DRE."* | `[+ Criar primeira reserva]` |
| **Filtro sem resultados** | *"Nenhuma reserva encontrada neste filtro"* | *"Altere a situação ou o vínculo de conta para visualizar outras reservas do contexto."* | `[Limpar filtros]` |
| **Extrato da reserva vazio** | *"Nenhuma movimentação registrada ainda"* | *"Registre o primeiro aporte virtual ou via transferência bancária para iniciar o saldo desta reserva."* | `[+ Fazer primeiro aporte]` |

### 7.2. Responsividade e Acessibilidade (WCAG 2.1 AA+)

- **Desktop (`1280px+`) / Tablet (`768px–1023px`):** Grid de cards estruturais (`3` colunas em desktop wide, `2` em tablet) ou tabela densa com colunas numéricas alinhadas à direita (`tabular-nums`); Drawers laterais (`480px–540px`).
- **Mobile (`360px–480px`):**
  - `FourBalanceStrip` em grade `2x2` compacta com tipografia `18px–20px` preservando alinhamento tabular sem truncar dígitos;
  - Cards de reserva em coluna única com botões de ação agrupados em alvos táteis $\ge 40\text{px}$;
  - Drawers convertidos em `Bottom Sheet` (`max-height: 92dvh`).
- **Acessibilidade Estrita:**
  - Barras de progresso utilizam `role="progressbar"`, `aria-valuenow`, `aria-valuemin={0}`, `aria-valuemax={100}` e `aria-label` descritivo (ex.: `"Progresso da reserva Viagem Europa: 40%"`);
  - Radio groups de modalidade (`Virtual` vs `Transferência`, `Devolução` vs `Utilização em Despesa`) implementam semântica explícita e descrições acessíveis;
  - Transições GPU-only (`transform`, `opacity` em `150ms–220ms`) respeitando `prefers-reduced-motion: reduce`.

---

## 8. Pontos Objetivos para Validação do Product Owner (`WAITING_APPROVAL`)

Solicita-se a aprovação do Product Owner sobre esta especificação antes de iniciar a implementação em `apps/web/src/features/reserves/` e integrações no `OverviewPage` / `Extrato`:

1. **Posição na Navegação (`AppShell`):** Confirmação para posicionar **`Reservas`** dentro do grupo **`PLANEJAMENTO`** (mantendo ocultos os itens futuros das Etapas 5 e 6 — `Cartões & Faturas` e `Relatórios & DRE`)?
2. **Visualização Híbrida (`Cards Contidos` padrão + alternador `Tabela Densa`):** Confirmação do layout padrão em cards estruturados com `hairlines` `1px` (evitando cards soltos e com ação direta de Aportar/Resgatar/Cronograma) mais alternador para tabela densa?
3. **Experiência Dual de `"Pagar utilizando uma reserva"`:** Confirmação de oferecer tanto o atalho direto na `EntryDetailDrawer` / pendências da `Visão Geral` quanto o checkbox opcional dentro do `SettleEntryModal` (com suporte nativo a pagamento misto reserva + saldo livre)?
4. **Fluxo de Encerramento Seguro e Moeda Herdada:** Confirmação do comportamento visual que trava a moeda na conta vinculada (com explicação clara) e exige devolução atômica de saldo restante ao Saldo Livre antes de concluir ou cancelar uma reserva?
