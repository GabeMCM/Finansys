# TASK-006 — Registros de Decisão Arquitetural (Endurecimento de Segurança e Produção em `.gamass.com.br`)

- **Projeto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Demanda:** TASK-006 (Endurecimento Pós-Auditoria `MONOREPO-AUDIT`, Modelo 100% Sem E-mail e Implantação em Produção)
- **Data:** 2026-12-03
- **Responsável:** Solution Architect
- **Documentos Relacionados:**
  - Requisitos Aprovados: [TASK-006-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-006-requirements.md)
  - Arquitetura Etapa 7 / Produção: [TASK-006-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-006-architecture.md)
  - ADRs Anteriores: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md) a [TASK-005-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-005-adr.md)
  - Controle da Demanda: [TASK-006.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-006.md)

---

## Índice de Decisões

| ID | Título | Status | Origem / Regra Associada |
| :--- | :--- | :--- | :--- |
| **ADR-024** | Arquitetura de Convites, Acesso Temporário e Recuperação em 3 Camadas 100% Sem E-mail / Sem SMTP | Proposto para Aprovação | `PD-01` (Opção C), `CRÍTICO-01`, `ALTO-02`, `RF-074`–`RF-076`, `RNF-050`, `RNF-051` |
| **ADR-025** | Endurecimento HTTP de Borda: Proxy Confiável, Validação `INET`, Rate Limit em Auth, `bodyLimit` em Duas Faixas, `secureHeaders` e `CORS_ORIGIN` Multi-Origem | Proposto para Aprovação | `PD-06` (Opção A), `ALTO-01`, `ALTO-02`, `MÉDIO-01`, `RF-082.2`, `RNF-048`, `RNF-049` |
| **ADR-026** | Proibição Absoluta de Fallback Cambial Silencioso `1:1`, Unificação na Consolidação Oficial da Etapa 6, Coordenação por Advisory Lock e Timezone Organizacional | Proposto para Aprovação | `PD-04` (Opção A), `PD-05` (Opção A), `ALTO-03`, `MÉDIO-02`, `MÉDIO-03`, `BAIXO-01`, `RF-077`–`RF-080`, `RNF-053` |
| **ADR-027** | Implantação Containerizada em `.gamass.com.br`, Bloqueio de Credenciais Padrão e Política de Backup Rotativo `7d/4w/6m` | Proposto para Aprovação | `PD-02` (Opção A), `PD-03` (Opção A), `CRÍTICO-01`, `RF-081`, `RF-082.1`, `RNF-047`, `RNF-052` |

---

## ADR-024: Arquitetura de Convites, Acesso Temporário e Recuperação em 3 Camadas 100% Sem E-mail / Sem SMTP

- **Status:** Proposto para Aprovação
- **Data:** 2026-12-03

### Contexto
A auditoria `MONOREPO-AUDIT` (`CRÍTICO-01`) apontou que [mailer.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/identity/infrastructure/mailer.ts) (`InMemoryOrLogMailer`) descarta silenciosamente convites e tokens de recuperação em produção, enquanto a interface informa falsamente que um e-mail foi enviado. Adicionalmente (`ALTO-02`), as rotinas de `refresh`, `resetPassword` e `acceptInvitation` leem tokens sem bloqueio pessimista (`FOR UPDATE`), permitindo janela de corrida em requisições simultâneas. Por decisão aprovada pelo PO (`PD-01` Opção C), o sistema operará **100% sem servidor SMTP e sem qualquer envio de e-mail**, mantendo simplicidade de uso sem sacrificar segurança.

### Decisão Adotada
1. **Remoção Definitiva de `MailerPort` e do Fluxo Fantasma `forgotPassword`:**
   - Excluir [mailer.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/identity/infrastructure/mailer.ts) e remover qualquer injeção de `mailer` em `AuthService`, `OrganizationAdminService` e [app.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/app.ts).
   - Substituir `POST /api/v1/auth/password/forgot` pela tela honesta de recuperação em 3 camadas sem e-mail (`RF-075.1`).
   - O campo `email` passa a atuar exclusivamente como identificador único de login na UI e no banco.
2. **Entrada de Membros em Duas Modalidades na Tela de Equipe (`RF-074`):**
   - **Modalidade Padrão — Link Único Copiável (`72h`):** `POST /organizations/current/invitations` retorna `inviteToken` e `invitePath` (`/invite/<token>`) **uma única vez** na resposta `201` para cópia em 1 clique. Armazena apenas `token_hash` (SHA-256).
   - **Modalidade Direta — Senha Temporária (`24h`) com Troca Obrigatória (`RF-074.2`):** `POST /organizations/current/members/direct` cria usuário novo com senha temporária forte aleatória (16 chars Base32/alphanum sem ambíguos), `users.must_change_password = true`, `temporary_password_expires_at = now() + 24h`, retornada **uma única vez**.
   - **Proteção Multi-Tenant:** Se o identificador informado no cadastro direto já pertencer a uma conta existente em outra organização, o endpoint **nunca** redefine senha nem sobrescreve o usuário — emite automaticamente apenas um link único de convite (`mode: "INVITATION_LINK_REQUIRED"`).
   - **Bloqueio Estrito no 1º Acesso:** No `login`, usuário com `must_change_password = true` não recebe `accessToken` pleno nem `refresh_token`; recebe apenas um `challengeToken` JWT de 10 minutos com claim `purpose: "FIRST_ACCESS_PASSWORD_CHANGE"` rejeitado por `verifyAccessToken` em todas as rotas financeiras, liberando exclusivamente `POST /auth/first-access/change-password`.
3. **Recuperação de Senha em 3 Camadas Sem E-mail (`RF-075`):**
   - **Camada 1 — 6 Códigos Pessoais de Recuperação (`user_recovery_codes`):** Gerados na criação da conta (`register`, `acceptInvitation` de novo usuário, `first-access/change-password`) e regeneráveis mediante senha atual no perfil (`POST /auth/recovery-codes/regenerate`). Formato `XXXX-XXXX-XXXX` (60 bits de entropia sem caracteres ambíguos), armazenados com `code_hash = SHA-256("${userId}:${normalizedCode}")` sob PostgreSQL 18 RLS fail-closed (`user_id = app_current_user_id()`) e `REVOKE DELETE`. Consumidos em `POST /auth/recovery-codes/redeem`.
   - **Camada 2 — Link Único Assistido pelo Proprietário (`1h`):** `POST /organizations/current/members/:membershipId/password-reset-link` emite token de uso único (1h) para membro ativo, **bloqueando a emissão com `422`** caso o usuário pertença a mais de uma organização (`RF-075.2`).
   - **Camada 3 — Comando Local de Emergência no Servidor (CLI):** `deno task recovery:reset-link --email=...` (`apps/api/src/cli/emergency-reset.ts`), executável apenas por quem tem acesso administrativo à máquina do servidor, insere token de 1h (`issue_source = 'LOCAL_CLI'`), audita via `record_security_audit_log` sem expor segredos e imprime o link somente no `stdout` do operador.
4. **Atomicidade Pessimista e Revogação de Sessões (`ALTO-02`, `RF-076`):**
   - Aplicar `SELECT ... FOR UPDATE` dentro das transações de `AuthService.refresh` (`refresh_tokens`), `AuthService.resetPassword` (`password_reset_tokens` + `users`), `AuthService.redeemRecoveryCode` (`users` + `user_recovery_codes`), `AuthService.completeFirstAccessPasswordChange` (`users`) e `OrganizationAdminService.acceptInvitation` (`organization_invitations`).
   - Toda redefinição ou conclusão de 1º acesso revoga imediatamente todos os `refresh_tokens` ativos do usuário e registra auditoria sem jamais gravar token, link, código ou senha temporária em texto claro.

### Alternativas Consideradas e Motivo do Descarte
- **Configurar servidor SMTP externo (Resend/SES/Postmark):** Descartado expressamente pelo Product Owner para eliminar custo operacional, configuração DNS/SPF/DKIM e atrito de caixa de spam em uso pessoal/pequena empresa.
- **Armazenar recovery codes com Argon2id sequencial em 6 linhas:** Rejeitado porque verificar até 6 hashes Argon2id dentro de uma transação com `FOR UPDATE` manteria a linha do usuário bloqueada por ~400–600 ms. O uso de 60 bits de entropia criptográfica com hash SHA-256 saltado pelo `user_id`, combinado com rate limit rigoroso (`5` tentativas / `15 min`), mantém verificação instantânea em sub-milissegundo com mesma resistência prática a brute force e rainbow tables.

### Consequências e Mitigações
- **Positivas:** Autossuficiência total de onboarding e recuperação sem SMTP; zero condição de corrida na rotação de sessão e consumo de segredos de uso único; proteção completa de contas multi-tenant.
- **Negativas / Riscos:** O usuário precisa copiar/guardar os códigos pessoais no onboarding; administradores precisam encaminhar links pelo WhatsApp/pessoalmente.
- **Mitigação:** UI com botão de copiar em 1 clique + download de arquivo `.txt` seguro e banner discreto no perfil lembrando quantos códigos restam.

---

## ADR-025: Endurecimento HTTP de Borda: Proxy Confiável, Validação `INET`, Rate Limit em Auth, `bodyLimit` em Duas Faixas, `secureHeaders` e `CORS_ORIGIN` Multi-Origem

- **Status:** Proposto para Aprovação
- **Data:** 2026-12-03

### Contexto
A revisão `MONOREPO-AUDIT` identificou três brechas de HTTP/borda:
1. (`ALTO-01`) [rate-limit.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/shared/http/rate-limit.ts) confia cegamente em `X-Forwarded-For` / `X-Real-IP` permitindo bypass via spoofing, [auth.routes.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/identity/interface/http/auth.routes.ts) passa `x-real-ip` cru para coluna PostgreSQL `INET` (risco de erro `22P02`) e faltam limites em `/auth/refresh` e `/auth/password/reset`;
2. (`ALTO-02`) Ausência de `bodyLimit` HTTP antes do parsing em memória;
3. (`MÉDIO-01` + `PD-06`) Ausência de `secureHeaders` e suporte limitado a única string em `CORS_ORIGIN` (quebrando checagem de origem em `/auth/refresh` com múltiplos subdomínios `.gamass.com.br`).

### Decisão Adotada
1. **Resolução Segura de IP Real com `TRUSTED_PROXY_IPS` e Validação `INET`:**
   - Capturar o endereço real do socket via `Deno.serve` `(req, info) => app.fetch(req, { remoteAddr })` em [main.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/main.ts).
   - Somente quando `remoteAddr` corresponder a um IP/CIDR listado em `TRUSTED_PROXY_IPS`, resolver o IP cliente percorrendo `X-Forwarded-For` da direita para a esquerda até o primeiro IP não pertencente a `TRUSTED_PROXY_IPS` (ou `X-Real-IP`); caso contrário, ignorar completamente cabeçalhos de proxy e usar `remoteAddr`.
   - Validar estritamente a sintaxe IPv4/IPv6 antes de persistir em `refresh_tokens.ip_address` (`INET`), convertendo valores inválidos ou ausentes para `null` no banco.
2. **Rate Limit Dedicado para Autenticação, Refresh e Recuperação:**
   - Aplicar `strictRateLimit` em `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/password/reset`, `POST /auth/first-access/change-password`, `POST /auth/recovery-codes/regenerate`, `POST /organizations/current/members/direct` e `POST /organizations/current/members/:membershipId/password-reset-link`.
   - Aplicar `recoveryRateLimit` ainda mais restritivo (`5 req / 15 min` por IP e `5 req / 15 min` por par IP+email normalizado) em `POST /auth/recovery-codes/redeem`.
   - Retornar `429 RATE_LIMITED` com cabeçalhos `Retry-After` e mensagem humana em português (`RF-083`).
3. **`bodyLimit` HTTP em Duas Faixas (`RNF-049`):**
   - Limite global padrão de **1 MiB** (`1_048_576` bytes) nas rotas `/api/v1/*` JSON, e limite específico de **12 MiB** (`12_582_912` bytes) apenas para `POST /api/v1/entries/:entryId/attachments` (comprovantes de até 10 MB + overhead multipart). Excesso retorna `413 PAYLOAD_TOO_LARGE` no envelope JSON padrão.
4. **Cabeçalhos de Segurança e CORS Multi-Origem (`PD-06` Opção A):**
   - Adicionar middleware `secureHeaders` em `*` na API (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, e HSTS quando `COOKIE_SECURE=true`) + cabeçalhos complementares para a SPA React no NGINX.
   - `CORS_ORIGIN` passa a aceitar lista separada por vírgula (normalizada via `parseAllowedOrigins`), proibindo `*` e exigindo `https://` quando `APP_ENV=production`. Tanto o middleware `cors()` quanto o guard de `Origin` em `POST /auth/refresh` validam contra esse conjunto exato.

### Alternativas Consideradas e Motivo do Descarte
- **Confiar sempre no primeiro IP de `X-Forwarded-For`:** Permite triviais bypasses de rate-limit enviando cabeçalho forjado diretamente no ataque.
- **Armazenar rate limit em Redis separado:** Adicionaria novo serviço stateful desnecessário no estágio atual em único host `.gamass.com.br`; buckets em memória com limpeza determinística + eventual bloqueio por IP/conta atendem com zero infraestrutura extra.

### Consequências e Mitigações
- **Positivas:** Proteção robusta contra brute force, DoS por payloads gigantes, clickjacking, MIME sniffing e CSRF/CORS indevido em múltiplos subdomínios `.gamass.com.br`.
- **Negativas / Riscos:** Requer que `TRUSTED_PROXY_IPS` corresponda à sub-rede Docker do NGINX.
- **Mitigação:** Definir sub-rede fixa no `docker-compose.yml` (`172.28.0.0/24`) com default explícito coerente na documentação de deploy.

---

## ADR-026: Proibição Absoluta de Fallback Cambial Silencioso `1:1`, Unificação na Consolidação Oficial da Etapa 6, Coordenação por Advisory Lock e Timezone Organizacional

- **Status:** Proposto para Aprovação
- **Data:** 2026-12-03

### Contexto
Quatro falhas de integridade de dados e confiabilidade foram detectadas:
1. (`ALTO-03`) [balance-summary-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/balance-summary-service.ts) (`safeFallbackOnMissingFx = true`), [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts) (`convertToBaseInTx`) e [commitment-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/commitment-service.ts) mascaram ausência de cotação assumindo proporção `1:1` silenciosa;
2. (`ALTO-03`) A rota legada `GET /contexts/consolidated/summary` e a tela [ConsolidatedPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/overview/ConsolidatedPage.tsx) operam com loops N+1 e ignoram cartões de crédito em paralelo a `GET /reporting/consolidated` e [ConsolidatedAnalyticsPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/reporting/ConsolidatedAnalyticsPage.tsx);
3. (`MÉDIO-02` / `MÉDIO-03`) Falta lock distribuído no [operational-window-job.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/operational-window-job.ts), `FX_SYNC_ENABLED` não aciona/isola nenhum scheduler em [main.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/main.ts), e [AnnualCyclesPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/planning/AnnualCyclesPage.tsx) / [currency-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/currency/application/currency-service.ts) usam UTC/relógio local em vez do timezone da organização;
4. (`BAIXO-01`) Testes automatizados dependem da data corrente (`CivilDate.today` / `new Date()`).

### Decisão Adotada
1. **Fim Total de Fallback `1:1` (`PD-04` Opção A):**
   - **Operações Transacionais:** Remover o `catch` que retornava `rate: "1.00000000"` em `LedgerService.convertToBaseInTx` e `CommitmentService` — ausência de cotação passa a falhar explicitamente com `EXCHANGE_RATE_NOT_FOUND` (`422`) em português claro.
   - **Painéis, 4 Saldos e Consolidador:** Remover `safeFallbackOnMissingFx` como disfarce `1:1` em `BalanceSummaryService`. Quando faltar taxa para converter uma conta/reserva/item de outra moeda para a moeda-alvo, o montante **não entra na soma convertida**, é preservado em `unconvertedItems[]` / `currencyBreakdowns[]` com valor original e gera `MissingExchangeRateDto` + `FinancialWarning` (`code: "FX_RATE_MISSING"`) exibido de forma destacada na UI com atalho para `/currencies`.
2. **Unificação da Visão Consolidada na Etapa 6 (`PD-05` Opção A):**
   - Na UI ([AppShell.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/layout/AppShell.tsx), [App.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/app/App.tsx)): apontar a navegação principal para `/reports/consolidated` e redirecionar `/consolidated` para `/reports/consolidated`, aposentando `ConsolidatedPage.tsx`.
   - Na API: manter `GET /api/v1/reporting/consolidated` como fonte oficial e marcar `GET /api/v1/contexts/consolidated/summary` como `@deprecated` (com header HTTP `Deprecation: true`), substituindo sua query N+1 legada por delegação direta ao motor consolidado unificado (que já contabiliza cartões de crédito, elimina transferências intercontexto e não faz fallback `1:1`), além de eliminar consultas N+1 em `BalanceSummaryService.getConsolidatedBalancesSummary`.
3. **Coordenação Única por PostgreSQL Advisory Lock e Controle `FX_SYNC_ENABLED`:**
   - Criar helper `withAdvisoryLock(adminUrl, lockKey, work)` usando `pg_try_advisory_lock` em conexão dedicada da sessão durante rotinas periódicas.
   - Aplicar em `OperationalWindowService.runDailySweep` e no novo `DailyFxSyncService` (iniciado em `main.ts` exclusivamente quando `config.FX_SYNC_ENABLED === true && config.APP_ENV !== "test"`).
4. **Timezone Organizacional e Relógio Injetável para Testes Determinísticos (`BAIXO-01`):**
   - Substituir `new Date().getFullYear()` em `AnnualCyclesPage.tsx`, `ProjectionsSimulatorPage.tsx` e `CurrenciesPage.tsx` por `currentOrganizationYear(timezone)` / `todayCivilDate(timezone)` utilizando o fuso horário da organização/contexto ativo.
   - `CurrencyService` resolve `CivilDate.today(orgTimezone)` dentro de `tx` (e `"America/Sao_Paulo"` para fechamento PTAX no scheduler global).
   - Introduzir porta `ClockPort` injetável em `AppDependencies` (default relógio real) para que toda a suíte de testes utilize datas fixas controladas (`RNF-053`).

### Alternativas Consideradas e Motivo do Descarte
- **Bloquear 100% da renderização do Dashboard/Consolidador ao faltar 1 cotação (`PD-04` Opção B):** Impediria o usuário de consultar o restante do patrimônio brasileiro quando apenas uma conta secundária em moeda exótica estivesse sem taxa.
- **Usar tabela de lock cron manual sem PostgreSQL advisory lock:** Deixaria locks órfãos em crash/OOM kill; `pg_try_advisory_lock` em sessão PostgreSQL é automaticamente liberado pelo kernel do banco se o processo cair.

### Consequências e Mitigações
- **Positivas:** Exatidão financeira garantida sem valores fantasmas `1:1`; zero divergência entre telas consolidadas; eliminação de queries N+1 e de execuções duplicadas em escala/restart; suíte de testes 100% imune a virada de mês/ano.
- **Negativas / Riscos:** Liquidações em conta de moeda diferente da moeda base da organização agora exigem cotação cadastrada previamente.
- **Mitigação:** Mensagem humana orientando o cadastro na tela de Moedas e Cotações (com taxa manual em 1 clique).

---

## ADR-027: Implantação Containerizada em `.gamass.com.br`, Bloqueio de Credenciais Padrão e Política de Backup Rotativo `7d/4w/6m`

- **Status:** Proposto para Aprovação
- **Data:** 2026-12-03

### Contexto
A migração [0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql) cria a role `finance_app` com senha padrão `finance_app_dev_password`, não existem artefatos Docker/NGINX de produção para `.gamass.com.br`, nem estratégia automatizada de backup e restauração para o PostgreSQL 18 e os anexos de comprovantes (`STORAGE_DIR`).

### Decisão Adotada
1. **Proteção de Credenciais e Fail-Fast na Inicialização (`PD-03` Opção A):**
   - Em `loadConfig()` ([env.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/config/env.ts)), quando `APP_ENV === "production"`, exigir validação rígida e **recusar iniciar** caso:
     - `DATABASE_URL` contenha `finance_app_dev_password`, senhas triviais (`postgres`, `password`, `admin`, `123456`) ou não tenha senha;
     - `JWT_SECRET` contenha `"dev-only"`, possua menos de 32 caracteres ou baixa entropia;
     - `COOKIE_SECURE !== true`;
     - `CORS_ORIGIN` contenha `"*"` ou origens sem `https://`.
   - Fornecer script `deploy/scripts/bootstrap-db-secrets.sh` para rotacionar a senha da role `finance_app` no PostgreSQL 18 durante o provisionamento/subida usando secret de ambiente sem expor credencial em SQL versionado.
2. **Arquitetura Containerizada Multi-Stage e Proxy Reverso NGINX:**
   - `deploy/docker/Dockerfile.api`: runtime Deno em usuário não privilegiado (`deno`), `HEALTHCHECK` em `/api/v1/health/live`, volume persistente para `STORAGE_DIR` e encerramento gracioso (`SIGTERM`).
   - `deploy/docker/Dockerfile.web`: build Vite/TypeScript em Node 22 LTS + imagem final `nginx:1.27-alpine` não-root servindo SPA estática.
   - `deploy/nginx/nginx.conf`: proxy HTTPS/TLS para subdomínios `.gamass.com.br`, redirecionamento 80→443, `client_max_body_size 12m`, encaminhamento `X-Real-IP` / `X-Forwarded-For` sobre sub-rede interna fixa (`172.28.0.0/24`) e cabeçalhos de segurança.
   - `deploy/docker-compose.yml`: orquestra `postgres` (`postgres:18-alpine`), job `migrate`, `api`, `web`, `proxy` e serviço agendado `backup`.
3. **Política de Backup Diário com Retenção Rotativa `7d / 4w / 6m` e Restore Verificável (`PD-02` Opção A):**
   - `deploy/scripts/backup.sh`: executa diariamente de madrugada (`03:00` `America/Sao_Paulo`), realizando `pg_dump --format=custom --no-owner --no-privileges` (snapshot transacional consistente sem bloquear escrita) + `tar.gz` atômico do `STORAGE_DIR` + arquivo `SHA256SUMS`, com rotação automática em `daily/` (7), `weekly/` (4) e `monthly/` (6).
   - `deploy/scripts/restore.sh`: valida `sha256sum -c`, restaura banco em destino limpo ou banco de validação (`pg_restore --clean --if-exists --no-owner --no-privileges`), restaura `STORAGE_DIR`, verifica que `finance_app` continua sem `BYPASSRLS` e todas as tabelas críticas têm `FORCE ROW LEVEL SECURITY`, e executa smoke check de integridade.

### Alternativas Consideradas e Motivo do Descarte
- **Alterar `0001_initial_foundation.sql` já executada para remover a senha de dev:** Quebraria ambientes que executaram a `0001` e violaria imutabilidade de histórico de migrações. A rotação no bootstrap + bloqueio fail-fast em produção no `loadConfig()` protegem tanto instalações novas quanto existentes.
- **Manter apenas 7 dias corridos de backup (`PD-02` Opção B):** Insuficiente para detecção tardia de erros operacionais em fechamentos mensais; a pirâmide `7d/4w/6m` cobre 6 meses consumindo apenas 17 conjuntos de arquivos.

### Consequências e Mitigações
- **Positivas:** Subida reproduzível em `.gamass.com.br`, impossibilidade física de deploy acidental com credenciais de desenvolvimento e recuperação comprovada de dados financeiros e anexos.
- **Negativas / Riscos:** Requer provisionamento inicial do arquivo `.env.production` e certificados TLS no host antes do primeiro `docker compose up`.
- **Mitigação:** Entregar `.env.production.example` documentado e runbook operacional passo a passo para o primeiro deploy e testes de restore.
