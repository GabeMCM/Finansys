# TASK-018 — Especificação de Requisitos de Produto: Destino Pós-Estorno e Destaque de "Lançamento Extra Não Previsto"

- **ID da Demanda:** TASK-018
- **Natureza:** Melhoria de dois fluxos complementares de controle de **Previsto vs. Realizado** (Backend + Frontend)
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto (`Razão & Gestão`)
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-12-30
- **Responsável:** Product Analyst
- **Frentes Consolidadas neste Documento:**
  - **Frente 1:** Escolha clara e atômica de destino ao **estornar** um lançamento (*Manter em aberto* vs. *Estornar e cancelar / tirar do previsto*).
  - **Frente 2:** Tornar a opção **"Lançamento extra não previsto (não aumentar o Previsto do mês)"** evidente e de fácil acesso no formulário principal de **Novo Lançamento** (sem precisar abrir *"Mais opções"*).
- **Documentos de Referência:**
  - Definição da Demanda: [TASK-018.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-018.md)
  - Continuidade do Projeto: [CURRENT_STATE.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/CURRENT_STATE.md)
  - Requisitos Relacionados: [TASK-017-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-017-requirements.md) (previsões ignoradas e permissões `entry:ignore`) · [TASK-015-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-015-requirements.md) (subcategorias que aceitam múltiplos lançamentos no mês)

---

## 1. Mapeamento de Contexto

### 1.1. Caso Real que Motivou a Demanda
1. **Frente 1 (Estorno):** Uma usuária criou um lançamento manual já pago de **R$ 975,75** (`Alimentação · Alimentação`, perfil `Pais`, `origin_type = MANUAL`). Depois, precisou desfazer a operação e realizou um **estorno** com motivo `"ajustes"`. O sistema devolveu os R$ 975,75 para o saldo da conta bancária (correto), mas deixou o lançamento no estado **`PENDING`** mantendo o valor planejado de **R$ 975,75** — fazendo aparecer um **"Previsto" de R$ 975,75** no mês (e pendência no painel) sem haver recorrência nenhuma.
2. **Frente 2 (Lançamento extra não previsto):** Ao analisar como evitar inflar o **Previsto** do mês com gastos/recebimentos avulsos já pagos, o Product Owner pediu imediatamente: *"deixa essa opção de lançar como extra não previsto mais evidente e de fácil acesso"*.

### 1.2. Problemas de Negócio Centrais
- **Na Frente 1 (Estorno):** Ao desfazer um pagamento ou recebimento, existem duas intenções opostas: (1) corrigir conta/data/valor mantendo o lançamento **em aberto** para pagar/receber novamente; ou (2) cancelar um lançamento avulso que **não existiu ou foi desfeito em definitivo**, sem continuar somando no **Previsto** nem nas **Pendências**. Hoje o sistema força sempre o caminho 1, sem perguntar e sem avisar.
- **Na Frente 2 (Lançamento extra não previsto):** No cenário mais comum do dia a dia (sem previsão em aberto no mês), a opção **"Lançamento extra não previsto (não aumentar o Previsto do mês)"** está escondida dentro do acordeão recolhido `"Mais opções (mês de referência, valor previsto, observações e anexo)"` — cujo rótulo nem menciona *"extra"* ou *"não previsto"*. Além disso, quando há previsão aberta em subcategoria múltipla, ela fica aninhada dentro de um segundo botão de rádio; e quando a subcategoria é única, simplesmente desaparece sem explicar o motivo.
- **Sinergia entre as duas frentes:** A Frente 2 ajuda o usuário a registrar gastos/recebimentos avulsos já realizados **sem poluir o Previsto** desde o primeiro momento; a Frente 1 garante que, se qualquer lançamento (previsto ou extra) for estornado depois, ele possa ser **cancelado de forma limpa e atômica** sem deixar pendência fantasma (mesmo um extra com Previsto `R$ 0,00` ficaria em `PENDING` se a Frente 1 não existisse).

### 1.3. Usuários-Alvo e Personas Beneficiadas
- **Proprietário (`OWNER`) / Gestor Financeiro (`MANAGER`):** corrige estornos em uma única ação clara e registra gastos/recebimentos inesperados sem inflar o orçamento previsto.
- **Operador (`OPERATOR`):** beneficia-se diretamente da **Frente 2** (já possui `entry:create` e `entry:settle`); na **Frente 1**, hoje não possui `entry:reverse` nem `entry:cancel` (ver `PD-04`).
- **Personalizado (`CUSTOM`):** conforme permissões concedidas no perfil financeiro (`entry:create`, `entry:settle`, `entry:reverse`, `entry:cancel`, `entry:ignore`).
- **Visualizador (`VIEWER`):** apenas consulta com clareza visual.

### 1.4. Objetivos da Funcionalidade
1. **(Frente 1)** Permitir escolher o destino pós-estorno no **mesmo passo do estorno** (operação atômica), sugerindo a opção mais provável conforme a origem do lançamento, bloqueando incoerências em estorno parcial e preservando a trilha contábil imutável.
2. **(Frente 2)** Promover **"Lançamento extra não previsto"** para o **primeiro nível** do formulário de Novo Lançamento (sem abrir *"Mais opções"*), com explicação instantânea do efeito (*"Soma apenas no Realizado, sem aumentar o Previsto do mês"*) e transparência quando indisponível.
3. **(Ambas)** Adotar **linguagem 100% humana** em toda a interface, adaptada para despesa (*pagamento*) e receita (*recebimento*), sem jargões técnicos.

---

## 2. Diagnóstico Exato do Fluxo Atual (Código Inspecionado)

> Diagnóstico baseado na inspeção direta do código-fonte atual (backend, banco de dados, contratos e frontend).

### 2.1. Frente 1 — Backend do Fluxo de Estorno

| Aspecto | Comportamento Atual Verificado (Evidências) | Impacto / Lacuna |
| :--- | :--- | :--- |
| **1. Criação manual já paga** | `LedgerService.createEntryInTx` grava `origin_type = 'MANUAL'` e, quando há `immediateSettlement`, define `plannedAmountMinor` igual ao valor informado (exceto `isUnplannedExtra`, que grava `plannedAmountMinor = 0`), depois executa liquidação `FINAL` ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L1338-L1462)). | Não existe marcador diferenciando "manual criado já pago" de "manual criado como previsão e pago depois". Ambos ficam com `origin_type = 'MANUAL'` e `planned_amount_minor > 0`. |
| **2. Contrato e rota de estorno** | `POST /entries/:entryId/reverse` aceita apenas `ledgerMovementId` (opcional), `reason` (`min(3).max(500)`) e `closedCycleOverrideReason` (opcional, `min(5).max(500)`) ([ledger.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L677-L682), [ledger.routes.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/interface/http/ledger.routes.ts#L313-L329)). | Não existe opção para escolher o destino pós-estorno em operação atômica. |
| **3. Regra fixa de status após estorno** | `LedgerService.reverseEntryInTx` cria o movimento inverso `REVERSAL` com data de hoje (`today`), marca `reversedByMovementId` no movimento original, recalcula `nextSettled` (em BigInt, na moeda do lançamento) e **força `nextStatus`** ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2241-L2245)):<br>• `nextSettled === 0n` → **sempre `PENDING`**<br>• `nextSettled >= plannedAmountMinor` → `SETTLED`<br>• caso contrário → `PARTIALLY_SETTLED`. | **Causa direta do incidente de R$ 975,75:** mesmo sendo `MANUAL` sem recorrência, `planned_amount_minor` continua `97575` e o status volta sempre para `PENDING`, reaparecendo em **Previsto**, **Pendências**, **Saldo Comprometido**, **Fluxo de Caixa**, **DRE**, **Alertas** e ocupando o slot mensal de subcategoria única. |
| **4. Estorno total vs. parcial** | Se `ledgerMovementId` não for enviado, estorna **apenas a liquidação ativa mais recente** (`orderBy(desc(createdAt)).limit(1)`) ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2144-L2168)). Se restarem outras liquidações ativas, `nextSettled > 0n`. | `FinancialEntryDto` **não informa ao frontend** quantas liquidações ativas existem ([ledger.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L389-L441)), impedindo a tela de antecipar antes da confirmação se o estorno zerará o valor pago. |
| **5. Trilha contábil imutável (por que excluir fisicamente é vedado)** | • `trg_ledger_movements_immutable` **bloqueia `DELETE`** e permite apenas preencher `reversed_by_movement_id` uma única vez (`NULL → UUID`) ([0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L451-L490)).<br>• `trg_audit_logs_immutable` bloqueia alteração/exclusão de auditoria ([0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L447-L449)).<br>• FK `ledger_movements.financial_entry_id` não tem cascata ([0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L383-L384)).<br>• `LedgerService.deleteEntry` recusa excluir lançamento com liquidações ou movimentações bancárias/reserva (`RESOURCE_HAS_MOVEMENTS`) ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2802-L2819)). | Mesmo após estorno total (`settledAmountMinor = 0`), existem **ao menos 2 movimentações imutáveis** (`ENTRY_SETTLEMENT` e `REVERSAL`). Logo, **excluir fisicamente é vedado** para proteger extrato, conciliação e auditoria. |
| **6. Permissões (RBAC) alinhadas à `TASK-017`** | Em [permissions.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/permissions.ts#L73-L145) e [0012_task017_ignored_entry_status.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0012_task017_ignored_entry_status.sql#L40-L60):<br>• `OWNER` e `MANAGER`: possuem `entry:reverse`, `entry:cancel` e `entry:ignore`.<br>• `OPERATOR`: possui `entry:ignore`, mas **NÃO possui** `entry:reverse` nem `entry:cancel`.<br>• `VIEWER`: somente leitura. `CUSTOM`: conforme concessão por perfil. | `OWNER` e `MANAGER` já têm permissão para estornar e cancelar/ignorar. Diferença ocorre apenas em `CUSTOM` (ex.: `entry:reverse` sem `entry:cancel`/`entry:ignore`) e `OPERATOR` (sem estorno). |
| **7. Proteção de ano encerrado** | `reverseEntryInTx` valida `closedCycleGuard.assertPeriodWritable` pela `competenceDate` (exigindo `cycle:override_closed` e motivo ≥ 5 chars) ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2128-L2142)). | Mantida em validação única para toda a operação atômica. |
| **8. Comportamento por origem** | • `MANUAL`: permite `CANCELLED` e `IGNORED` quando `settledAmountMinor = 0`.<br>• `RECURRENCE`: `CANCELLED` e `IGNORED` **impedem** recriação automática (`entries_rec_idemp_uq` sem filtro de status).<br>• `COMMITMENT`: `ignoreEntryInTx` **bloqueia** `IGNORED` em parcelas ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2483-L2490)); `cancelEntry` **não** bloqueia ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2339-L2421)).<br>• `RECONCILIATION`: ajuste de conciliação em `financial_entries`.<br>• **Cartão de crédito** ([credit.routes.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/credit/interface/http/credit.routes.ts#L412-L423)) e **Transferências** ([ledger.routes.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/interface/http/ledger.routes.ts#L526-L545)): fluxos independentes, fora do escopo. | Em `COMMITMENT`, cancelar parcela individual exige alerta sobre contrato externo (e `IGNORED` segue vedado). |
| **9. Reservas e indexação** | • `ReserveService` chama `reverseEntryInTx` diretamente quando `alsoReverseLinkedEntry = true` ([reserve-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/reserve-service.ts#L1916-L1926)). Estornar pelo menu **Lançamentos** não estorna nem alerta sobre `reserve_movements.linked_entry_id`.<br>• Em receita (`INCOME`) base de despesa percentual (`PERCENTAGE_OF_REVENUE`), cancelar/ignorar zera a contribuição (`0n`) e recalcula dependentes; em despesa indexada, `resolveExpenseReverseInTx` ([revenue-indexation-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/revenue-indexation-service.ts#L1150-L1224)) só recalcula/auto-resolve divergências quando o status volta para `PENDING`/`PLANNED`. | Manter compatibilidade com `ReserveService` (padrão `KEEP_OPEN`) e avisar fora de Reservas; tratar divergências abertas de despesa indexada também quando encerrada no estorno. |
| **10. Consistência de `IGNORED` e observações adicionais** | • Constraint `financial_entries_ignored_consistency_chk` ([0013_task017_ignored_previous_status_required.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0013_task017_ignored_previous_status_required.sql#L6-L26)) exige `status_before_ignore IN ('PLANNED', 'PENDING')`, `settled_amount_minor = 0`, `ignored_at` e `ignored_by_user_id`.<br>• `reverseEntryInTx` **não limpa** `lastSettlementDate` ao zerar o valor pago ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2247-L2258)).<br>• `reverseEntryInTx` também não reabre `financial_commitments.status` de `SETTLED` para `ACTIVE`. | Se `PD-01` incluir `IGNORED`, respeitar a constraint `0013`. Limpeza de `lastSettlementDate` recomendada em `PD-05`. Reabertura de compromisso registrada como dívida técnica pré-existente fora do escopo. |
| **11. `CANCELLED` vs. `IGNORED`** | Ambos zeram impacto em `Previsto` (`getPlannedVsActualReport`), `Saldo Comprometido`/`Saldo Livre`, `Fluxo de Caixa`, `DRE`, `Alertas` e liberam subcategoria única.<br>• `CANCELLED`: definitivo (irreversível), exige `entry:cancel`, visível riscado em *"Todas (exceto ignoradas)"* e filtro *"Cancelado"*.<br>• `IGNORED`: reversível (`Restaurar`), exige `entry:ignore`, oculto por padrão em Lançamentos com contador (`ignoredSummary`), vedado para `COMMITMENT`. | Fundamenta `PD-01`. |

### 2.2. Frente 1 — Frontend do Fluxo de Estorno

| Tela / Componente | Comportamento Atual (Evidências) | Problema de Usabilidade |
| :--- | :--- | :--- |
| **`LedgerPage.tsx`** | Botão de estorno na linha (`RotateCcw`, [LedgerPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/LedgerPage.tsx#L734-L744)) e alternativa no `SafeDeleteConfirmModal` ([1672–1680](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/LedgerPage.tsx#L1672-L1680)) abrem `ReasonActionModal` genérico ([1706–1730](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/LedgerPage.tsx#L1706-L1730)). | Não avisa que o lançamento volta para **Pendente/Previsto**. Sempre usa *"Desfazer pagamento"* mesmo em receitas. |
| **`EntryDetailDrawer.tsx`** | Exibe *"Desfazer pagamento (Estorno)"* ([EntryDetailDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryDetailDrawer.tsx#L200-L343)). | Obriga duas etapas separadas (estornar e depois reabrir para cancelar); texto *"pagamento"* mesmo em receitas. |
| **`QuickEntryDrawer.tsx`** | Ações inline e `SafeDeleteConfirmModal` inline abrem o mesmo `ReasonActionModal` genérico ([QuickEntryDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L3899-L3961)). | Mesma lacuna da tela de Lançamentos. |
| **`EntryActionModals.tsx`** | `ReasonActionModal` exige `"Justificativa auditável"` ([EntryActionModals.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryActionModals.tsx#L709-L849)). | Linguagem técnica e ausência de seletor de destino pós-estorno. |
| **`OverviewPage.tsx`** | Não tem botão de estorno direto, mas **sofre o efeito colateral**: o lançamento em `PENDING` volta para *"Pendências e vencimentos do mês"* e soma no **Previsto** (`plannedVsActual`, [OverviewPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/overview/OverviewPage.tsx#L136-L195)). | Refletirá automaticamente o desaparecimento do "Previsto" quando o usuário cancelar/ignorar no estorno. |

### 2.3. Frente 2 — Diagnóstico da Opção `isUnplannedExtra` ("Lançamento extra não previsto")

| Aspecto | Comportamento Atual Verificado (Evidências) | Problema de Descoberta / Regra |
| :--- | :--- | :--- |
| **1. Sem previsão em aberto no mês *(cenário mais frequente)*** | O checkbox `"Lançamento extra não previsto (não aumentar o Previsto do mês)"` está **escondido dentro do acordeão recolhido** `"Mais opções (mês de referência, valor previsto, observações e anexo)"` (`showMoreOptions = false` por padrão, [QuickEntryDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L182), [3249–3336](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L3249-L3336)). | Quase ninguém descobre a opção: o título de `"Mais opções"` sequer cita *"extra"* ou *"não previsto"*. |
| **2. Com previsão em aberto no mês (`sortedPendingMatches.length > 0`)** | • Na **categoria raiz (sem subcategoria)**: aparece como opção de rádio `"É um lançamento extra (não dar baixa na previsão)"` ([QuickEntryDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L2659-L2680)).<br>• Em **subcategoria múltipla (`allowMultipleMonthlyEntries = true`)**: aparece **escondido dentro** do rádio `"Registrar novo lançamento complementar neste mês"` — o checkbox só surge após selecionar esse rádio ([QuickEntryDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L2609-L2655)). | Mesmo com previsão aberta, em subcategoria múltipla exige descobrir um segundo nível de clique para não aumentar o Previsto. |
| **3. Restrições de contrato e backend (`isUnplannedExtra`)** | • **Exige liquidação imediata** (`Sim, já paguei` / `Sim, já recebi`): tanto em [ledger.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L489-L497) quanto em [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L1252-L1258). Quando `settledNow = false` (*"Ainda vou pagar/receber"*), não aparece.<br>• **Despesa e Receita:** ambas são permitidas (sem restrição de `entryKind`).<br>• **Despesa percentual indexada (`PERCENTAGE_OF_REVENUE`):** proibida ([ledger.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L498-L505), [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L1259-L1264)).<br>• **Combinação com `matchPendingEntryId`:** proibida ([ledger.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L481-L488)).<br>• **Efeito no banco:** grava `plannedAmountMinor = 0n`, `status = 'PENDING'` e liquida como `FINAL` (`SETTLED`, com `Previsto = 0` e `Realizado = valor`). | Regras coerentes, exceto pela falta de clareza visual quando a opção não pode ser usada. |
| **4. Restrição em subcategoria única (`allowMultipleMonthlyEntries = false`)** | `QuickEntryDrawer.tsx:1318-1323` só libera `isMultipleAllowedForSelection` quando não há subcategoria (`Geral`) ou quando `allowMultipleMonthlyEntries = true`. O backend ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L1290-L1301)) e `ReserveService` ([reserve-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/reserve-service.ts#L1708-L1719)) **recusam** `isUnplannedExtra = true` em qualquer subcategoria única (`SUBCATEGORY_MONTHLY_ENTRY_EXISTS`) — **mesmo que ainda não exista outro lançamento naquele mês!** | Hoje a opção **desaparece em silêncio** quando o usuário escolhe uma subcategoria única, sem explicar o motivo nem apontar que basta usar a categoria raiz ou habilitar múltiplos lançamentos. Ver `PD-07`. |
| **5. Interação com "Valor previsto original"** | Em `QuickEntryDrawer.tsx:3338-3349`, o campo opcional `"Valor previsto original"` some quando `unplannedExtraWithoutMatch` está marcado (mas fica lá dentro de *"Mais opções"*). | Se a opção subir para o primeiro nível, esse comportamento precisa continuar sincronizado com `"Mais opções"`, deixando claro que ao marcar *"extra não previsto"* o Previsto fica `R$ 0,00`. |

---

## 3. Decisões de Produto Pendentes para o Product Owner (`PD`)

Antes de iniciar a arquitetura técnica (`ARCHITECTURE`), o PO precisa confirmar ou ajustar as decisões abaixo (5 da Frente 1 + 2 da Frente 2).

### Frente 1 — Destino Pós-Estorno

#### `PD-01` — O que acontece ao escolher "não manter em aberto" após o estorno?
- **Por que excluir fisicamente NÃO é uma opção viável:** Um lançamento pago ou recebido movimentou dinheiro real no extrato bancário. Após o estorno, existem **dois registros imutáveis** no banco (a movimentação original e o estorno inverso), protegidos por trava que **proíbe apagar movimentações e logs de auditoria**. Excluir fisicamente quebraria a conciliação, a rastreabilidade e deixaria o saldo devolvido sem explicação na trilha contábil.
- **Opções válidas:**
  - **Opção A — Estornar e cancelar (`CANCELLED`) *(Recomendada)*:** devolve/retira o dinheiro na conta, zera imediatamente **Previsto**, **Pendências**, **Saldo Comprometido**, **Fluxo de Caixa** e **DRE**, libera a subcategoria do mês e guarda no histórico como **Cancelado** com o motivo informado (definitivo, sem reabrir por engano).
  - **Opção B — Estornar e ignorar (`IGNORED`):** também zera o impacto financeiro e oculta por padrão em Lançamentos (mostrando no contador de *ignoradas*), permitindo **restaurar depois**. *Desvantagem:* mistura *"previsão que nunca foi paga"* com *"pagamento real que foi estornado"*, e `IGNORED` é vedado para parcelas de `COMMITMENT`.
  - **Opção C — Oferecer as 3 opções (*Manter em aberto* / *Ignorar* / *Cancelar*):** máxima flexibilidade, porém modal mais pesado no dia a dia.
- **Recomendação:** **Opção A (*Estornar e cancelar*)**.

#### `PD-02` — Qual opção já vem pré-selecionada conforme a origem do lançamento?
- **Opção A — Padrão inteligente por origem *(Recomendada)*:**
  - `MANUAL` e `RECONCILIATION`: pré-seleciona ***"Estornar e cancelar (tirar do previsto)"***. *(Resolve o caso de R$ 975,75. Nota: hoje o sistema não diferencia no banco um `MANUAL` que nasceu já pago de um `MANUAL` criado antes como previsão; tratar todo `MANUAL` assim no MVP evita o erro mais frequente.)*
  - `RECURRENCE` e `COMMITMENT`: pré-seleciona ***"Estornar e manter em aberto para pagar/receber novamente"***. Em `RECURRENCE`, trocar para cancelar afeta **somente aquele mês**. Em `COMMITMENT`, exibe alerta de que não renegocia o contrato externo com o credor.
- **Opção B — Sempre pré-selecionar "Manter em aberto".**
- **Opção C — Nenhuma pré-selecionada (exigir clique manual em toda operação).**
- **Recomendação:** **Opção A**.

#### `PD-03` — Comportamento em estorno parcial (quando ainda resta valor pago/recebido > 0)
- **Fato de integridade:** O sistema proíbe cancelar ou ignorar lançamento com valor pago/recebido maior que zero (`settledAmountMinor > 0`).
- **Opção A — Estorno de 1 pagamento por vez; enquanto restar valor pago > 0, mantém apenas "Parcialmente pago/recebido" *(Recomendada para o MVP)*:** desabilita a opção de cancelar explicando quanto ainda resta pago/recebido.
- **Opção B — Incluir botão "Estornar todos os pagamentos de uma vez e cancelar":** mais conveniente em pagamentos fatiados manualmente, mas amplia consideravelmente o escopo técnico.
- **Recomendação:** **Opção A**.

#### `PD-04` — Permissões para estornar e cancelar (ou ignorar)
- **Fato verificado (`TASK-017`):** `OWNER` e `MANAGER` já têm `entry:reverse`, `entry:cancel` e `entry:ignore`. `OPERATOR` tem `entry:ignore`, mas **não** tem `entry:reverse` nem `entry:cancel`. `VIEWER` não tem nenhuma.
- **Opção A — Manter exatamente a matriz da `TASK-017` *(Recomendada)*:** `OWNER`/`MANAGER` usam tudo; `OPERATOR` continua sem estornar; `CUSTOM` com `entry:reverse` sem `entry:cancel` vê apenas *Manter em aberto* com aviso discreto.
- **Opção B — Liberar estorno + cancelamento para `OPERATOR`:** *risco de conflito de interesse* (desfazer movimentação bancária sem revisão do gestor); exige aprovação expressa.
- **Recomendação:** **Opção A**.

#### `PD-05` — Reservas vinculadas, textos de receita e limpeza de data
- **Pergunta:** Confirmar (1) aviso claro ao estornar pelo menu *Lançamentos* uma despesa paga com uso de reserva (mantendo `KEEP_OPEN` no fluxo vindo de dentro de *Reservas*); (2) adaptar *"Desfazer pagamento"* para **"Desfazer recebimento"** em receitas (`INCOME`); e (3) limpar a data exibida de último pagamento/recebimento (`lastSettlementDate`) quando o estorno zerar o valor pago.
- **Recomendação:** **Sim para todos.**

### Frente 2 — Destaque de "Lançamento extra não previsto"

#### `PD-06` — Onde e como destacar "Lançamento extra não previsto" no Novo Lançamento?
- **Opção A — Opção visível em primeiro nível no bloco *"Sim, já paguei / Sim, já recebi"*, logo abaixo dos dados de pagamento *(Recomendada)*:**
  - Sai completamente de dentro de *"Mais opções"* e aparece sempre à vista quando o lançamento está sendo registrado como já pago/recebido (`settledNow = true`, fora de despesa percentual indexada).
  - Rótulo curto e humano (**"Lançamento extra não previsto"**) com explicação direta logo abaixo: **"Soma apenas no Realizado, sem aumentar o Previsto do mês."**
  - Quando houver previsão em aberto no mês e o usuário escolher criar um novo lançamento complementar (em vez de dar baixa na previsão), essa opção também fica imediatamente visível no primeiro nível do cartão (sem exigir um clique escondido).
  - Mantém o formulário compacto em desktop e celular.
- **Opção B — Transformar *"Já foi pago?"* em 3 abas no topo (*"Pago (previsto)"* / *"Pago extra (não previsto)"* / *"Ainda vou pagar"*):**
  - Máxima visibilidade em 1 clique, porém pode apertar o layout no celular e confundir quem ainda está decidindo se o valor era previsto ou não.
- **Recomendação:** **Opção A**.

#### `PD-07` — O que mostrar quando a subcategoria tem limite de 1 lançamento por mês?
- **Contexto real verificado:** Hoje o backend bloqueia `isUnplannedExtra` em qualquer subcategoria única (`allowMultipleMonthlyEntries = false`) — **mesmo quando ainda não existe nenhum lançamento naquele mês**.
- **Opção A — Manter a regra atual do backend, mas parar de esconder a opção em silêncio *(Recomendada)*:**
  - Quando a subcategoria escolhida for única, mostrar a opção desabilitada com explicação simples: *"Para lançar como extra sem aumentar o Previsto, use a categoria geral (sem subcategoria) ou permita vários lançamentos nesta subcategoria."*
  - Preserva integralmente as regras já aprovadas na `TASK-012` / `TASK-015` e evita frustração de quem procura a opção e não a encontra.
- **Opção B — Liberar "Lançamento extra não previsto" também em subcategoria única *quando o mês estiver livre*:**
  - Muda a regra de negócio no backend (hoje bloqueada em `LedgerService` e `ReserveService`). Resolve o caso de um imprevisto único dentro de uma subcategoria específica (ex.: *Saúde · Emergência*), mantendo o limite de 1 lançamento por mês.
- **Recomendação:** **Opção A** para menor risco e entrega rápida *(ou **Opção B** se o PO quiser permitir um único gasto imprevisto em subcategoria única sem precisar mudar a categoria para Geral)*.

---

## 4. Regras de Negócio e Matriz de Autorização / Recuperação (`RN`)

> *As regras abaixo assumem as opções recomendadas (`PD-01 = A`, `PD-02 = A`, `PD-03 = A`, `PD-04 = A`, `PD-05 = Sim`, `PD-06 = A`, `PD-07 = A`) e serão ajustadas automaticamente se o PO escolher outra alternativa.*

### Frente 1 — Estorno com Escolha de Destino

| ID | Ator | Contexto / Empresa | Recurso | Estado Atual | Ação | Resultado Esperado | Recusa / Exceção & Recuperação |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`RN-01`** | `OWNER`, `MANAGER` ou `CUSTOM` com `entry:reverse` | Mesmo tenant e perfil ativo | Lançamento (`INCOME` ou `EXPENSE`) com liquidação ativa | `SETTLED` ou `PARTIALLY_SETTLED` | **Estornar e manter em aberto** (`KEEP_OPEN`) | Cria movimento bancário inverso (`REVERSAL`), recalcula total pago/recebido. Se zerar → `PENDING` (ou `OVERDUE` se vencido). Se restar valor → `PARTIALLY_SETTLED` (ou `SETTLED` se ≥ previsto). Mantém `plannedAmountMinor` e auditoria (`ENTRY_REVERSED`). | **403** se sem `entry:reverse`; **404** se outro tenant; **422** se sem liquidação ativa. |
| **`RN-02`** | `OWNER`, `MANAGER` ou `CUSTOM` com `entry:reverse` **e** `entry:cancel` `[PD-01, PD-04]` | Mesmo tenant e perfil ativo | Lançamento cuja liquidação será **totalmente zerada** por este estorno | `SETTLED` ou `PARTIALLY_SETTLED` (1 liquidação ativa restante) | **Estornar e cancelar** (`CANCEL`) | **Transação atômica única:** cria `REVERSAL`, zera `settledAmountMinor`, marca como `CANCELLED`, grava `cancelledAt`, `cancelledByUserId` e `cancellationReason` (= motivo informado), registra auditoria (`ENTRY_REVERSED` + `ENTRY_CANCELLED`), remove imediatamente do **Previsto**, **Pendências**, **Saldo Comprometido**, **Fluxo de Caixa**, **DRE**, **Alertas** e libera o slot mensal de subcategoria única. | Em qualquer falha ou concorrência, **nada é gravado** (nem o estorno bancário). |
| **`RN-03`** | Qualquer ator | Mesmo perfil | Lançamento com **múltiplas liquidações ativas** `[PD-03]` | `settledAmountMinor` após estorno `> 0` | Tentar **Estornar e cancelar** | **Recusado integralmente.** | Mensagem humana: *"Este lançamento ainda terá R$ X,XX pagos/recebidos após este estorno. Escolha 'Manter em aberto' ou estorne os demais pagamentos antes."* Opção desabilitada na UI. |
| **`RN-04`** | `OPERATOR`, `VIEWER` ou `CUSTOM` sem `entry:cancel` `[PD-04]` | Mesmo perfil | Lançamento pago/recebido | `SETTLED` ou `PARTIALLY_SETTLED` | Tentar **Estornar e cancelar** | **403** em chamada direta à API. | `OPERATOR`/`VIEWER` não veem estorno; `CUSTOM` sem `entry:cancel` vê apenas *Manter em aberto*. |
| **`RN-05`** | Usuário autorizado | Mesmo perfil | Lançamento em **ano encerrado** | `SETTLED` ou `PARTIALLY_SETTLED` | Qualquer estorno | Exige `cycle:override_closed` e motivo de alteração de ano encerrado (mín. 5 chars) em validação única. | **403/422**; UI abre campo de motivo sem perder o texto digitado. |
| **`RN-06`** | Usuário autorizado | Mesmo perfil | Ocorrência de **recorrência** (`RECURRENCE`) | Estorno total | **Estornar e cancelar** | Cancela **apenas aquele mês**; regra continua `ACTIVE` e reconciliação **não recria** a ocorrência. | Texto de apoio: *"Cancela apenas MM/AAAA; os próximos meses continuam normalmente."* |
| **`RN-07`** | Usuário autorizado | Mesmo perfil | Parcela de **compromisso** (`COMMITMENT`) | Estorno total | **Estornar e cancelar** | Permitido com alerta explícito de que não renegocia o contrato externo. (`IGNORED` segue bloqueado em `COMMITMENT` se `PD-01` incluir `IGNORED`). | Padrão pré-selecionado sempre *Manter em aberto* `[PD-02]`. |
| **`RN-08`** | Usuário autorizado | Mesmo perfil | **Receita** base de despesa percentual | Estorno total | **Estornar e cancelar** | Contribuição cai para `0n`; despesas percentuais abertas são recalculadas (e pagas geram alerta de divergência). | Aviso na UI antes da confirmação. |
| **`RN-09`** | Usuário autorizado | Mesmo perfil | **Despesa percentual** (`PERCENTAGE_OF_REVENUE`) | Estorno total | **Estornar e cancelar** vs. *Manter em aberto* | Se *Manter em aberto*: recalcula valor e auto-resolve divergências (comportamento atual). Se *Cancelar*: mantém encerrada e auto-resolve divergências abertas para evitar alerta órfão. | Sem erro ao usuário. |
| **`RN-10`** | Qualquer ator | Mesmo perfil | Lançamento com movimentação bancária (mesmo estornado) | `PENDING` ou `CANCELLED` | Tentar **excluir fisicamente** (`DELETE`) | **Sempre recusado** (`trg_ledger_movements_immutable`). | Orientação humana para manter como *Cancelado*. |
| **`RN-11`** | Usuário autorizado | Mesmo perfil | Despesa paga com **reserva financeira** | `SETTLED` ou `PARTIALLY_SETTLED` | Estornar fora de *Reservas* `[PD-05]` | Estorna no razão bancário sem alterar reserva silenciosamente; exibe aviso orientando revisar a utilização na tela de *Reservas*. | Fluxo vindo de dentro de *Reservas* preserva padrão `KEEP_OPEN`. |

### Frente 2 — Lançamento Extra Não Previsto

| ID | Ator | Contexto / Empresa | Recurso | Estado / Modo no Formulário | Ação | Resultado Esperado | Recusa / Exceção & Recuperação |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`RN-12`** | `OWNER`, `MANAGER`, `OPERATOR` ou `CUSTOM` com `entry:create` + `entry:settle` | Mesmo tenant e perfil ativo | Novo lançamento (`EXPENSE` ou `INCOME`) com **valor fixo** | **`Sim, já paguei / já recebi`** + categoria raiz (*Geral*) ou subcategoria múltipla | Marcar **"Lançamento extra não previsto"** | Opção visível em primeiro nível `[PD-06]`; ao salvar, grava com **Previsto = R$ 0,00** e **Realizado = valor informado**, somando **apenas no Realizado** sem aumentar o Previsto do mês. | Se não tiver `entry:settle`, não permite criar já pago (regra atual mantida). |
| **`RN-13`** | Qualquer ator | Mesmo perfil | Novo lançamento | **`Ainda vou pagar / receber`** (`settledNow = false`) | Usar opção de extra não previsto | Opção **não aplicável** (pois obrigação/receita futura é por definição uma previsão). | Se o usuário marcou *extra* e depois trocou para *"Ainda vou pagar/receber"*, desmarca automaticamente com aviso discreto (*"Extra não previsto vale só para pagamentos/recebimentos já feitos"*). |
| **`RN-14`** | Qualquer ator | Mesmo perfil | Novo lançamento | **Despesa percentual indexada** (`PERCENTAGE_OF_REVENUE`) | Usar opção de extra não previsto | Opção **não aplicável** e recusada pelo backend (regra atual). | Oculta ou explicada com texto simples (*"Indisponível para despesa calculada por % da receita"*). |
| **`RN-15`** | Qualquer ator | Mesmo perfil | Novo lançamento | **Subcategoria única no mês** (`allowMultipleMonthlyEntries = false`) `[PD-07]` | Usar opção de extra não previsto | Em `PD-07 = A`: backend segue recusando (`SUBCATEGORY_MONTHLY_ENTRY_EXISTS`); UI mantém opção **desabilitada com explicação clara** e orienta mudar para categoria geral ou permitir múltiplos lançamentos na subcategoria. | Se `PD-07 = B` for aprovada pelo PO, liberar quando não houver outro lançamento ativo naquele mês. |

### Conflitos de Interesse, Prazos e Recuperação
- **Conflito de interesse (Frente 1):** estornar e cancelar remove obrigação pendente e devolve saldo; por isso exige simultaneamente `entry:reverse` e `entry:cancel`, mantendo `OPERATOR` sem acesso e gravando tudo em auditoria imutável.
- **Recuperação (Frente 1):** em caso de cancelamento acidental no estorno, o histórico bancário e o motivo ficam intactos; basta criar um novo lançamento (subcategoria mensal já liberada) — ou, se o PO preferir permitir *"Restaurar"*, optar por **B ou C em `PD-01`**.
- **Concorrência (Frente 1):** trava de linha durante a transação impede que alguém liquide e outro estorne + cancele simultaneamente deixando `CANCELLED` com valor pago `> 0`.
- **Prazos:** não há prazo automático de expiração; a trava temporal é o **ano encerrado** (`closedCycleGuard`).

---

## 5. Requisitos Funcionais (`RF`)

### 5.1. Frente 1 — Backend e Regras de Estorno

- **`RF-001` — Escolha Atômica de Destino no Estorno:** Aceitar destino explícito (`manter em aberto` ou `cancelar` — e `ignorar` se aprovado em `PD-01`) executando o movimento inverso bancário e a mudança de status na **mesma transação atômica**. Chamadas legadas sem destino mantêm o padrão seguro `manter em aberto`.
- **`RF-002` — Informação de Liquidações Ativas:** Permitir que a interface saiba, antes da confirmação, se o estorno zerará totalmente o valor pago/recebido (estorno total) ou se ainda restará valor pago/recebido (estorno parcial, com valor remanescente).
- **`RF-003` — Validação em Estorno Parcial:** Recusar no backend (e desabilitar na interface) cancelar/ignorar quando o valor liquidado restante após o estorno selecionado for `> 0`, retornando explicação humana (`RN-03`).
- **`RF-004` — Validação Combinada de Permissões e Ano Encerrado:** `manter em aberto` exige `entry:reverse`; `cancelar` exige `entry:reverse` + `entry:cancel`; `ignorar` (se aprovado) exige `entry:reverse` + `entry:ignore`. Ano encerrado exige `cycle:override_closed` e motivo ≥ 5 caracteres em validação única.
- **`RF-005` — Preservação de Trilha Contábil e Auditoria:** Registrar `REVERSAL` normalmente no extrato, gravar o motivo no estorno e no cancelamento (ou ignorar), registrar ambos na auditoria vinculados à mesma ação e manter proibida a exclusão física.
- **`RF-006` — Impacto Imediato nos Indicadores e Regras:** Saldo bancário atualizado; `Previsto`, `Pendências`/`Atrasadas`, `Saldo Comprometido`, `Saldo Livre`, `Fluxo de Caixa`, `DRE`, `Alertas` e `Ciclos Anuais` com impacto `0`; slot de subcategoria única liberado; recorrências encerram apenas o mês sem recriação; despesas indexadas tratadas conforme `RN-08`/`RN-09`; `lastSettlementDate` limpo ao zerar o valor pago `[PD-05]`.
- **`RF-007` — Aviso sobre Reserva Financeira Vinculada `[PD-05]`:** Ao estornar fora da tela de Reservas um lançamento com utilização de reserva vinculada, sinalizar claramente que a reserva não foi alterada automaticamente e orientar revisá-la em *Reservas*.

### 5.2. Frente 1 — Interface de Estorno (Linguagem 100% Humana)

- **`RF-008` — Janela de Estorno Unificada:** Substituir o modal genérico em **todos os pontos de entrada** (`LedgerPage`, `EntryDetailDrawer`, redirecionamento do `SafeDeleteConfirmModal` e ações inline do `QuickEntryDrawer`) por uma janela dedicada contendo:
  1. **Título adaptado:** *"Desfazer pagamento"* (despesa) ou *"Desfazer recebimento"* (receita) `[PD-05]`.
  2. **Resumo direto do efeito no saldo:** ex.: *"R$ 975,75 voltarão para a conta [Nome]"* (ou *"sairão da conta"* em receita).
  3. **Pergunta clara de destino** (*"O que fazer com este lançamento depois?"*) com cartões de escolha explicando o efeito real:
     - **Estornar e cancelar (tirar do previsto):** *"O dinheiro volta para a conta, o lançamento sai do Previsto e das pendências do mês e fica guardado no histórico como Cancelado."*
     - **Estornar e manter em aberto:** *"O dinheiro volta para a conta e o lançamento volta para Pendente para você pagar/receber de novo depois."*
     - *(Se `PD-01` incluir `IGNORED`, incluir opção neutra diferenciando de cancelamento definitivo).*
  4. **Pré-seleção inteligente por origem `[PD-02]`:** `MANUAL`/`RECONCILIATION` → *Estornar e cancelar*; `RECURRENCE`/`COMMITMENT` → *Estornar e manter em aberto*.
  5. **Explicações contextuais discretas:** mês único em recorrência, alerta de contrato em compromisso, recálculo de despesas percentuais em receita, bloqueio em estorno parcial, aviso de reserva vinculada e nota discreta se usuário `CUSTOM` não puder cancelar.
  6. **Campo de motivo humano:** *"Por que você está desfazendo?"* (mín. 3 chars, sem *"Justificativa auditável"*) com sugestões rápidas clicáveis (*"Lançado por engano"*, *"Duplicado"*, *"Pago na conta errada"*, *"Ajuste de valor"*).
  7. **Botão dinâmico espelhando a escolha:** *"Estornar e cancelar"* ou *"Estornar e manter em aberto"*.
  8. **Mensagem final (toast) explícita** confirmando o efeito no saldo e no Previsto do mês.

- **`RF-009` — Coerência Visual e Sem Jargões:** Respeitar escala desktop/mobile, navegação por teclado (`Escape`) e foco adequado. Zero termos técnicos na interface (`PENDING`, `CANCELLED`, `IGNORED`, `REVERSAL`, `planned_amount_minor`, `origin_type`, `isUnplannedExtra`, *"movimento inverso auditável"*).

### 5.3. Frente 2 — Destaque de "Lançamento Extra Não Previsto"

- **`RF-010` — Promoção para o Primeiro Nível do Formulário (`QuickEntryDrawer`):**
  Exibir a opção **"Lançamento extra não previsto"** diretamente na área principal do formulário sempre que o lançamento estiver como já pago/recebido (`Sim, já paguei` / `Sim, já recebi`), **sem exigir abrir `"Mais opções"`** — tanto quando **não houver** previsão em aberto no mês quanto quando houver previsão em aberto e o usuário escolher registrar um novo lançamento complementar (e nunca escondida atrás de um segundo nível de clique).
  - Rótulo curto e claro: **"Lançamento extra não previsto"**.
  - Explicação instantânea logo abaixo: **"Soma apenas no Realizado, sem aumentar o Previsto do mês."**
  - Ao marcar a opção, um selo ou nota de reforço deixa explícito antes de salvar que **Previsto ficará R$ 0,00** e que apenas o **Realizado** (e o saldo da conta) será afetado.

- **`RF-011` — Sincronia com "Mais opções" e Troca de Modo:**
  - Não duplicar o controle em dois lugares diferentes do mesmo formulário (ele sai de dentro de *"Mais opções"* para ficar apenas em primeiro nível — evitando confusão de estado).
  - Quando **"Lançamento extra não previsto"** estiver marcado, o campo opcional *"Valor previsto original"* dentro de *"Mais opções"* permanece oculto/indisponível com indicação de que o Previsto será `R$ 0,00` (e caso o usuário abra *"Mais opções"*, vê isso claramente).
  - Se o usuário trocar de *"Sim, já paguei / recebi"* para *"Ainda vou pagar / receber"*, desmarcar a opção automaticamente e mostrar aviso discreto explicando que ela só vale para lançamentos já pagos/recebidos (`RN-13`).
  - Se o usuário selecionar *"Despesa calculada por % da receita"*, ocultar/desabilitar com explicação clara (`RN-14`).

- **`RF-012` — Transparência em Subcategoria Única `[PD-07]`:**
  Em `PD-07 = A`, quando o usuário selecionar uma subcategoria com limite de 1 lançamento por mês, a opção **não some em silêncio**: permanece visível em estado desabilitado com explicação direta (*"Disponível na categoria geral (sem subcategoria) ou em subcategorias que aceitam mais de um lançamento por mês"*), preservando a segurança do backend. *(Se o PO optar por `PD-07 = B`, fica liberada quando não houver outro lançamento no mês).*

- **`RF-013` — Atualização de Textos de Apoio (`Mais opções` e Ajuda):**
  - Manter o rótulo de `"Mais opções"` fiel ao que sobrou dentro dele (ex.: *"Mais opções (mês de referência, centro de custo, observações e anexo)"*, ou *"valor previsto"* apenas quando aplicável), removendo a sensação de que algo essencial está escondido lá dentro.
  - Preservar o botão de ajuda rápida (`?`) ao lado de **"Lançamento extra não previsto"** com exemplo cotidiano (ex.: *"Ex.: lanche fora do orçamento ou reembolso inesperado já recebido — entra no extrato e no Realizado sem distorcer o seu planejamento mensal"*).

---

## 6. Requisitos Não Funcionais (`RNF`)

- **`RNF-001` — Atomicidade e Consistência Contábil:** Estorno bancário e destino escolhido executados de forma indivisível (tudo ou nada).
- **`RNF-002` — Segurança e Isolamento Multiempresa (RLS / RBAC):** Validação dupla de permissão no backend para estorno + destino; isolamento estrito por organização e perfil financeiro.
- **`RNF-003` — Concorrência e Imutabilidade:** Bloqueio de linha durante o estorno e preservação integral dos gatilhos imutáveis de `ledger_movements` e `audit_logs`.
- **`RNF-004` — Desempenho:** Tempo de resposta equivalente ao fluxo atual, sem consultas pesadas em lote nas listagens para exibir a tela de estorno.
- **`RNF-005` — Acessibilidade e Usabilidade:** Rótulos claros e associados para rádios/checkboxes, estados desabilitados com explicação textual visível, contraste em tema claro/escuro e foco acessível por teclado.
- **`RNF-006` — Compatibilidade Retroativa:** Chamadas existentes de estorno sem destino (incluindo `ReserveService`) continuam mantendo o comportamento seguro `manter em aberto`.
- **`RNF-007` — Densidade Visual e Responsividade (`TASK-016`):** Na Frente 2, a promoção da opção *"Lançamento extra não previsto"* para o primeiro nível do `QuickEntryDrawer` não deve gerar rolagem excessiva nem quebrar o layout em desktop ou celular.
- **`RNF-008` — Consistência de Estado:** Alternar entre aba Despesa/Receita, trocar categoria/subcategoria, alternar *"Já paguei"* / *"Ainda vou pagar"* ou reabrir o `QuickEntryDrawer` nunca pode deixar o checkbox marcado indevidamente (evitando enviar `isUnplannedExtra = true` acidentalmente ao criar um lançamento previsto comum).

---

## 7. Premissas e Itens Explicitamente Fora de Escopo

### Premissas
- Ambas as frentes reaproveitam a estrutura já existente de status, travas imutáveis, regras de `isUnplannedExtra` e `closedCycleGuard`.
- As decisões `PD-01` a `PD-07` serão confirmadas pelo PO antes de iniciar a arquitetura técnica.

### Fora de Escopo da `TASK-018`
- Exclusão física (`DELETE`) de lançamentos com movimentação bancária ou estorno (vedada pela trilha contábil imutável).
- Estorno de **pagamento de fatura de cartão de crédito**, reembolsos de compras no cartão e **transferências entre contas** (possuem fluxos próprios).
- Estorno em lote de múltiplos pagamentos em um clique (caso mantida `PD-03 = A`).
- Reabertura automática do status de `financial_commitments` (`SETTLED → ACTIVE`) ao estornar a última parcela de um compromisso quitado *(dívida técnica pré-existente registrada para demanda futura separada)*.
- Novo marcador de banco diferenciando se um lançamento `MANUAL` nasceu já pago ou como previsão.
- Redesenho completo da tela de *Novo Lançamento* além da promoção e clareza da opção *"Lançamento extra não previsto"*.

---

## 8. Critérios de Aceitação (Gherkin)

### Frente 1 — Escolha de Destino ao Estornar

```gherkin
Cenário 1: Estornar e cancelar lançamento manual já pago (caso real de R$ 975,75)
  Dado que existe uma despesa manual paga de R$ 975,75 ("Alimentação · Alimentação") com apenas 1 pagamento ativo
  E o usuário possui permissão para estornar e cancelar neste perfil
  Quando ele abre a janela "Desfazer pagamento" desse lançamento
  Então a opção "Estornar e cancelar (tirar do previsto)" já vem pré-selecionada
  E a janela explica que R$ 975,75 voltarão para a conta e que o lançamento sairá do Previsto e das pendências do mês
  Quando ele informa o motivo "ajustes" e confirma em "Estornar e cancelar"
  Então R$ 975,75 são devolvidos ao saldo da conta por meio de um registro de estorno no extrato
  E o lançamento passa para "Cancelado" com o motivo "ajustes" e data de pagamento limpa
  E o valor de R$ 975,75 NÃO aparece mais no Previsto do mês, nas Pendências nem no Saldo Comprometido
  E a subcategoria do mês volta a ficar livre para um novo lançamento

Cenário 2: Estornar ocorrência recorrente mantendo em aberto por padrão
  Dado que existe uma despesa recorrente de energia elétrica (mês 12/2026) paga na conta errada
  Quando o usuário autorizado abre "Desfazer pagamento"
  Então a opção "Estornar e manter em aberto" já vem pré-selecionada
  Quando ele informa o motivo "Pago na conta errada" e confirma
  Então o valor volta para a conta original
  E a ocorrência de 12/2026 volta para "Pendente" (ou "Atrasado", se vencida), mantendo o valor previsto para ser paga novamente
  E os demais meses da recorrência não são alterados

Cenário 3: Estornar ocorrência recorrente e cancelar apenas aquele mês
  Dado que uma ocorrência recorrente de 12/2026 foi paga por engano e não deve mais ocorrer neste mês
  Quando o usuário autorizado escolhe "Estornar e cancelar (tirar do previsto)"
  Então a janela informa que apenas o mês 12/2026 será cancelado e os próximos meses continuarão normalmente
  Quando ele confirma com um motivo válido
  Então o dinheiro volta para a conta, apenas 12/2026 fica "Cancelado" e sai do Previsto
  E a reconciliação automática de recorrências NÃO recria 12/2026

Cenário 4: Impedir cancelamento em estorno parcial (ainda resta valor pago)
  Dado que um lançamento de R$ 900,00 possui dois pagamentos ativos (R$ 500,00 e R$ 400,00)
  Quando o usuário autorizado abre o estorno de um dos pagamentos (R$ 400,00)
  Então a opção "Estornar e cancelar" aparece desabilitada com a explicação de que ainda restam R$ 500,00 pagos
  E apenas a opção "Estornar e manter em aberto" pode ser confirmada
  E se uma requisição direta tentar forçar estorno com cancelamento nesse estado, o sistema recusa sem alterar saldo nem status

Cenário 5: Estornar e cancelar receita que serve de base para despesa percentual
  Dado que existe uma receita paga vinculada a uma despesa calculada por percentual sobre receita
  Quando o usuário autorizado abre "Desfazer recebimento"
  Então o título e os textos usam "recebimento" (e não "pagamento")
  E a janela avisa que despesas vinculadas a percentual dessa receita serão recalculadas
  Quando ele confirma "Estornar e cancelar"
  Então o valor sai da conta bancária, a receita fica "Cancelada" e deixa de somar na base percentual
  E despesas percentuais em aberto são recalculadas automaticamente (e despesas já pagas geram aviso de divergência)

Cenário 6: Usuário sem permissão de cancelar tenta estornar e cancelar
  Dado que um usuário de perfil personalizado possui permissão para estornar, mas NÃO possui permissão para cancelar
  Quando ele abre a janela de estorno de um lançamento pago
  Então apenas a opção "Estornar e manter em aberto" fica disponível (com nota discreta explicando a restrição de permissão)
  E se uma requisição direta tentar estornar com cancelamento, o sistema recusa com erro de permissão sem alterar nenhum dado

Cenário 7: Atomicidade em ano encerrado e preservação da trilha imutável
  Dado que um lançamento pago pertence a um ano já encerrado
  Quando o usuário autorizado tenta "Estornar e cancelar" sem informar o motivo de alteração de ano encerrado
  Então o sistema não grava o estorno nem altera o status, solicitando o motivo na mesma janela
  E ao informar o motivo e confirmar, o estorno bancário e o cancelamento são salvos juntos
  E qualquer tentativa posterior de excluir fisicamente esse lançamento continua sendo recusada

Cenário 8: Estorno de lançamento pago com uso de reserva financeira
  Dado que uma despesa foi paga utilizando parte ou todo o saldo de uma reserva financeira
  Quando o usuário abre o estorno a partir da tela de Lançamentos
  Então a janela exibe aviso claro de que a reserva vinculada não será estornada automaticamente e orienta revisá-la na tela de Reservas
  E após confirmar o estorno, o aviso pós-ação reforça essa orientação
```

### Frente 2 — Destaque de "Lançamento Extra Não Previsto"

```gherkin
Cenário 9: Marcar lançamento extra não previsto sem abrir "Mais opções"
  Dado que o usuário abre o formulário "Novo Lançamento" em uma despesa já paga ("Sim, já paguei")
  E seleciona uma categoria geral (sem subcategoria) ou uma subcategoria que permite múltiplos lançamentos no mês
  Quando ele visualiza o formulário principal (com "Mais opções" recolhido)
  Então a opção "Lançamento extra não previsto" já está visível com a explicação "Soma apenas no Realizado, sem aumentar o Previsto do mês"
  Quando ele marca a opção, informa R$ 120,00 e salva
  Então o saldo da conta é reduzido em R$ 120,00
  E o lançamento entra com Previsto R$ 0,00 e Realizado R$ 120,00, sem aumentar o Previsto do mês

Cenário 10: Trocar de "Sim, já paguei" para "Ainda vou pagar" com extra marcado
  Dado que o usuário marcou "Lançamento extra não previsto" no formulário de despesa já paga
  Quando ele altera a opção para "Ainda vou pagar"
  Então a opção "Lançamento extra não previsto" é desmarcada automaticamente e sai de ação
  E um aviso discreto informa que extra não previsto vale apenas para pagamentos ou recebimentos já realizados

Cenário 11: Transparência ao escolher subcategoria com limite de 1 lançamento por mês
  Dado que o usuário está registrando uma despesa já paga e escolhe uma subcategoria configurada para apenas 1 lançamento por mês
  Quando ele olha a área principal do formulário
  Então a opção "Lançamento extra não previsto" aparece desabilitada (e não desaparece em silêncio)
  E exibe a explicação clara de que está disponível apenas na categoria geral ou em subcategorias que aceitam múltiplos lançamentos no mês

Cenário 12: Não duplicar o controle dentro de "Mais opções" e manter receita consistente
  Dado que o usuário abre o formulário em "Receita" já recebida ("Sim, já recebi")
  E expande "Mais opções"
  Então a opção "Lançamento extra não previsto" aparece apenas em primeiro nível (sem cópia duplicada dentro de "Mais opções")
  E quando ela está marcada, o campo de valor previsto original fica oculto/indisponível com indicação de que o Previsto será R$ 0,00
```

---

## 9. Resumo das Decisões Pendentes para Aprovação Rápida do PO

| ID | Frente | Tema | Recomendação do Product Analyst |
| :--- | :--- | :--- | :--- |
| **`PD-01`** | Estorno | Estado ao não manter em aberto | **Estornar e cancelar (`CANCELLED`)** — preserva trilha contábil/extrato e zera Previsto. *(Excluir fisicamente é vedado).* |
| **`PD-02`** | Estorno | Opção padrão por origem | **`MANUAL` / `RECONCILIATION`:** *Estornar e cancelar*. **`RECURRENCE` / `COMMITMENT`:** *Estornar e manter em aberto*. |
| **`PD-03`** | Estorno | Estorno parcial (valor pago restante > 0) | Estornar 1 pagamento por vez; enquanto restar valor pago > 0, desabilitar cancelar e manter *Parcialmente pago/recebido*. |
| **`PD-04`** | Estorno | Permissões (`OWNER`, `MANAGER`, `OPERATOR`, `CUSTOM`) | Manter `TASK-017`: `OWNER`/`MANAGER` usam tudo; `OPERATOR` segue sem estornar; `CUSTOM` sem `entry:cancel` vê só *Manter em aberto*. |
| **`PD-05`** | Estorno | Reservas + textos de receita + data limpa | Avisar sobre reserva fora de *Reservas* (mantendo `KEEP_OPEN` vindo de *Reservas*); usar *"recebimento"* em receitas; limpar data de último pagamento/recebimento ao zerar. |
| **`PD-06`** | Extra | Posição e destaque de *"Lançamento extra não previsto"* | **Primeiro nível** dentro do bloco *"Sim, já paguei / já recebi"*, com explicação instantânea e sem duplicar em *"Mais opções"*. |
| **`PD-07`** | Extra | Subcategoria única (limite de 1 lançamento/mês) | **Manter regra atual** do backend e mostrar a opção **desabilitada com explicação clara** (orientando usar categoria geral ou ativar múltiplos lançamentos). |
