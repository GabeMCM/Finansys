# TASK-015: Correção de Recorrências Não Materializadas (Mesada), Despesas Atrasadas no Painel do Perfil e Subcategorias Não Únicas

- **Status:** `COMPLETED`
- **Criada em:** 2026-12-17
- **Concluída em:** 2026-12-17
- **Solicitante:** Product Owner
- **Responsável atual:** `dispatcher` (entregue em produção e GitHub)

## Decisões Aprovadas pelo PO (2026-12-17)
- `PD-01` = **A** (subcategorias únicas por padrão; flag `"Permitir vários lançamentos no mesmo mês"`; retorno para única preserva histórico).
- `PD-02` = **A** (lançamento complementar soma em `Previsto` e `Realizado`, com opção opcional de "Lançamento extra não previsto" / `plannedAmountMinor = 0`).
- `PD-03` = **A** (em subcategoria não única sem baixa selecionada, pré-preencher apenas Conta/Banco e Forma de pagamento, mantendo Valor limpo com referência discreta).
- `PD-04` = **A** (liberar recorrências diárias, semanais, quinzenais e múltiplas regras em subcategorias não únicas).
- `PD-05` = **A** (ocorrências vencidas de recorrência/financiamento compõem `Saldo Comprometido`; previsões manuais vencidas exibem `Atrasado` sem travar `Saldo Livre`).

## Contexto e Evidências de Produção
1. **Bug 1 (`aline` — `Despesas Pessoais · Mesada`):**
   - Banco de produção (`controle-financeiro-postgres-1`, DB `controle_financeiro`):
     - Usuária `aline` (`01a26188-6de7-7d96-be33-62cf05ea007c`), contexto `Pais` (`01a2815c-c9c1-71dd-a804-4bf7f894e1a1`).
     - Regra `01a28199-dba2-71c9-b438-65c38c531e3e` (`Despesas Pessoais · Mesada`, `EXPENSE`, `MONTHLY`, `nominal_day = 1`, `start_date = 2026-12-01`, `default_amount_minor = 50000`, `status = ACTIVE`, `created_at = 2026-12-16 22:24:33`).
     - `annual_cycles` do contexto `Pais`: `2026` (`ACTIVE`, criado em `2026-12-17 06:05:50`) e `2027` (`PLANNING`, criado em `2026-12-17 09:14:33`).
     - `financial_entries` para essa regra/subcategoria: **0 registros**, mesmo após 4 edições em `2026-12-17` (`updateRecurrence` propaga alterações apenas para lançamentos já existentes e não materializa ocorrências faltantes em ciclos ativos).
2. **Bug 2 (Despesas atrasadas não aparecendo no `Painel do Perfil`):**
   - `OverviewPage.tsx` (`loadOverview`) consulta `ledgerApi.listEntries` com `from: bounds.from, to: bounds.to, dateField: "due", pageSize: 50`, excluindo qualquer lançamento vencido (`OVERDUE`) de meses anteriores (`dueDate < bounds.from`).
   - `computeEffectiveEntryStatus` (`balance-calculator.ts`) não promove `PLANNED` com `dueDate < today` para `OVERDUE`, e `OverviewPage.tsx` filtra apenas `OVERDUE | PENDING | PARTIALLY_SETTLED`.
3. **Melhoria (Subcategoria não única / Lançamento complementar no mesmo mês):**
   - Na regra atual, cada subcategoria (`INCOME` / `EXPENSE`) só aceita 1 lançamento por mês.
   - O PO precisa permitir múltiplos lançamentos no mesmo mês para subcategorias variáveis/frequentes (ex.: farmácias, postos, supermercados), por meio de opção na subcategoria para marcá-la como **não única** (múltiplos lançamentos no mês) e/ou lançamento complementar avulso.

## Histórico de Etapas
- `2026-12-17` — `INTAKE` -> `ANALYSIS` (investigação inicial concluída em produção e código-fonte; acionado `product-analyst`).
