# TASK-001 — Registros de Decisão Arquitetural (ADRs)

- **Projeto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Demanda:** TASK-001
- **Data:** 2026-11-27
- **Responsável:** Solution Architect
- **Documentos Relacionados:** [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md), [TASK-001-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-001-architecture.md), [TASK-001.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-001.md)

---

## Índice de Decisões

| ID | Título | Status | Origem / Regra Associada |
| :--- | :--- | :--- | :--- |
| **ADR-001** | Stack Backend (Deno 2 + Hono + Drizzle ORM + PostgreSQL) e Frontend (React + Vite) | Proposto para Aprovação | Decisão PO #1, #2; RNF-015 |
| **ADR-002** | Isolamento Multi-Tenant com Base Compartilhada, Chaves Compostas e PostgreSQL RLS (`SET LOCAL`) | Proposto para Aprovação | Decisão PO #3, #4; PD-07; RNF-001, RNF-002 |
| **ADR-003** | Representação Monetária Determinística (`BIGINT` em Subunidades Mínimas) e Datas Civis (`DATE`) | Proposto para Aprovação | Decisão PO #11, #12; PD-05, PD-06; RF-065, RF-066, RNF-006, RNF-014 |
| **ADR-004** | Arquitetura de Monorepo Workspace Compartilhando Domínio Monetário e Contratos Zod | Proposto para Aprovação | Decisão PO #1; RNF-015 |
| **ADR-005** | Autenticação Própria (Argon2id + JWT em Memória + Refresh Token Rotation `HttpOnly` + Troca de Organização) | Proposto para Aprovação | Decisão PO #4, #5; PD-07; RF-002, RNF-003 |
| **ADR-006** | Separação Estrutural entre Obrigações/Planejado (`financial_entries`), Razão Bancário Imutável (`ledger_movements`), Transferências e Faturas | Proposto para Aprovação | `PROMPT.md` §4 e §6; Decisões PO #6, #7, #8, #9, #10 |

---

## ADR-001: Stack Backend (Deno 2 + Hono + Drizzle ORM + PostgreSQL) e Frontend (React + Vite)

- **Status:** Proposto para Aprovação (Alinhado à Decisão PO #1 e #2)
- **Data:** 2026-11-27

### Contexto
O projeto necessita de uma plataforma web comercializável, fortemente tipada, modular, testável e adequada à implantação containerizada em servidor local via NGINX e Docker sob o domínio `.gamass.com.br` (com ambiente de desenvolvimento provisionado em Nix com `deno 2.9.8` e `postgresql 18.7`).

### Decisão Adotada
1. **Runtime e Framework Backend:** Utilizar **Deno 2 (TypeScript)** com **Hono** (`npm:hono`) como camada HTTP de baixa sobrecarga, roteamento tipado e middlewares padronizados (validação via `@hono/zod-validator`).
2. **Persistência e ORM:** Utilizar **PostgreSQL 18** com **Drizzle ORM** (`npm:drizzle-orm`) e driver `postgres.js` (`npm:postgres`), com SQL explícito para políticas RLS, triggers de auditoria e migrações versionadas via `drizzle-kit`.
3. **Frontend:** Utilizar **React 19 + TypeScript + Vite** compilado para artefatos estáticos servidos por NGINX, consumindo a API `/api/v1/*` sob o mesmo domínio (eliminando complexidade de CORS em produção).
4. **Testes:** `deno test` para testes unitários, de domínio, integração com PostgreSQL real e verificação de isolamento RLS/IDOR; Vitest/Playwright no frontend.

### Alternativas Consideradas e Motivo do Descarte
- **Node.js + NestJS + TypeORM/Prisma:** Maior boilerplate, acoplamento pesado a decorators/DI container no NestJS, geração de cliente pesado no Prisma e menor transparência sobre controle transacional `SET LOCAL` exigido por RLS em comparação ao Drizzle ORM.
- **Next.js Fullstack (BFF + API Routes):** Acoplaria renderização de interface ao backend de domínio financeiro, contrariando a diretriz de regras de domínio independentes da interface e dificultando o uso do runtime Deno já configurado em `flake.nix` e `deno.json`.
- **SQL puro sem ORM:** Aumentaria o risco de erros de tipagem e retrabalho no mapeamento de dezenas de entidades e filtros dinâmicos. Drizzle oferece segurança de tipos próxima ao SQL nativo sem esconder transações nem políticas RLS.

### Consequências e Mitigações
- **Positivas:** Tipagem end-to-end em TypeScript, startup rápido no Deno 2, suporte nativo a WebCrypto/test runner/linter integrados, controle explícito sobre queries e transações PostgreSQL para RLS.
- **Negativas / Riscos:** Algumas bibliotecas npm baseadas em addons nativos C++ (ex.: drivers nativos N-API) podem exigir `--allow-ffi` ou falhar entre glibc (NixOS) e musl/Debian (Docker).
- **Mitigação:** Priorizar pacotes pure-JS/WebAssembly ou APIs padrão Web/Deno (`postgres.js` pure JS, `jose` WebCrypto, WASM Argon2id ou `hash-wasm` validado no Nix e no container Docker antes de avançar etapas).

---

## ADR-002: Isolamento Multi-Tenant com Base Compartilhada, Chaves Compostas e PostgreSQL RLS (`SET LOCAL`)

- **Status:** Proposto para Aprovação (Alinhado à Decisão PO #3 e PD-07 Opção A)
- **Data:** 2026-11-27

### Contexto
O sistema atende múltiplas organizações (pessoas, famílias, empresas) que compartilham a infraestrutura, podendo um mesmo usuário (mesmo e-mail) participar de múltiplas organizações. Vazamento ou alteração cruzada entre organizações (IDOR) é considerado falha crítica inaceitável (RNF-001, RNF-002, Cenário 01).

### Decisão Adotada
Adotar **Multi-Tenancy em Banco Compartilhado (Opção A)** com defesa em quatro camadas:
1. **Coluna obrigatória e Chaves Compostas:** Toda tabela de domínio de tenant possui `organization_id UUID NOT NULL` e chaves estrangeiras compostas `(resource_id, organization_id)` (e `(resource_id, organization_id, context_id)` quando aplicável ao contexto), impedindo estruturalmente no banco referências cruzadas entre organizações ou contextos.
2. **Row-Level Security (RLS) Fail-Closed no PostgreSQL:** Todas as tabelas de tenant têm `ENABLE ROW LEVEL SECURITY` e `FORCE ROW LEVEL SECURITY`. A aplicação conecta-se exclusivamente com role sem privilégio de superusuário (`finance_app`, `NOSUPERUSER NOBYPASSRLS`).
3. **Binding Transacional via `SET LOCAL`:** Todo acesso de tenant executa dentro de transação na `UnitOfWork`, emitindo como primeira instrução:
   `SELECT set_config('app.current_organization_id', $1, true), set_config('app.current_user_id', $2, true);`
   As políticas RLS usam `organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid`. Se a variável não estiver definida, a expressão resulta em `NULL`/falso (fail-closed: 0 linhas visíveis/graváveis).
4. **Validação na Aplicação + Auditoria de Anomalias:** Middlewares e casos de uso validam pertencimento ativo (`organization_memberships`) e permissão por contexto (`membership_context_permissions`) antes de abrir a transação. Tentativas de troca forjada de organização (`403`) ou consulta a UUID inexistente no escopo do tenant (`404` uniforme sem oráculo de existência) registram evento em `audit_logs`.

### Alternativas Consideradas e Motivo do Descarte
- **Schema por Tenant (`org_<id>.tables`):** Complexidade operacional exponencial em migrações Drizzle distribuídas por centenas/milhares de schemas, explosão de catálogo no PostgreSQL e dificuldade em pooling de conexões.
- **Banco de Dados por Tenant:** Custo proibitivo de infraestrutura para organizações individuais/familiares em servidor local Docker e impossibilidade prática de manter conexões eficientes para usuários multi-organização.
- **Filtro apenas na camada ORM (sem RLS):** Um único esquecimento de `.where(eq(table.organizationId, orgId))` em qualquer query futura causaria vazamento silencioso entre clientes.

### Consequências e Mitigações
- **Positivas:** Proteção garantida pelo motor do PostgreSQL mesmo diante de falhas humanas em queries SQL/Drizzle; migrações únicas; baixo custo por tenant.
- **Negativas / Riscos:** Requer disciplina estrita para que nenhuma query rode fora da transação `withTenantTransaction` e que conexões de pool nunca retenham contexto de requisição anterior.
- **Mitigação:** Uso exclusivo de `set_config(..., true)` (escopo transacional automático no `COMMIT`/`ROLLBACK`); repositório tipado exige parâmetro `TenantTransaction` em sua assinatura (impossibilitando chamada sem contexto RLS em tempo de compilação); suíte de testes automatizados específica tentando ataques IDOR entre duas organizações (Teste 9 / Cenário 01).

---

## ADR-003: Representação Monetária Determinística (`BIGINT` em Subunidades Mínimas) e Datas Civis (`DATE`)

- **Status:** Proposto para Aprovação (Alinhado às Decisões PO #11, #12, PD-05 e PD-06)
- **Data:** 2026-11-27

### Contexto
Cálculos financeiros em ponto flutuante binário (`number` / `DOUBLE PRECISION`) introduzem erros como `0.1 + 0.2 !== 0.3` e dízimas em parcelamentos (`100 / 3 = 33.3333...`). Além disso, o sistema opera nativamente com múltiplas moedas (ISO 4217) com diferentes casas decimais (ex.: BRL/USD = 2, JPY = 0, KWD = 3) e requer precisão temporal sem deslocamento de datas por fuso horário UTC (RNF-014).

### Decisão Adotada
1. **Armazenamento Monetário em Subunidades Mínimas (`BIGINT`):** Todo valor monetário em tabelas financeiras é armazenado em `BIGINT` (`*_amount_minor`) acompanhado do código ISO 4217 (`currency_code CHAR(3)`). Exemplo: `R$ 240,00` = `24000n` (`BRL`, 2 casas); `¥ 1.500` = `1500n` (`JPY`, 0 casas). Limite operacional seguro no domínio: `|amount_minor| <= 10^14` (compatível com JS `SafeInteger` até `9 * 10^15`, prevenindo overflow silencioso).
2. **Taxas de Câmbio e Percentuais Exatos:** Taxas de conversão armazenadas em `NUMERIC(18, 8)` (escala fixa de 8 casas decimais) e taxas percentuais de encargos em `NUMERIC(9, 6)`.
3. **Value Object `Money` e Aritmética em `BigInt`:** O pacote compartilhado `packages/money` implementa operações (`add`, `subtract`, `multiplyByDecimal`, `convert`, `splitInstallments`) exclusivamente via aritmética inteira `BigInt` escalada (`10^8`), aplicando arredondamento determinístico **`ROUND_HALF_UP`** (metade para cima longe de zero, padrão comercial/bancário).
4. **Rateio de Parcelas sem Dízimas (PD-05 Opção A):** `splitInstallments(totalMinor, n)` calcula `base = totalMinor / BigInt(n)` e `remainder = totalMinor % BigInt(n)`, alocando os centavos residuais na **primeira parcela** (`installment[0] = base + remainder`, `installment[1..n-1] = base`), garantindo soma matemática exata `SUM(parcelas) === totalMinor`.
5. **Contrato JSON:** Valores monetários trafegam na API HTTP como inteiros exatos em subunidades mínimas (`amountMinor: integer`) junto de `currency: string`, enquanto taxas cambiais trafegam como strings decimais canônicas (`"5.50000000"`). Na interface React, `packages/money` converte diretamente entrada mascarada para `amountMinor` sem passar por `parseFloat`.
6. **Datas Civis Financeiras:** Datas de competência, vencimento, liquidação, movimento, fechamento e cotação utilizam estritamente `DATE` no PostgreSQL (`"YYYY-MM-DD"`, `CivilDate` VO no domínio) e nunca `TIMESTAMPTZ`, reservando `TIMESTAMPTZ` UTC exclusivamente para carimbos de auditoria/sessão (`created_at`, `occurred_at`).

### Alternativas Consideradas e Motivo do Descarte
- **`NUMERIC(15, 2)` fixo no banco e strings decimais no app:** Impede suporte nativo uniforme a moedas com 0 ou 3 casas decimais (RF-065) sem perda ou conversão extra e exige biblioteca big-decimal externa em toda soma simples no frontend/backend.
- **`DOUBLE PRECISION` / JS `number` decimal:** Violaria explicitamente RNF-006 e causaria divergências de centavos em conciliações e DRE.
- **Alocação do centavo residual na última parcela:** Descartada por decisão PD-05 Opção A do PO (alocação na 1ª parcela reflete o comportamento padrão das adquirentes brasileiras).

### Consequências e Mitigações
- **Positivas:** Zero erro de ponto flutuante; somas agregadas em SQL (`SUM(amount_minor)`) são exatas e extremamente rápidas em `BIGINT`; imune a bugs de fuso horário em vencimentos.
- **Negativas / Riscos:** Conversão de exibição exige sempre conhecer `currency_code` (para saber `minor_units`), e `BIGINT` no driver `postgres.js` retorna `string` por padrão caso não seja parseado com cuidado.
- **Mitigação:** Mapper tipado no Drizzle converte `BIGINT` para `Money` VO / `SafeInt` com validação de limite (`10^14`); `packages/money` centraliza formatação e parsing para ambos backend e frontend.

---

## ADR-004: Arquitetura de Monorepo Workspace Compartilhando Domínio Monetário e Contratos Zod

- **Status:** Proposto para Aprovação (Alinhado à Decisão PO #1 e RNF-015)
- **Data:** 2026-11-27

### Contexto
Backend (Deno + Hono) e Frontend (React + Vite) evoluirão em paralelo e precisam compartilhar exatamente as mesmas regras de precisão monetária, catálogo ISO-4217, códigos de erro de domínio e esquemas de validação HTTP (DTOs).

### Decisão Adotada
Estruturar o repositório como **Monorepo** utilizando **Deno Workspaces** na raiz (`deno.json`) com separação clara em:
- `apps/api`: Backend modular DDD em Deno + Hono + Drizzle ORM.
- `apps/web`: Frontend SPA em React + TypeScript + Vite.
- `packages/money`: Biblioteca pura em TypeScript (sem APIs exclusivas de Deno ou DOM) contendo `Money`, `CurrencyRegistry`, `CivilDate`, cálculo de variação e `splitInstallments`.
- `packages/contracts`: Esquemas Zod (`npm:zod`) para requisições/respostas HTTP, enums de status, códigos de erro padronizados e catálogo de códigos de permissão.

### Alternativas Consideradas e Motivo do Descarte
- **Dois repositórios separados (Polyrepo):** Duplicação inevitável de tipos DTO, risco de divergência entre cálculo monetário/parcelamento exibido no preview do frontend e persistido no backend, e PRs desconexos para cada alteração de contrato.
- **Monorepo apenas com `pnpm`/`Turborepo` em Node.js:** Impediria aproveitar o gerenciamento nativo de workspace do Deno 2.9 já escolhido para o backend.

### Consequências e Mitigações
- **Positivas:** Contrato único entre backend e frontend (`packages/contracts`), zero divergência na lógica de centavos/parcelamento (`packages/money`), build e testes coordenados.
- **Negativas / Riscos:** Vite/TypeScript no frontend resolve módulos por padrão via `package.json`/aliases enquanto Deno usa `deno.json`/exports.
- **Mitigação:** Manter `packages/money` e `packages/contracts` em TypeScript padrão (importações explícitas compatíveis e mapeamento de aliases em `tsconfig.json`/`vite.config.ts` apontando para `../../packages/*`), garantindo compilação tanto por `deno check` quanto por `vite build`.

---

## ADR-005: Autenticação Própria (Argon2id + JWT em Memória + Refresh Token Rotation `HttpOnly` + Troca de Organização)

- **Status:** Proposto para Aprovação (Alinhado às Decisões PO #4, #5 e PD-07 Opção A)
- **Data:** 2026-11-27

### Contexto
O sistema exige autenticação própria sem provedores externos obrigatórios (RF-002), hash resistente com salt (RNF-003), suporte a sessões stateless/JWT com revogação segura e capacidade de o mesmo usuário (mesmo e-mail) alternar entre múltiplas organizações com isolamento estrito (PD-07 Opção A).

### Decisão Adotada
1. **Hash de Senha:** **Argon2id** (`m = 65536 KiB`, `t = 3`, `p = 1`, salt aleatório de 16 bytes) para todas as senhas e validação em tempo constante.
2. **Modelo Híbrido Access JWT (Memória) + Refresh Token Rotation (`HttpOnly` Cookie):**
   - **Access Token (JWT):** Curta duração (**15 minutos**), assinado via `HS256` (ou `EdDSA`/Ed25519 com `kid` para rotação de chave), contendo `sub` (`user_id`), `org_id` (`active_organization_id`), `jti`, `iat`, `exp`. Retornado no corpo JSON e mantido **exclusivamente em memória** no React (nunca em `localStorage` ou `sessionStorage`), enviado no header `Authorization: Bearer <token>`.
   - **Refresh Token:** Token opaco de alta entropia (256 bits), armazenado apenas como hash **SHA-256** na tabela `refresh_tokens` (com `family_id`, `active_organization_id`, `expires_at` = 7 dias, `revoked_at`, `replaced_by_id`) e entregue ao browser exclusivamente via cookie `HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`.
   - **Detecção de Reuso:** A cada `POST /api/v1/auth/refresh`, o token anterior é marcado como substituído e um novo par é emitido. Caso um token já rotacionado seja apresentado novamente, toda a `family_id` é imediatamente revogada (mitigando furto de sessão).
3. **Troca Explícita de Organização:** O endpoint `POST /api/v1/auth/switch-organization` valida `organization_memberships` (`status = 'ACTIVE'`), atualiza `active_organization_id` na família de sessão e emite novo Access JWT vinculado estritamente à organização escolhida. Toda requisição autenticada compara o header `X-Organization-Id` (quando enviado) ao `org_id` do JWT; qualquer divergência dispara rejeição `403` e registro de segurança em `audit_logs`.

### Alternativas Consideradas e Motivo do Descarte
- **JWT armazenado em `localStorage`:** Vulnerável a exfiltração direta por qualquer script XSS.
- **JWT de longa duração sem Refresh Token:** Impossibilitaria revogação imediata ao desativar um usuário secundário (RF-003) ou trocar de organização com garantia imediata de estado.
- **Sessão apenas em Cookie para toda a API sem Bearer:** Aumenta superfície CSRF em requisições mutáveis e dificulta integração programática/testes automatizados de API.

### Consequências e Mitigações
- **Positivas:** Combina proteção contra XSS (refresh token inacessível ao JS, access token apenas em memória), proteção contra CSRF (`Authorization: Bearer` não é enviado automaticamente em ataques cross-site), revogação real de sessões e suporte fluido a troca de organização.
- **Negativas / Riscos:** Exige chamada silenciosa a `/auth/refresh` ao recarregar a página (F5) no navegador; requer verificação de `Origin`/`Referer` no endpoint `/auth/refresh` para impedir CSRF de renovação.
- **Mitigação:** Implementar interceptor de refresh único (single-flight queue) no cliente HTTP do React e validar cabeçalho `Origin` + `SameSite=Lax` nas rotas de cookie `/api/v1/auth/*`.

---

## ADR-006: Separação Estrutural entre Obrigações/Planejado (`financial_entries`), Razão Bancário Imutável (`ledger_movements`), Transferências e Faturas

- **Status:** Proposto para Aprovação (Alinhado ao `PROMPT.md` §4 e §6; Decisões PO #6, #7, #8, #9, #10)
- **Data:** 2026-11-27

### Contexto
Modelos simplistas que usam uma única tabela `transactions` para representar despesas planejadas, pagamentos parciais, transferências, aportes em reserva e compras/pagamentos de cartão sofrem inevitavelmente com: sobrescrita do valor planejado pelo realizado, contagem dupla no DRE ao pagar fatura ou transferir dinheiro, perda de histórico ao editar recorrências e mutabilidade silenciosa de saldos.

### Decisão Adotada
Modelar separadamente seis conceitos financeiros rastreáveis por chaves estrangeiras e transações atômicas:
1. **`financial_entries` (Obrigações / Planejado vs. Realizado):** Registra receitas e despesas com `planned_amount_minor` imutável na liquidação (RF-015), `settled_amount_minor` acumulado, `competence_date`, `due_date`, `category_id` e flag `dre_eligible`.
2. **`ledger_movements` (Razão Bancário Imutável / Extrato Efetivo):** Tabela *append-only* de movimentações que efetivamente sensibilizam contas (`ENTRY_SETTLEMENT`, `TRANSFER_OUT`, `TRANSFER_IN`, `INVOICE_PAYMENT`, `RECONCILIATION_ADJUSTMENT`, `REVERSAL`). O saldo da conta é derivado exclusivamente de `initial_balance_minor + SUM(ledger_movements)`. Correções ocorrem apenas via novo lançamento `REVERSAL` ou `RECONCILIATION_ADJUSTMENT` (RF-016).
3. **`transfers`:** Entidade própria representando transferência intra ou inter-contexto, exigindo `description` não vazia quando `source_context_id <> target_context_id` (CHECK no PostgreSQL, RF-018) e gerando atomicamente dois `ledger_movements` (`TRANSFER_OUT` + `TRANSFER_IN`), nunca entrando em `financial_entries` nem no DRE.
4. **`bank_reconciliations`:** Registro auditável de conciliação comparando saldo calculado vs. informado, gerando `ledger_movements` (`RECONCILIATION_ADJUSTMENT`) e, somente quando `impact_mode = 'OPERATIONAL'` (PD-04), criando `financial_entry` elegível ao DRE.
5. **`reserves` & `reserve_movements` (Etapa 4):** Destinação lógica sobre liquidez bancária, sem gerar saída de caixa em `ledger_movements` nem despesa no DRE; quando utilizada para pagar uma despesa real, vincula-se à `financial_entry` correspondente para evitar contagem dupla (RF-038).
6. **`credit_cards`, `credit_card_purchases`, `credit_card_invoices`, `credit_card_invoice_items`, `credit_card_payments` (Etapa 5):** Compras e parcelas nascem em `credit_card_invoice_items` (`dre_eligible = true` na competência do `due_date` da fatura, RF-048). O pagamento da fatura gera apenas `credit_card_payments` + `ledger_movements` (`INVOICE_PAYMENT`), nunca nova despesa. Na rolagem parcial (PD-03), o principal rolado entra na fatura seguinte com `dre_eligible = false`, enquanto juros/multa/IOF entram com `dre_eligible = true`.

### Alternativas Consideradas e Motivo do Descarte
- **Tabela única `transactions` com colunas anuláveis para tudo:** Mistura conceitos de competência, caixa, transferência e crédito; torna o cálculo de saldo dependente de filtros frágeis de status e inviabiliza liquidação parcial limpa com múltiplas datas mantendo o planejado intacto.
- **Armazenar apenas coluna `current_balance` mutável em `accounts`:** Cria segunda fonte de verdade sujeita a dessincronização em falhas parciais e impossibilita consultar saldo histórico em qualquer data de referência (RF-011).

### Consequências e Mitigações
- **Positivas:** Integridade financeira verificável matematicamente; trilha de auditoria completa por construção; zero dupla contagem em cartão, reservas ou transferências; suporte nativo a liquidação parcial e estornos rastreáveis.
- **Negativas / Riscos:** Maior número de tabelas e necessidade de transações atômicas explícitas para sincronizar `ledger_movements` e `financial_entries.settled_amount_minor`.
- **Mitigação:** Toda escrita composta é encapsulada em Casos de Uso executados dentro da `UnitOfWork` transacional, com agregações indexadas `(organization_id, account_id, movement_date)` para manter latência p95 < 300 ms (RNF-009).
