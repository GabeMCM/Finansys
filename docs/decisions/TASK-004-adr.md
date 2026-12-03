# TASK-004 — Registros de Decisão Arquitetural (Etapa 5: Cartões de Crédito e Faturas)

- **Projeto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Demanda:** TASK-004 (Etapa 5 — Cartões de Crédito, Faturas, Parcelamentos, Rolagem Parcial e Compras Internacionais)
- **Data:** 2026-11-27
- **Responsável:** Solution Architect
- **Documentos Relacionados:**
  - Requisitos Aprovados: [TASK-004-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-004-requirements.md)
  - Arquitetura Etapa 5: [TASK-004-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-004-architecture.md)
  - ADRs Anteriores: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md), [TASK-002-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-002-adr.md) e [TASK-003-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-003-adr.md)
  - Controle da Demanda: [TASK-004.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-004.md)

---

## Índice de Decisões

| ID | Título | Status | Origem / Regra Associada |
| :--- | :--- | :--- | :--- |
| **ADR-016** | Faturas Indexadas pelo Mês de Vencimento, Flag `dre_eligible` por Item e Flexibilidade Retroativa Sem Burocracia | Proposto para Aprovação | `RF-044`, `RF-047`, `RF-048`, `PD-01`, `PD-05`, Diretriz PO |
| **ADR-017** | Rateio Exato até 120 Parcelas, Encargos de Rolagem Sugeridos e Editáveis (`PD-03`) e Ajuste Cambial Não-Destrutivo (`PD-04`) | Proposto para Aprovação | `RF-045`, `RF-046`, `RF-050`, `PD-03`, `PD-04`, `RNF-035` |
| **ADR-018** | Liquidação de Fatura Sem Duplicidade no DRE (`INVOICE_PAYMENT`) e Quitação Direta com Reserva (`INVOICE_UTILIZATION` / `PD-06`) | Proposto para Aprovação | `RF-049`, `PD-06`, `RNF-036` |
| **ADR-019** | Composição de Faturas Correntes no `Saldo Comprometido` (`PD-02`) e Continuidade em Projeções Plurianuais | Proposto para Aprovação | `RF-045.2`, `RF-047.3`, `PD-02`, `RF-039` |

---

## ADR-016: Faturas Indexadas pelo Mês de Vencimento, Flag `dre_eligible` por Item e Flexibilidade Retroativa Sem Burocracia

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
O modelo financeiro do produto exige que despesas no cartão impactem o DRE exclusivamente no mês do vencimento da fatura (`RF-048`), que saldos rolados ou créditos transportados nunca sejam contados duas vezes no resultado (`RF-050`, `RF-051.3`) e que o usuário tenha total liberdade para lançar compras ocorridas dias antes (retroativas) sem ficar preso por travas rígidas quando um fechamento automático acabou de ocorrer (`PD-01`, Diretriz Mandatória do PO).

### Decisão Adotada
1. **Chave de Referência da Fatura pelo Vencimento `(reference_year, reference_month)`:** Cada registro em `credit_card_invoices` é único por `(credit_card_id, reference_year, reference_month)`, representando o ano/mês do `due_date` (alinhado à competência do DRE e à nomenclatura cotidiana brasileira, ex.: fatura de março vence em março e fecha em fevereiro ou março conforme `closing_day` vs `due_day`).
2. **Controle Granular de DRE por Item (`credit_card_invoice_items.dre_eligible`):**
   - `dre_eligible = true`: `PURCHASE_INSTALLMENT`, `FX_ADJUSTMENT`, `ROLLOVER_CHARGE`, `REFUND` e `ANTICIPATION_DISCOUNT`;
   - `dre_eligible = false`: `ROLLOVER_PRINCIPAL`, `CREDIT_CARRYOVER` e `CREDIT_CARRYOVER_TRANSFER`.
   Assim, principal rolado e saldo credor transportado entre faturas ajustam o valor a pagar sem jamais duplicar despesa ou crédito no DRE.
3. **Cálculo de Limite Utilizado Excluindo Faturas `ROLLED_OVER`:** O limite utilizado soma `totalAmountMinor - paidAmountMinor` de todas as faturas cujo `status <> 'ROLLED_OVER'`, eliminando contagem dupla durante a rolagem e mantendo recomposição imediata a cada pagamento, estorno ou desconto de antecipação.
4. **Flexibilidade Total para Compras Retroativas e Acima do Limite (`PD-01`, `PD-05`, Diretriz PO):**
   - Compras com `purchaseDate < closingDate` são sugeridas na fatura corrente e `>= closingDate` na próxima (`PD-01`), mas o usuário pode selecionar livremente qualquer fatura `OPEN` de destino;
   - Compras acima do limite nunca são bloqueadas (`PD-05`), retornando apenas `FinancialWarning` não-bloqueante (`CREDIT_CARD_LIMIT_EXCEEDED`);
   - Caso uma fatura já tenha sido fechada sem pagamentos e sem rolagem (`status = 'CLOSED'` e `paidAmount = 0`), o usuário dispõe de ação direta `POST /credit-card-invoices/:id/reopen` para reabri-la e lançar uma compra retroativa esquecida antes de pagar;
   - Cartões `CANCELLED` preservam integralmente suas faturas e parcelas existentes para pagamento até quitação (`PD-05`).

### Alternativas Consideradas e Motivo do Descarte
- **Indexar faturas pelo mês de fechamento:** Causaria confusão quando `closing_day = 25` e `due_day = 5` (fatura "de novembro" vencendo em dezembro e entrando no DRE de dezembro).
- **Bloquear compras acima do limite ou impedir reabertura de fatura fechada ainda não paga:** Violaria a Diretriz Mandatória do PO de agilidade e uso desimpedido em lançamentos retroativos.

### Consequências e Mitigações
- **Positivas:** Competência de DRE, listagem de faturas futuras e limite utilizado ficam 100% coerentes; usuário corrige esquecimentos retroativos sem atrito.
- **Negativas / Riscos:** Reabertura de fatura `CLOSED` altera temporariamente o fechamento antes do pagamento.
- **Mitigação:** Permitir reabertura exclusivamente quando `status = 'CLOSED'`, `paidAmountMinor = 0` e não houver rolagem/carryover concluído, registrando o evento em `audit_logs`.

---

## ADR-017: Rateio Exato até 120 Parcelas, Encargos de Rolagem Sugeridos e Editáveis (`PD-03`) e Ajuste Cambial Não-Destrutivo (`PD-04`)

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
Compras parceladas (1x a 120x), encargos de rolagem parcial e compras internacionais sofrem tradicionalmente com arredondamento impreciso, rigidez de fórmulas bancárias proprietárias e perda do valor original em moeda estrangeira (`RNF-035`, `PD-03`, `PD-04`).

### Decisão Adotada
1. **Parcelamento Determinístico (`1` a `120`):** Utiliza exclusivamente [InstallmentSplitter.splitMinor](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/installment-splitter.ts) com alocação do residual na 1ª parcela (`ADR-003`), aceitando também `customInstallmentsMinor[]` desde que o somatório iguale exatamente `totalAmountMinor`.
2. **Encargos Sugeridos Line-by-Line com Edição Livre (`PD-03`):** Sobre `rolledPrincipalMinor` ($P$) e intervalo exato de dias ($D = \text{nextDueDate.diffDays(currentDueDate)}$), sugere em `BigInt` (`ROUND_HALF_UP`):
   - `fineMinor` = $P \times \text{multa\%}$;
   - `interestMinor` = $P \times \text{jurosMensal\%} \times D / 30$;
   - `iofAdditionalMinor` = $P \times \text{iofAdicional\%}$;
   - `iofDailyMinor` = $P \times \text{iofDiario\%} \times \min(D, 365)$.
   Antes da confirmação, qualquer linha (ou total) pode ser livremente ajustada para zero ou para o valor exato da fatura bancária, gravando o detalhamento em `metadata`.
3. **Conferência Cambial Internacional Não-Destrutiva (`PD-04`):** `credit_card_purchases` guarda imutavelmente `original_amount_minor`, `original_currency_code` e `initial_exchange_rate` (via `PTAX/BCB`, `Frankfurter` ou taxa informada). Ao conferir a fatura no fechamento ou antes do pagamento, o usuário informa o valor final cobrado pelo emissor e o sistema cria um item explícito `FX_ADJUSTMENT` (positivo ou negativo, `dre_eligible = true`) sem mutar o valor original em moeda estrangeira.

### Alternativas Consideradas e Motivo do Descarte
- **Sobrescrever o valor da compra internacional ao atualizar a cotação:** Apagaria o valor original em USD/EUR e a trilha entre estimativa inicial e variação cambial efetiva.
- **Impor cálculo fechado de encargos sem edição:** Dificultaria conciliar com centavos exatos de diferentes emissores brasileiros (CET, pro-rata, carência).

### Consequências e Mitigações
- **Positivas:** Precisão exata ao centavo em 100% dos parcelamentos e aderência exata ao extrato real do cartão sem perda de histórico cambial.
- **Negativas / Riscos:** Itens `FX_ADJUSTMENT` negativos ou positivos alteram o total fechado caso aplicados após fechamento (antes do pagamento).
- **Mitigação:** Permitir `fx-adjustment` em faturas `OPEN` ou `CLOSED` ainda não pagas/roladas, registrando auditoria e reavaliando `Saldo Comprometido`.

---

## ADR-018: Liquidação de Fatura Sem Duplicidade no DRE (`INVOICE_PAYMENT`) e Quitação Direta com Reserva (`INVOICE_UTILIZATION` / `PD-06`)

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
Pagar a fatura do cartão não pode gerar despesa dupla no DRE (`RF-049`), e quando o usuário acumulou uma reserva específica para compras que passaram no cartão (ex.: `"Reserva Viagem"`), precisa quitar a fatura usando essa reserva sem reduzir o `Saldo Livre` duas vezes (`PD-06`).

### Decisão Adotada
1. **Liquidação via `INVOICE_PAYMENT`:** O pagamento (integral, parcial ou antecipado) grava `credit_card_payments` e um movimento `INVOICE_PAYMENT` (`direction = 'OUT'`) em `ledger_movements` usando a coluna `credit_card_payment_id` já existente em [0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql). Jamais cria linha em `financial_entries`.
2. **Integração Direta com Reservas (`INVOICE_UTILIZATION` — `PD-06`):**
   - Na migração `0004_credit_cards_stage5.sql`, estender `reserve_movements` com a coluna opcional `linked_credit_card_payment_id UUID` (FK composta para `credit_card_payments`) e incluir `'INVOICE_UTILIZATION'` (`direction = 'OUT'`) na constraint e no trigger *append-only*;
   - Quando `reserveId` for informado no pagamento de fatura, dentro da mesma `UnitOfWork` o sistema debita o banco (`ledger_movements`), baixa a reserva (`reserve_movements` tipo `INVOICE_UTILIZATION`) e liquida a fatura (`credit_card_payments`), abatendo simultaneamente `Saldo Bancário`, `Saldo Reservado` e `Saldo Comprometido` e preservando o `Saldo Livre`.
   - No estorno do pagamento (`POST /credit-card-payments/:id/reverse`), tanto o `ledger_movement` quanto o eventual `reserve_movement` são revertidos atomicamente por compensação (`REVERSAL`).

### Alternativas Consideradas e Motivo do Descarte
- **Exigir resgate manual prévio (`RETURN_TO_FREE`) antes de pagar a fatura:** Adicionaria fricção desnecessária ao fluxo cotidiano e quebraria a rastreabilidade direta entre a reserva utilizada e a fatura paga (`PD-06` Opção B descartada).

### Consequências e Mitigações
- **Positivas:** Rastreabilidade completa de ponta a ponta entre conta bancária, reserva e fatura; zero dupla contagem no DRE e no Saldo Livre; reavaliação imediata de `Reserva Descoberta` após débito bancário do pagamento.
- **Negativas / Riscos:** Requer atualizar o schema/trigger de `reserve_movements` e o enum `ReserveMovementTypeSchema` em `packages/contracts/src/reserves.ts`.
- **Mitigação:** Alteração estritamente aditiva e retrocompatível mantendo todos os movimentos anteriores intactos.

---

## ADR-019: Composição de Faturas Correntes no `Saldo Comprometido` (`PD-02`) e Continuidade em Projeções Plurianuais

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
O cálculo dos 4 Saldos (Etapa 4) previa a integração das faturas do cartão no `Saldo Comprometido` (`RF-039`, `RF-047.3`), enquanto o módulo de Planejamento (Etapa 3) projeta o fluxo futuro de múltiplos anos (`RF-034`). É necessário evitar tanto a omissão da fatura corrente quanto o travamento indevido do `Saldo Livre` de hoje por parcelas que vencerão só daqui a 6–12 meses (`PD-02`).

### Decisão Adotada
1. **Regra Determinística do `Saldo Comprometido` para Cartões (`PD-02` Opção A):**
   Injetar a porta `CreditCardCommittedPort` em `BalanceSummaryService` ([balance-summary-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/balance-summary-service.ts)) somando ao `Saldo Comprometido` para cada cartão do contexto:
   - Todas as faturas `CLOSED` e `PARTIALLY_PAID` com `remainingAmountMinor > 0` (incluindo `OVERDUE`);
   - A fatura `OPEN` do ciclo corrente (definida como quaisquer faturas `OPEN` com `closing_date < today` ainda não fechadas manualmente **mais** a primeira fatura `OPEN` com `closing_date >= today` ordenada por `closing_date ASC`), com `remainingAmountMinor > 0`;
   - **Excluindo** todas as faturas `OPEN` futuras posteriores à fatura aberta corrente (parcelas futuras 2/N..N/N).
2. **Projeções Plurianuais (`ProjectionEngine`):** Estender `ProjectionEngine` ([projection-engine.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/projection-engine.ts)) com entrada opcional `creditCardItems` (`dre_eligible = true`, agrupados pelo mês de `invoice.due_date`), somando parcelas não pagas de meses futuros em `committedExpense` / `plannedExpense` e refletindo o pagamento/parcelamento ao longo dos ciclos anuais sem recriação artificial (`RF-045.2`).

### Alternativas Consideradas e Motivo do Descarte
- **Filtrar faturas `OPEN` estritamente pelo `due_date <= fim do mês` (`PD-02` Opção B):** Ignoraria toda a fatura atual quando ela fecha no fim do mês e vence no dia 05 do mês seguinte, mascarando gastos já efetuados no ciclo corrente.
- **Somar todas as parcelas futuras até 120x no `Saldo Comprometido` de hoje:** Tornaria o `Saldo Livre` artificialmente negativo sempre que o usuário fizesse uma compra parcelada de longo prazo.

### Consequências e Mitigações
- **Positivas:** `Saldo Livre` reflete exatamente a obrigação imediata do cartão (faturas vencidas/fechadas + fatura em curso) enquanto projeções mensais/anuais preservam toda a cauda de parcelas futuras até 120 meses.
- **Negativas / Riscos:** Requer conversão multimoeda caso o cartão possua moeda distinta da moeda de visualização do contexto.
- **Mitigação:** Aplicar o mesmo resolvedor de taxa de câmbio (`CurrencyService.resolveRateInTx`) já utilizado em `BalanceSummaryService`.
