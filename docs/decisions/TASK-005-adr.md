# TASK-005 — Registros de Decisão Arquitetural (Etapa 6: Inteligência Financeira)

- **Projeto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Demanda:** TASK-005 (Etapa 6 — Dashboard Executivo, DRE Operacional, Fluxo de Caixa Projetado, Comparativos YoY, Consolidador e Exportações)
- **Data:** 2026-11-30
- **Responsável:** Solution Architect
- **Documentos Relacionados:**
  - Requisitos Aprovados: [TASK-005-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-005-requirements.md)
  - Arquitetura Etapa 6: [TASK-005-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-005-architecture.md)
  - ADRs Anteriores: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md), [TASK-002-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-002-adr.md), [TASK-003-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-003-adr.md) e [TASK-004-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-004-adr.md)
  - Controle da Demanda: [TASK-005.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-005.md)

---

## Índice de Decisões

| ID | Título | Status | Origem / Regra Associada |
| :--- | :--- | :--- | :--- |
| **ADR-020** | Classificação Gerencial do DRE em `categories` com Padrão Inteligente e Centros de Custo Opcionais (`cost_centers`) | Proposto para Aprovação | `PD-01`, `PD-02`, `RF-054`, `RF-057`, Diretriz PO |
| **ADR-021** | Consultas Analíticas Diretas Sem Tabelas Materializadas Divergentes, Competência Efetiva (`PD-03`) e Dia 0 para Atrasados (`PD-04`) | Proposto para Aprovação | `PD-03`, `PD-04`, `RF-058`, `RF-061`, `RNF-043` |
| **ADR-022** | Política Cambial Dual na Consolidação (`HISTORICAL_PERIOD` vs. `CONSTANT_AS_OF`) e Eliminação Dinâmica por Recorte de Contextos | Proposto para Aprovação | `PD-05`, `RF-063`, `RF-064`, `RF-065` |
| **ADR-023** | Exportação CSV Brasileira Determinística (UTF-8 BOM, `;`, Sanitização Anti-Fórmula) e Snapshot Auditado para PDF Executivo | Proposto para Aprovação | `PD-06`, `RF-066`, `RF-067`, `RNF-041` |

---

## ADR-020: Classificação Gerencial do DRE em `categories` com Padrão Inteligente e Centros de Custo Opcionais (`cost_centers`)

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-30

### Contexto
O DRE Gerencial (`RF-057`) separa `Receita Bruta`, `Deduções`, `Despesas Operacionais Fixas`, `Despesas Operacionais Variáveis` e `Receitas/Despesas Financeiras`, e o Dashboard (`RF-054`) requer distribuição e controle opcional por Centro de Custo (`PD-02`). Ao mesmo tempo, a diretriz central do PO proíbe criar burocracia ou campos obrigatórios extras no fluxo rápido de lançamento cotidiano.

### Decisão Adotada
1. **Atributo `dre_classification` opcional em `categories` (`PD-01` Opção A):**
   - Adicionar coluna anulável `dre_classification` em `categories` com valores `'GROSS_REVENUE' | 'REVENUE_DEDUCTION' | 'FINANCIAL_INCOME' | 'OPERATIONAL_FIXED' | 'OPERATIONAL_VARIABLE' | 'FINANCIAL_EXPENSE'`.
   - Sempre que `dre_classification` for omitida na criação ou estiver nula, o resolvedor de domínio aplica padrão automático inteligente:
     - `nature = 'INCOME'` ➔ `'GROSS_REVENUE'` (ou `'FINANCIAL_INCOME'` se `Rendimentos Financeiros`);
     - `nature = 'EXPENSE'` ➔ `'FINANCIAL_EXPENSE'` se `system_code = 'CREDIT_CARD_CHARGES'`, e `'OPERATIONAL_VARIABLE'` nos demais casos (com possibilidade de ajuste para `'OPERATIONAL_FIXED'` ou `'REVENUE_DEDUCTION'` na tela de categorias).
2. **Tabela opcional `cost_centers` (`PD-02` Opção A):**
   - Criar `cost_centers` isolada por `(organization_id, context_id)` com RLS fail-closed e campo opcional `monthly_budget_limit_minor` (`BIGINT`) para alertas de 85% / 100% (`PD-07`).
   - Adicionar `cost_center_id UUID NULL` (FK composta para `cost_centers`) em `financial_entries`, `recurrence_rules`, `financial_commitments`, `credit_card_purchases` e `credit_card_invoice_items`.
   - Reutilizar permissões existentes `"category:read"` e `"category:manage"` de [permissions.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/permissions.ts) para gestão de centros de custo, evitando invalidar permissões já expandidas em organizações existentes.

### Alternativas Consideradas e Motivo do Descarte
- **Exigir seleção de classificação DRE e Centro de Custo em todo lançamento:** Violaria a diretriz de agilidade e simplicidade do PO.
- **Não criar `cost_centers` e usar apenas categorias principais:** Impediria cruzar uma mesma categoria (ex.: `"Viagens"` ou `"Serviços"`) entre diferentes áreas ou projetos (`Comercial` vs `Administrativo`).

### Consequências e Mitigações
- **Positivas:** Zero atrito no lançamento diário; suporte completo a DRE multinível e visão por centro de custo para quem optar por utilizar; compatibilidade retroativa total com dados das Etapas 1–5.
- **Negativas / Riscos:** Itens sem centro de custo precisam continuar visíveis nas distribuições.
- **Mitigação:** Agrupar explicitamente lançamentos com `cost_center_id IS NULL` sob o rótulo humano `"Sem centro de custo"` para que a soma percentual feche sempre em 100,00%.

---

## ADR-021: Consultas Analíticas Diretas Sem Tabelas Materializadas Divergentes, Competência Efetiva (`PD-03`) e Dia 0 para Atrasados (`PD-04`)

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-30

### Contexto
O requisito `RNF-043` exige reconciliação matemática ao centavo entre Dashboard, DRE, Fluxo de Caixa, Extrato, Reservas e Faturas. Além disso, o Fluxo de Caixa de até 365 dias (`RF-061`) precisa projetar meses futuros mesmo quando um ciclo anual do ano seguinte ainda não tiver sido formalmente aberto pelo usuário.

### Decisão Adotada
1. **Cálculo Direto sobre Fonte Única Transacional:** `DreEngine`, `CashFlowEngine`, `ExecutiveDashboardEngine` e `YearOverYearEngine` leem diretamente as tabelas transacionais indexadas (`financial_entries`, `ledger_movements`, `credit_card_invoices`, `credit_card_invoice_items`, `transfers`, `annual_budget_item_months`, `reserve_schedules`) dentro de transações `UnitOfWork.withTenant` (RLS ativo), sem tabelas paralelas de cache/resumo pré-calculado que possam dessincronizar após estornos ou edições retroativas.
2. **Competência Efetiva no DRE (`PD-03` Opção A):**
   - Modo padrão `'EFFECTIVE_COMPETENCE'` inclui `financial_entries` (`dre_eligible = true`) nos estados `SETTLED`, `PARTIALLY_SETTLED` e `PENDING`, além dos itens `dre_eligible = true` das faturas de cartão alocadas ao mês de `due_date`, comparados ao orçado anual (`annual_budget_item_months`);
   - Alternância imediata `'SETTLED_ONLY'` exibe exclusivamente valores efetivamente liquidados (`settled_amount_minor` + faturas pagas).
3. **Dedução de Atrasados no Dia 0 e Recorrências Virtuais Além do Ciclo Aberto (`PD-04` Opção A):**
   - No Fluxo de Caixa Projetado (30–365 dias), obrigações e faturas vencidas (`due_date < today`) ainda em aberto são alocadas no **Dia 0 (`today`)** quando `includeOverdueOnDayZero = true`;
   - Para ocorrências recorrentes futuras dentro do horizonte de 365 dias cuja janela pertença a um ano ainda sem ocorrências materializadas em `financial_entries`, `CashFlowEngine` projeta os slots em memória via `generateRecurrenceSlots` deduplicando por `(recurrence_rule_id, recurrence_occurrence_key)` contra todas as entradas já existentes (inclusive `CANCELLED`), evitando tanto omissões quanto dupla contagem;
   - A curva paralela de `Saldo Livre Projetado` deduz o reservado atual e os aportes futuros de `reserve_schedules` sem jamais tratá-los como saída bancária.

### Alternativas Consideradas e Motivo do Descarte
- **Manter tabelas desnormalizadas de agregação mensal atualizadas por triggers:** Aumentaria drasticamente o acoplamento entre módulos e o risco de divergência após estornos, antecipações de cartão ou ajustes cambiais retroativos.
- **Projetar no fluxo de caixa apenas ocorrências já materializadas:** Deixaria buracos na projeção de 365 dias sempre que o usuário consultasse em novembro o fluxo até novembro do ano seguinte antes de fechar o ciclo anual.

### Consequências e Mitigações
- **Positivas:** Garantia estrutural de reconciliação exata ao centavo (`RNF-043`); drill-down direto sempre consistente com o total exibido; projeção contínua de 365 dias sem exigir fechamento antecipado de ciclo.
- **Negativas / Riscos:** Maior trabalho de agregação em memória/SQL em consultas multi-ano.
- **Mitigação:** Criar índices compostos dedicados (`entries_ctx_cost_comp_idx`, `ledger_ctx_date_idx`, `cc_items_dre_idx`) e restringir consultas por intervalo de datas e contextos autorizados (`p95 < 1,5s`).

---

## ADR-022: Política Cambial Dual na Consolidação (`HISTORICAL_PERIOD` vs. `CONSTANT_AS_OF`) e Eliminação Dinâmica por Recorte de Contextos

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-30

### Contexto
Na consolidação de múltiplos contextos (ex.: `Empresa Brasil BRL` + `Consultoria Global USD` + `Pessoal BRL`) e em comparativos anuais, variações cambiais podem distorcer fechamentos históricos se o usuário aplicar a cotação de hoje retroativamente (`PD-05`), e transferências intercontexto podem inflar receitas e despesas se não forem eliminadas dinamicamente conforme os contextos selecionados (`RF-065`).

### Decisão Adotada
1. **Regime Cambial Dual (`PD-05` Opção A):**
   - **Saldos patrimoniais** (`Saldo Bancário`, `Reservado`, `Comprometido`, `Livre`): convertidos sempre pela cotação oficial vigente na `asOfDate` selecionada;
   - **Fluxos mensais / DRE (`HISTORICAL_PERIOD` — padrão):** cada mês `YYYY-MM` é convertido utilizando a taxa oficial vigente no último dia civil daquele mês (ou `asOfDate` para o mês corrente/futuro), preservando imutáveis os valores consolidados de meses já encerrados;
   - **Modo opcional `CONSTANT_AS_OF`:** converte toda a série usando a cotação da `asOfDate` para análise de crescimento operacional livre de ruído cambial;
   - Todas as taxas utilizadas são retornadas explicitamente no DTO (`appliedRates[]`) usando [convertMoney](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/fx.ts) em `BigInt`.
2. **Eliminação Dinâmica por Recorte (`RF-065`):**
   - No Fluxo de Caixa e no Consolidador, uma transferência `COMPLETED` é eliminada se e somente se **tanto `source_context_id` quanto `target_context_id`** pertencerem ao conjunto `selectedContextIds` (e, no filtro por contas, ambas contas pertencerem ao filtro);
   - Quando apenas uma ponta estiver no recorte selecionado, a movimentação aparece como entrada/saída externa ao recorte. O total eliminado é sempre exibido em campo transparente `eliminatedInternalTransfersMinor`.

### Alternativas Consideradas e Motivo do Descarte
- **Aplicar sempre a cotação de hoje para todo o histórico:** Alteraria resultados consolidados de anos fechados toda vez que o dólar oscilasse (`PD-05` Opção B descartada).
- **Eliminar toda transferência `is_intercontext = true` independentemente do recorte:** Esconderia repasses reais quando o usuário filtrasse apenas `Empresa Brasil` sem selecionar `Pessoal`.

### Consequências e Mitigações
- **Positivas:** Estabilidade histórica na consolidação multimoeda e exatidão contábil tanto na visão consolidada completa quanto na visão parcial de subconjuntos de contextos.
- **Negativas / Riscos:** Requer resolução eficiente de taxas históricas para evitar N+1 queries em 12–24 meses.
- **Mitigação:** Pré-carregar em batch as taxas necessárias do par `contextCurrency -> targetCurrency` dentro da mesma transação `UnitOfWork`.

---

## ADR-023: Exportação CSV Brasileira Determinística (UTF-8 BOM, `;`, Sanitização Anti-Fórmula) e Snapshot Auditado para PDF Executivo

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-30

### Contexto
Usuários brasileiros abrem arquivos `.csv` diretamente no Microsoft Excel ou LibreOffice em português, onde separador `,` e ausência de BOM corrompem acentuação e separam colunas erroneamente. Adicionalmente, campos de descrição livres digitados pelo usuário podem conter payloads de *CSV Formula Injection* (`RNF-041`), e toda exportação (CSV ou PDF) deve exigir `report:export` e gerar trilha em `audit_logs` (`RF-067`).

### Decisão Adotada
1. **Formato CSV PT-BR (`PD-06` Opção A):**
   - Byte Order Mark UTF-8 (`\uFEFF`) no início do stream, delimitador `;`, quebra de linha `\r\n`;
   - Valores monetários gerados diretamente a partir de `BigInt` (`minorUnits`) sem passar por `Number` decimal, formatados no padrão brasileiro (`1.234,56` ou `-450,00` com coluna `Moeda` explícita, ou `R$ 1.234,56` conforme coluna, sem abreviações);
   - Sanitização anti-fórmula em todo campo textual: qualquer texto cujo primeiro caractere (ou primeiro após trim) seja `=`, `+`, `-`, `@`, `\t` ou `\r` recebe prefixo apóstrofo `'` antes da serialização CSV entre aspas.
2. **Fluxo Auditado para PDF Executivo / Impressão Limpa:**
   - Ao acionar exportação para PDF/Impressão na interface, o cliente solicita `POST /api/v1/reporting/export/pdf-snapshot`;
   - O backend valida `report:export` em todos os contextos do recorte, grava evento `REPORT_EXPORTED` (`format: "PDF"`) em `audit_logs` e devolve os dados consolidados e metadados institucionais (`PrintReportSnapshotDto`) para renderização em layout editorial `@media print` sem menus ou botões.

### Alternativas Consideradas e Motivo do Descarte
- **Gerar CSV apenas no navegador sem passar pelo backend:** Impossibilitaria validar permissões `report:export` no servidor e garantir registro obrigatório na trilha de auditoria imutável (`RF-067`, `Cenário 10`).
- **Acoplar binário nativo pesado (Chromium/Puppeteer) no container da API:** Aumentaria drasticamente o consumo de memória RAM no servidor Docker local sem benefício frente ao layout print-ready nativo apoiado por snapshot auditado no servidor.

### Consequências e Mitigações
- **Positivas:** Zero corrupção de acentos/decimais no Excel PT-BR, proteção contra injeção de fórmulas, auditoria garantida no backend tanto para CSV quanto para PDF e container Deno leve.
- **Negativas / Riscos:** PDF impresso depende do motor de impressão do navegador após o endpoint de snapshot.
- **Mitigação:** Fornecer folha CSS `@media print` rigorosa (ocultando `AppShell`, configurando margens `@page`, repetição de cabeçalho `thead` e blocos sem quebra no meio de tabelas).
