# TASK-006 — Arquitetura Técnica: Endurecimento de Segurança, Fluxo 100% Sem E-mail e Produção (`.gamass.com.br`)

- **ID da Demanda:** TASK-006
- **Natureza:** Endurecimento Pós-Auditoria (`MONOREPO-AUDIT`), Modelo Sem SMTP, Integridade Cambial/Temporal e Implantação em Produção
- **Status:** Proposta Arquitetural para Aprovação do PO (`WAITING_APPROVAL`)
- **Data:** 2026-12-03
- **Responsável:** Solution Architect
- **Referências:**
  - Requisitos Aprovados: [TASK-006-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-006-requirements.md)
  - ADRs TASK-006: [TASK-006-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-006-adr.md) (`ADR-024` a `ADR-027`)
  - Controle da Demanda: [TASK-006.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-006.md)

---

## 1. Visão Geral e Mapeamento dos Achados (`MONOREPO-AUDIT`)

Esta especificação resolve todos os **8 apontamentos** do parecer `CHANGES_REQUESTED` da revisão `MONOREPO-AUDIT`, implementando integralmente as **6 Decisões de Produto aprovadas pelo PO (`PD-01` Opção C e `PD-02` a `PD-06` Opção A)** sem quebrar nenhum requisito funcional das Etapas 1 a 6.

| Origem (`MONOREPO-AUDIT` / PO) | Causa Atual Verificada no Código | Solução Arquitetural (`TASK-006`) |
| :--- | :--- | :--- |
| **`CRÍTICO-01` (Sem E-mail / SMTP)** | `MailerPort` (`InMemoryOrLogMailer`) descarta e-mails em produção; `/auth/password/forgot` promete e-mail inexistente; convites não retornam link à UI (`createInvitation` descarta `inviteToken` em `org-admin.routes.ts:75`). | Remoção definitiva de `mailer.ts` e `/auth/password/forgot`. `PD-01` Opção C: Link de convite copiável (`72h`) + Cadastro direto com senha temporária (`24h` + troca obrigatória via `challengeToken`) + Recuperação em 3 camadas (6 códigos pessoais `user_recovery_codes`, link assistido 1h pelo Proprietário, CLI local de emergência). |
| **`CRÍTICO-01` (Deploy / Backup / `finance_app`)** | `0001` cria role com `finance_app_dev_password`; `env.ts` aceita defaults em não-produção sem guard extra de credenciais fracas; faltam `Dockerfile*`, `docker-compose.yml`, `nginx.conf`, `backup.sh`/`restore.sh`. | Fail-fast em `loadConfig()` para `APP_ENV=production`; script `bootstrap-db-secrets.sh`; artefatos multi-stage Docker/NGINX para `.gamass.com.br` + backup diário com retenção `7d/4w/6m` e restore testável (`PD-02`, `PD-03`). |
| **`ALTO-01` (Rate Limit / IP / Rotas Auth)** | `rate-limit.ts` confia cegamente em `x-forwarded-for`; `auth.routes.ts` passa `x-real-ip` cru para coluna `INET` do PostgreSQL; `/auth/refresh` e `/auth/password/reset` sem `strictRateLimit`. | Resolução de IP real via `Deno.serve` `remoteAddr` + `TRUSTED_PROXY_IPS` (CIDR) + validação estrita `INET`; `strictRateLimit` + `recoveryRateLimit` em todas as rotas de sessão, convite e recuperação. |
| **`ALTO-02` (Concorrência & `bodyLimit`)** | `AuthService.refresh`, `resetPassword` e `OrganizationAdminService.acceptInvitation` consultam tokens sem `.for("update")`; não há `bodyLimit` HTTP. | Row lock pessimista `.for("update")` em `refresh_tokens`, `password_reset_tokens`, `user_recovery_codes`, `users` e `organization_invitations`; `bodyLimit` de `1 MiB` (API JSON) e `12 MiB` (anexos) retornando `413 PAYLOAD_TOO_LARGE`. |
| **`ALTO-03` (Câmbio `1:1` & Legado N+1)** | `BalanceSummaryService` (`safeFallbackOnMissingFx=true`), `LedgerService.convertToBaseInTx` e `CommitmentService` assumem `1:1` quando falta taxa; `/contexts/consolidated/summary` e `ConsolidatedPage` omitem cartões e usam N+1. | Proibição total de `1:1` (`PD-04`): erro `422` em operações pontuais e omissão segura + aviso `FX_RATE_MISSING` com moeda original preservada em painéis/consolidações. Depreciação de `/contexts/consolidated/summary` e redirecionamento para Consolidador Etapa 6 (`PD-05`) sem N+1. |
| **`MÉDIO-01` (`secureHeaders` & CORS)** | Sem cabeçalhos de segurança web em `app.ts`; `CORS_ORIGIN` e `/auth/refresh` aceitam apenas string única exata. | Middleware `secureHeaders` em `app.ts` e no NGINX; parser `parseAllowedOrigins` para lista CSV (`PD-06`), proibindo `*` em produção e validando origem em `cors()` e `/auth/refresh`. |
| **`MÉDIO-02` (`FX_SYNC_ENABLED` & Job Lock)** | `config.FX_SYNC_ENABLED` existe em `env.ts` mas não é usado; `OperationalWindowService.runDailySweep` roda sem lock entre instâncias. | `pg_try_advisory_lock` compartilhado em `OperationalWindowService` e novo `DailyFxSyncService` disparado apenas quando `FX_SYNC_ENABLED=true`. |
| **`MÉDIO-03` & `BAIXO-01` (Timezone & Testes)** | `AnnualCyclesPage`, `ProjectionsSimulatorPage`, `CurrenciesPage` e `CurrencyService` usam `new Date().getFullYear()` ou `CivilDate.today()` (UTC); testes usam `CivilDate.today()` / `new Date()`. | Helper `currentOrganizationYear(tz)` no frontend; `CurrencyService` usando `organizations.defaultTimezone` (e `America/Sao_Paulo` na PTAX); `ClockPort` injetável em `AppDependencies` e datas fixas determinísticas em toda a suíte de testes. |

---

## 2. Arquitetura de Borda e Topologia de Produção (`.gamass.com.br`)

```mermaid
flowchart LR
    Internet["Navegador HTTPS (.gamass.com.br)"] -->|"TLS 1.2/1.3 (443)"| Proxy["NGINX Edge Proxy (deploy/nginx/nginx.conf)"]

    subgraph DockerInternal["Rede Docker Isolada (Subnet 172.28.0.0/24)"]
        Proxy -->|"/* (Static SPA)"| Web["Container web (nginx:alpine não-root, React dist)"]
        Proxy -->|"/api/* + X-Real-IP / X-Forwarded-For (172.28.0.10)"| Api["Container api (Deno não-root :8000)"]
        Api -->|"role finance_app (RLS FORCE)"| Pg["PostgreSQL 18 (Volume pg_data)"]
        Api -->|"Anexos <= 10MB"| Storage["Volume attachments_data (STORAGE_DIR)"]
        Backup["Cron / Serviço backup (03:00 BRT)"] -->|"pg_dump --format=custom"| Pg
        Backup -->|"tar.gz (:ro)"| Storage
        Backup -->|"Retenção 7d / 4w / 6m + SHA256"| BackupsVol["Volume backups_data"]
    end
```

### Mapa de Novos Arquivos e Alterações Estruturais

```text
packages/contracts/src/
├── common/
│   ├── envelope.ts            # + FinancialWarningCode "FX_RATE_MISSING" + MissingExchangeRateDtoSchema
│   └── errors.ts              # + ErrorCode "PAYLOAD_TOO_LARGE", "PASSWORD_CHANGE_REQUIRED", "INVALID_RECOVERY_CODE"
├── auth.ts                    # + mustChangePassword em UserSummaryDto; FirstAccessChallengeResponseSchema;
│                              #   CompleteFirstAccessPasswordRequestSchema; RecoveryCodesStatusDtoSchema;
│                              #   RedeemRecoveryCodeRequestSchema; RegenerateRecoveryCodesRequestSchema;
│                              #   RecoveryCodesBatchDtoSchema; remoção de ForgotPasswordRequestSchema
├── organization.ts            # + CreateInvitationResponseSchema (inviteToken, invitePath);
│                              #   DirectCreateMemberRequestSchema / ResponseSchema;
│                              #   IssueMemberResetLinkResponseSchema; @deprecated em ConsolidatedContextsSummaryDto
├── reserves.ts                # + unconvertedItems e missingExchangeRates em Context/ConsolidatedFourBalancesSummaryDto
└── reporting.ts               # + missingExchangeRates em ExecutiveDashboardDto / DreReportDto / ConsolidatedReportDto

apps/api/
├── drizzle/
│   └── 0006_hardening_no_email_stage7.sql
└── src/
    ├── cli/
    │   └── emergency-reset.ts                # Comando local seguro (Camada 3)
    ├── config/
    │   └── env.ts                            # TRUSTED_PROXY_IPS, CORS_ORIGIN multi-origem, validação fail-fast em produção
    ├── shared/
    │   ├── domain/clock.ts                   # ClockPort + SystemClock para determinismo em testes
    │   ├── db/advisory-lock.ts               # Helper pg_try_advisory_lock / pg_advisory_unlock
    │   └── http/
    │       ├── client-ip.ts                  # Proxy confiável (CIDR) + validação estrita IPv4/IPv6 para INET
    │       ├── body-limit.ts                 # Limite 1 MiB JSON e 12 MiB multipart anexos -> 413 PAYLOAD_TOO_LARGE
    │       ├── rate-limit.ts                 # Buckets por IP confiável + composição IP/email + headers X-RateLimit-*
    │       └── security-headers.ts           # secureHeaders API + HSTS condicional em COOKIE_SECURE=true
    └── modules/
        ├── identity/                         # Remoção de mailer.ts; fluxos sem e-mail, FOR UPDATE, challengeToken
        ├── currency/                         # DailyFxSyncService (FX_SYNC_ENABLED + advisory lock + America/Sao_Paulo)
        ├── organization/                     # Depreciação + delegação de /contexts/consolidated/summary
        ├── ledger/                           # Remoção de catch 1:1 em convertToBaseInTx
        ├── planning/                         # Advisory lock em OperationalWindowService + remoção catch 1:1
        ├── reserves/                         # Remoção de safeFallbackOnMissingFx 1:1 + batching em BalanceSummaryService
        └── reporting/                        # FxBatchResolver safe reporting mode sem 1:1 (FX_RATE_MISSING)

apps/web/src/
├── features/auth/                            # Login 1º acesso obrigatório, Register c/ modal de 6 códigos,
│                                             # AcceptInvite c/ 6 códigos, ForgotResetPasswordPage 100% sem e-mail
├── features/settings/
│   ├── TeamPermissionsPage.tsx               # Convite copiável + criação direta senha temporária + link reset 1h
│   └── ProfileSettingsPage.tsx               # Gestão e regeneração dos 6 Códigos Pessoais de Recuperação
├── features/planning/                        # AnnualCyclesPage & ProjectionsSimulatorPage com timezone organizacional
├── features/currencies/                      # CurrenciesPage com timezone organizacional
├── features/overview/                        # Redirecionamento /consolidated -> /reports/consolidated
└── shared/                                   # AppShell link /reports/consolidated + humanizeError.ts + Alertas FX_RATE_MISSING

deploy/
├── .env.production.example
├── docker-compose.yml
├── docker/
│   ├── Dockerfile.api
│   └── Dockerfile.web
├── nginx/
│   └── nginx.conf
└── scripts/
    ├── bootstrap-db-secrets.sh
    ├── backup.sh
    └── restore.sh
```

---

## 3. Modelagem de Banco e Migração `0006_hardening_no_email_stage7.sql`

### 3.1. Diagrama Relacional de Identidade e Recuperação

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "sessoes"
    users ||--o{ password_reset_tokens : "links reset 1h"
    users ||--o{ user_recovery_codes : "6 codigos uso unico (RLS)"
    organizations ||--o{ organization_invitations : "links convite 72h"

    users {
        uuid id PK
        text email UK
        text password_hash
        boolean must_change_password
        timestamptz temporary_password_expires_at
        uuid temporary_password_issued_by_user_id
        uuid temporary_password_org_id
    }
    user_recovery_codes {
        uuid id PK
        uuid user_id FK
        uuid batch_id
        text code_hash UK_per_user
        timestamptz used_at
        timestamptz revoked_at
        timestamptz created_at
    }
    password_reset_tokens {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        uuid issued_by_user_id
        uuid issued_organization_id
        text issue_source "ADMIN_LINK | LOCAL_CLI"
        timestamptz expires_at
        timestamptz used_at
    }
```

### 3.2. Especificação SQL da Migração `0006_hardening_no_email_stage7.sql`

1. **Extensão em `users` para Senha Temporária e Troca Obrigatória no 1º Acesso (`RF-074.2`):**
   ```sql
   ALTER TABLE users
     ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false,
     ADD COLUMN IF NOT EXISTS temporary_password_expires_at TIMESTAMPTZ,
     ADD COLUMN IF NOT EXISTS temporary_password_issued_by_user_id UUID REFERENCES users(id),
     ADD COLUMN IF NOT EXISTS temporary_password_org_id UUID REFERENCES organizations(id);

   ALTER TABLE users
     ADD CONSTRAINT users_temp_pass_flag_chk CHECK (
       temporary_password_expires_at IS NULL OR must_change_password = true
     );
   ```

2. **Rastreabilidade de Origem em `password_reset_tokens` (`RF-075.2`, `RF-075.4`):**
   ```sql
   ALTER TABLE password_reset_tokens
     ADD COLUMN IF NOT EXISTS issued_by_user_id UUID REFERENCES users(id),
     ADD COLUMN IF NOT EXISTS issued_organization_id UUID REFERENCES organizations(id),
     ADD COLUMN IF NOT EXISTS issue_source TEXT NOT NULL DEFAULT 'ADMIN_LINK'
       CHECK (issue_source IN ('ADMIN_LINK', 'LOCAL_CLI'));
   ```

3. **Nova Tabela `user_recovery_codes` com PostgreSQL 18 RLS Fail-Closed (`RF-075.3`, `RNF-050`, `RNF-051`):**
   ```sql
   CREATE TABLE user_recovery_codes (
     id UUID PRIMARY KEY,
     user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     batch_id UUID NOT NULL,
     code_hash TEXT NOT NULL,
     used_at TIMESTAMPTZ,
     revoked_at TIMESTAMPTZ,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   );

   CREATE UNIQUE INDEX user_recovery_codes_user_hash_uq
     ON user_recovery_codes (user_id, code_hash);

   CREATE INDEX user_recovery_codes_active_idx
     ON user_recovery_codes (user_id)
     WHERE used_at IS NULL AND revoked_at IS NULL;

   -- RLS Fail-Closed por usuário (app_current_user_id())
   ALTER TABLE user_recovery_codes ENABLE ROW LEVEL SECURITY;
   ALTER TABLE user_recovery_codes FORCE ROW LEVEL SECURITY;
   CREATE POLICY user_recovery_codes_self_policy ON user_recovery_codes
     USING (user_id = app_current_user_id())
     WITH CHECK (user_id = app_current_user_id());

   -- Somente SELECT, INSERT, UPDATE (sem DELETE para preservar trilha de códigos usados/revogados)
   GRANT SELECT, INSERT, UPDATE ON user_recovery_codes TO finance_app;
   REVOKE DELETE ON user_recovery_codes FROM finance_app;
   ```
   > **Nota sobre RLS em `password_reset_tokens`:** Habilitamos igualmente `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` em `password_reset_tokens` com policy `USING (user_id = app_current_user_id() OR issued_organization_id = app_current_org_id()) WITH CHECK (user_id = app_current_user_id() OR issued_organization_id = app_current_org_id())`, provendo uma função controlada `lookup_password_reset_by_token_hash(p_token_hash TEXT)` (`SECURITY DEFINER SET search_path = public`) com `GRANT EXECUTE ... TO finance_app` para localizar o `user_id` pré-login, seguido imediatamente de `set_config('app.current_user_id', v_user_id, true)` e `SELECT ... FOR UPDATE` dentro da transação! Assim, consultas diretas sem contexto de usuário ou organização retornam 0 linhas (fail-closed) tanto em `user_recovery_codes` quanto em `password_reset_tokens`.

---

## 4. Fluxos Atômicos 100% Sem E-mail e Proteção contra Corrida (`PD-01` Opção C, `ALTO-02`)

### 4.1. Remoção de `MailerPort` e Limpeza de Contratos
- Remover [mailer.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/identity/infrastructure/mailer.ts) e remover `mailer` de `AuthService`, `OrganizationAdminService`, `AppDependencies` e `ComposedApp`.
- Remover a rota fantasma `POST /api/v1/auth/password/forgot` (`auth.routes.ts`) e `ForgotPasswordRequestSchema`.
- **Auditoria sem vazamento de segredos (`RF-076.3`, `RNF-051`):** Nenhum campo `beforeState`, `afterState`, `metadata` ou `console.log` pode conter `rawToken`, `inviteToken`, `resetPath`, `temporaryPassword` ou `recoveryCodes`.

### 4.2. Convite por Link Único Copiável (`72h`) & Cadastro Direto com Senha Temporária (`24h`)

```mermaid
flowchart TD
    Admin["Proprietario na tela Equipe"] --> Choice{"Modalidade escolhida (PD-01)"}
    Choice -->|"Link de Convite (padrao)"| Inv["POST /organizations/current/invitations"]
    Inv --> InvRet["Grava token_hash (72h) -> retorna inviteToken e invitePath UMA vez -> UI exibe Copiar link"]

    Choice -->|"Acesso Direto (senha temp.)"| Dir["POST /organizations/current/members/direct"]
    Dir --> Exists{"Usuario ja existe em users?"}
    Exists -->|"Ja membro desta org"| Err409["409 CONFLICT"]
    Exists -->|"Existe em OUTRA org"| AutoInv["Nao toca senha alheia! Gera convite copiavel 72h (mode: INVITATION_LINK_REQUIRED)"]
    Exists -->|"Novo usuario"| CreateTemp["Gera senha temp 16 chars (Argon2id) + must_change_password=true (24h) -> exibe UMA vez"]

    CreateTemp --> FirstLogin["Usuario faz POST /auth/login com senha temp"]
    FirstLogin --> Chg["Retorna requiresPasswordChange=true + challengeToken (10m, purpose=FIRST_ACCESS_PASSWORD_CHANGE)"]
    Chg --> Complete["POST /auth/first-access/change-password com FOR UPDATE"]
    Complete --> Done["Define senha definitiva + gera 6 recoveryCodes + emite JWT e cookie refresh_token"]
```

#### Regras Críticas dos Endpoints de Entrada de Membros:
1. **`POST /api/v1/organizations/current/invitations` (`org:manage_users`):**
   - Cria `organization_invitations` com `expiresAt = now() + 72h` e `tokenHash = SHA-256(rawToken)`.
   - Resposta `201`: `{ invitation: OrganizationInvitationDto, inviteToken: string, invitePath: "/invite/" + rawToken }` exibida uma única vez. `GET /organizations/current/invitations` continua nunca expondo token.
2. **`POST /api/v1/invitations/:token/accept` (`acceptInvitation`):**
   - Após `lookup_invitation_by_token_hash`, injeta `app.current_organization_id` e executa `SELECT ... FROM organization_invitations WHERE id = $1 FOR UPDATE` antes de verificar `status === 'PENDING'`.
   - Se o convidado for **conta nova**, gera automaticamente seus **6 códigos pessoais de recuperação** dentro da mesma transação (setando `app.current_user_id` antes do `INSERT` em `user_recovery_codes`) e retorna `recoveryCodes: string[]` na resposta `200` do aceite para exibição imediata em tela.
3. **`POST /api/v1/organizations/current/members/direct` (`org:manage_users`, `strictRateLimit`):**
   - Se `lower(email)` já existir em `users`:
     - Se já tiver membership nesta org ➔ `409 CONFLICT` (`"Este usuário já faz parte da organização."`).
     - Se pertencer a outra org ➔ **proteção multi-tenant absoluta**: cria convite `PENDING` (`72h`) e responde `201` com `{ mode: "INVITATION_LINK_REQUIRED", invitation, inviteToken, invitePath, member: null, temporaryPassword: null }`, orientando o administrador a copiar e enviar o link para o usuário vincular sua conta existente sem alterar sua senha global.
   - Se for novo usuário:
     - Gera senha temporária criptográfica (`16` caracteres Base32 sem `0/O/1/I/L`, `>= 80` bits de entropia);
     - Cria usuário com `must_change_password = true`, `temporary_password_expires_at = now() + 24h`, `temporary_password_issued_by_user_id = tx.userId`, `temporary_password_org_id = tx.organizationId`;
     - Cria `organization_memberships` + `membership_context_permissions`, audita `MEMBER_DIRECT_CREATED` (sem senha no log!), e retorna `201` `{ mode: "DIRECT_CREATED", member, temporaryPassword, temporaryPasswordExpiresAt }`.
4. **`POST /api/v1/auth/login` + `POST /api/v1/auth/first-access/change-password`:**
   - No `login`, se `user.mustChangePassword === true`:
     - Se `user.temporaryPasswordExpiresAt && user.temporaryPasswordExpiresAt <= now()` ➔ rejeita com `401` (`"Sua senha temporária expirou. Peça um novo acesso ao administrador da organização."`).
     - Se válida ➔ **não grava `refresh_tokens`** nem emite `accessToken` operacional; retorna `200` com `FirstAccessChallengeResponse`: `{ requiresPasswordChange: true, challengeToken, expiresIn: 600, user }`.
   - Em `JwtTokenService`:
     - `signFirstAccessChallengeToken(userId, organizationId)` assina JWT com claim `purpose: "FIRST_ACCESS_PASSWORD_CHANGE"` e TTL `600s`.
     - `verifyAccessToken(token)` rejeita explicitamente qualquer token onde `payload.purpose === "FIRST_ACCESS_PASSWORD_CHANGE"`, bloqueando em nível criptográfico o acesso a qualquer rota financeira antes da troca de senha!
   - `POST /api/v1/auth/first-access/change-password` (`strictRateLimit`):
     - Valida `challengeToken` (via `Authorization: Bearer` ou campo no body `challengeToken`) com `verifyFirstAccessChallengeToken`;
     - Dentro da transação (`withGlobal` + `set_config('app.current_user_id', userId, true)`), bloqueia `users` com `.for("update")`, valida `mustChangePassword === true` e expiração, rejeita se `newPassword` for idêntica à senha temporária (`this.hasher.verify`), atualiza `passwordHash`, zera `mustChangePassword = false` e `temporaryPasswordExpiresAt = null`, gera os **6 códigos pessoais de recuperação**, revoga quaisquer sessões antigas, emite `accessToken` + cookie `refresh_token`, grava auditoria `FIRST_ACCESS_PASSWORD_COMPLETED` e devolve `{ ...session, recoveryCodes }`.

### 4.3. Recuperação de Senha em 3 Camadas Sem E-mail (`RF-075`, `RF-076`)

| Camada | Público-Alvo | Mecanismo e Validade | Contrato / Execução Atômica |
| :--- | :--- | :--- | :--- |
| **1. Códigos Pessoais de Recuperação** | Qualquer usuário (especialmente **titular solo**) | Lote de **6 códigos** `XXXX-XXXX-XXXX` (60 bits sem ambiguidades), hash `SHA-256("${userId}:${normalized}")`, uso único estrito. | `POST /auth/recovery-codes/redeem` (`recoveryRateLimit`: `5/15m`): localiza `users` (`FOR UPDATE`), injeta `app.current_user_id`, bloqueia código ativo em `user_recovery_codes` (`FOR UPDATE`), atualiza senha, marca `used_at`, revoga todos `refresh_tokens`, audita `PASSWORD_RESET_BY_RECOVERY_CODE`. Perfil possui `GET /auth/recovery-codes/status` e `POST /auth/recovery-codes/regenerate` (mediante `currentPassword`). |
| **2. Link Único Assistido pelo Proprietário** | Membros de organização única | Token opaco 256 bits (`expires_at = now() + 1h`), exibido uma única vez (`resetPath: "/reset-password?token=..."`). | `POST /organizations/current/members/:membershipId/password-reset-link` (`org:manage_users`, `strictRateLimit`): **verifica se `member.userId` possui vínculo em outra organização; se sim, bloqueia com `422`** preservando soberania multi-tenant (`RF-075.2`). Invalida links anteriores não usados do usuário e emite novo token `ADMIN_LINK`. |
| **3. Comando Local no Servidor (CLI)** | Titular solo sem senha nem códigos | Acesso físico/SSH ao servidor (`docker compose exec api deno task recovery:reset-link --email=...`). | `apps/api/src/cli/emergency-reset.ts`: grava em `password_reset_tokens` (`issue_source = 'LOCAL_CLI'`, `1h`), audita `EMERGENCY_LOCAL_RESET_LINK_ISSUED` via `record_security_audit_log` sem o token, e imprime link único apenas no `stdout`. |

### 4.4. Bloqueio Pessimista `.for("update")` em `refresh` e `resetPassword` (`ALTO-02`, `RF-076.1`)
1. **`AuthService.refresh`:**
   - Executa `SELECT ... FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE` logo no início da transação `withGlobal`.
   - Sob requisições simultâneas no mesmo milissegundo com o mesmo cookie `refresh_token`, apenas a primeira encontra `revokedAt === null && replacedById === null`, emite o sucessor e commita; a segunda desperta do row lock lendo o registro já marcado com `replacedById`, dispara a proteção da família (`revoked_at = now()` em todo `family_id`), grava `REFRESH_TOKEN_REUSE_DETECTED` e retorna `401`.
2. **`AuthService.resetPassword`:**
   - Localiza `user_id` via `lookup_password_reset_by_token_hash`, injeta `app.current_user_id`, bloqueia `password_reset_tokens` com `FOR UPDATE` e `users` com `FOR UPDATE`, valida `used_at IS NULL && expires_at > now()`, atualiza `password_hash`, zera `must_change_password`, marca `used_at = now()` (e expira outros reset tokens abertos do usuário), gera 6 códigos pessoais iniciais **caso o usuário ainda não possua nenhum lote**, revoga 100% dos `refresh_tokens` ativos do usuário e registra auditoria sem gravar o token.

---

## 5. Endurecimento HTTP: Proxy Confiável, `INET`, Rate Limit, `bodyLimit`, `secureHeaders` e CORS

### 5.1. Resolução de IP Real com `TRUSTED_PROXY_IPS` e Validação `INET` (`ALTO-01`)
1. **`apps/api/src/main.ts`:** Alterar `Deno.serve` para passar o endereço real da conexão TCP para Hono:
   ```ts
   Deno.serve({ port: config.PORT, signal: abortController.signal, ... }, (req, info) => {
     const remoteAddr = info.remoteAddr.transport === "tcp" ? info.remoteAddr.hostname : undefined;
     return app.fetch(req, { remoteAddr });
   });
   ```
2. **`apps/api/src/shared/http/client-ip.ts` (`resolveClientIp(c, trustedProxies)`):**
   - Extrai `socketIp = c.env?.remoteAddr`.
   - Somente se `socketIp` estiver contido em `config.trustedProxyRanges` (lista de IPs exatos ou CIDRs IPv4/IPv6 de `TRUSTED_PROXY_IPS`), lê `X-Forwarded-For` da direita para a esquerda e retorna o primeiro IP válido que **não** seja um proxy confiável (fallback para `X-Real-IP` se válido).
   - Se `socketIp` **não** for um proxy confiável (ex.: requisição direta tentando forjar `X-Forwarded-For` ou `X-Real-IP`), **ignora todos os cabeçalhos de encaminhamento** e retorna `socketIp`.
   - Em testes HTTP via `app.request()` sem socket TCP, aceita `TRUSTED_PROXY_IPS` somente quando configurado no teste, e passa o resultado por `isValidInetIp(ip)` (parser estrito IPv4 `0-255` e IPv6 RFC 4291) antes de salvar em `refresh_tokens.ip_address` (se inválido/nulo, grava `null` — eliminando crashes `SQLSTATE 22P02` em coluna `INET`).

### 5.2. Matriz de Rate Limit, `bodyLimit`, `secureHeaders` e `CORS_ORIGIN` (`ALTO-01`, `ALTO-02`, `MÉDIO-01`, `PD-06`)

| Controle | Escopo / Rotas | Política / Parâmetros | Erro / Cabeçalhos |
| :--- | :--- | :--- | :--- |
| **`strictRateLimit`** | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/password/reset`, `/auth/first-access/change-password`, `/auth/recovery-codes/regenerate`, `/invitations/:token/accept`, `/organizations/current/members/direct`, `.../password-reset-link` | `20 req / 60s` por IP real confiável (`trustProxy`), mais bucket secundário para tentativa de login (`15 req / 5m` por `ip:lower(email)`). Desativável apenas em testes salvo quando `enableRateLimitInTest = true`. | `429 RATE_LIMITED` + `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`. |
| **`recoveryRateLimit`** | `POST /auth/recovery-codes/redeem` | `5 req / 15 min` por IP real confiável **e** `5 req / 15 min` por `lower(email)` para bloquear força bruta contra códigos de 60 bits mesmo distribuída. | `429 RATE_LIMITED` em linguagem humana (`RF-083`). |
| **`bodyLimit` Padrão (JSON)** | `/api/v1/*` (exceto rota de upload de comprovante) | Máximo **`1 MiB` (`1_048_576` bytes)** checado via `Content-Length` + contagem de stream antes do parse JSON (`hono/body-limit`). | `413 PAYLOAD_TOO_LARGE`: `"O conteúdo enviado ultrapassa o limite máximo permitido."` |
| **`bodyLimit` Upload Anexos** | `POST /api/v1/entries/:entryId/attachments` | Máximo **`12 MiB` (`12_582_912` bytes)** antes de `c.req.parseBody()` (mantendo validação interna de `10 MB` por arquivo + magic bytes no `LocalAttachmentStorage`). | `413 PAYLOAD_TOO_LARGE`: `"O arquivo enviado ultrapassa o limite máximo de 10 MB permitido."` |
| **`secureHeaders`** | `*` em `app.ts` + reforço no `nginx.conf` | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (API), `Strict-Transport-Security: max-age=31536000; includeSubDomains` (quando `COOKIE_SECURE=true`). | Aplicado em 100% das respostas (`2xx`, `4xx`, `5xx`). |
| **`CORS_ORIGIN` Multi-Origem** | `/api/*` + checagem de `Origin` em `POST /auth/refresh` | `parseAllowedOrigins(CORS_ORIGIN, APP_ENV)` faz split por `,`, normaliza URLs e proíbe `*` ou `http://` em `APP_ENV=production`. Callback `cors()` e `/auth/refresh` validam `allowedOrigins.has(origin)`. | `403 FORBIDDEN` em `/auth/refresh` se `Origin` não constar da lista autorizada (`PD-06`). |

---

## 6. Integridade Cambial, Consolidação Única, Timezone e Jobs (`ALTO-03`, `MÉDIO-02/03`, `BAIXO-01`)

### 6.1. Fim Absoluto do Fallback Cambial Silencioso `1:1` (`PD-04` Opção A, `RF-077`)

1. **Operações Pontuais / Transacionais (`RF-077.1`):**
   - Remover o `catch` com retorno `rate: "1.00000000"` em [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts) (`convertToBaseInTx`, linhas 2897–2900) e em [commitment-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/commitment-service.ts) (linhas 1069–1071).
   - Sempre que uma operação financeira registrar `base_amount_minor` ou converter valores entre moedas diferentes sem taxa cadastrada (nem customizada nem PTAX/Frankfurter), propagar `EXCHANGE_RATE_NOT_FOUND` (`422`), informando exatamente o par e a data faltantes e orientando o cadastro em *Moedas e Cotações*.

2. **Saldos, Painéis e Consolidações Multi-Moeda (`PD-04` Opção A, `RF-077.2`):**
   - Remover o parâmetro enganoso `safeFallbackOnMissingFx` de [balance-summary-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/balance-summary-service.ts) (que retornava `minor` como `1:1`).
   - Novo contrato estruturado para ausência não-bloqueante de taxa em visões analíticas/saldos:
     - Em `packages/contracts/src/common/envelope.ts`:
       - Adicionar `"FX_RATE_MISSING"` em `FinancialWarningCodeSchema`.
       - Adicionar `MissingExchangeRateDtoSchema`: `{ fromCurrencyCode, toCurrencyCode, referenceDate, scope: "ACCOUNT" | "RESERVE" | "OBLIGATION" | "CREDIT_CARD" | "DRE_LINE" | "CASH_FLOW", unconvertedAmountOriginalMinor, contextId?, contextName?, description? }`.
     - **Regra Matemática em `BalanceSummaryService` & `FxBatchResolver` (`ReportingService`):**
       - Quando uma conta, reserva, obrigação ou item de cartão estiver em moeda `M != targetCurrency` e `resolveRateInTx` falhar com `EXCHANGE_RATE_NOT_FOUND`:
         1. **NUNCA** assumir `1:1` — o valor convertido somado na moeda-alvo recebe **`0n`** (não distorce o total consolidado!);
         2. O valor na **moeda original** permanece preservado em `currencyBreakdowns[]` e `missingExchangeRates[]`;
         3. Emite `FinancialWarning` (`code: "FX_RATE_MISSING"`, `currencyCode: fromCurrency`, `contextId`, `metadata: { fromCurrencyCode, toCurrencyCode, referenceDate, originalAmountMinor }`) com mensagem humana clara:
            `"Sem cotação de USD para BRL em 03/12/2026: o valor original de US$ 1.000,00 não foi somado ao total em BRL. Cadastre a cotação em Moedas e Cotações."`
         4. Na UI (`ConsolidatedAnalyticsPage`, `ExecutiveDashboardPage`, `OverviewPage`, `DreReportPage`, `CashFlowPage`), um banner âmbar destacado lista os pares faltantes com botão direto **"Cadastrar cotação →"** navegando para `/currencies`.

### 6.2. Depreciação do Resumo Legado & Unificação Oficial (`PD-05` Opção A, `RF-078`)

1. **Frontend (`apps/web`):**
   - Atualizar [AppShell.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/layout/AppShell.tsx) para apontar o item *"Visão Consolidada"* e o seletor rápido consolidado diretamente para `/reports/consolidated`.
   - Em [App.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/app/App.tsx), manter a rota `/consolidated` fazendo redirecionamento imediato para `/reports/consolidated` (preservando links favoritos antigos sem manter tela divergente).
   - Aposentar `ConsolidatedPage.tsx` e chamadas a `contextsApi.consolidatedSummary()`.
2. **Backend (`apps/api`):**
   - `GET /api/v1/reporting/consolidated` (`ReportingService.getConsolidated`) permanece como única API oficial de consolidação multi-contexto.
   - Marcar `GET /api/v1/contexts/consolidated/summary` ([organization.routes.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/organization/interface/http/organization.routes.ts)) como `@deprecated` adicionando cabeçalhos HTTP padrão `Deprecation: true` e `Link: </api/v1/reporting/consolidated>; rel="successor-version"`, e **substituir a implementação legada N+1** em `OrganizationModuleService.getConsolidatedSummary` por delegação limpa ao motor oficial unificado (`ReportingService` + `BalanceSummaryService` em lote, contemplando cartões de crédito, eliminando transferências intercontexto e proibindo fallback `1:1`) caso algum cliente legado ainda acesse a URL durante a transição.
   - **Otimização Batch em `BalanceSummaryService`:** Refatorar `getConsolidatedBalancesSummary` e `ReportingService` para carregar contas, saldos de razão, reservas e faturas comprometidas em lote por `inArray(contextId, authorizedContextIds)` em vez de loop sequencial N+1 por contexto!

### 6.3. Fuso Horário Organizacional, `FX_SYNC_ENABLED`, Advisory Lock e Testes Determinísticos (`MÉDIO-02`, `MÉDIO-03`, `BAIXO-01`)

1. **Fuso Horário da Organização (`RF-079`):**
   - **Frontend:** Criar `currentOrganizationYear(timeZone?: string): number` em [moneyFormatters.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/money/moneyFormatters.ts) derivado de `todayCivilDate(timeZone)` (`CivilDate.today(timeZone ?? "America/Sao_Paulo").year`). Substituir todos os `new Date().getFullYear()` e chamadas sem timezone de `todayCivilDate()` em [AnnualCyclesPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/planning/AnnualCyclesPage.tsx), [ProjectionsSimulatorPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/planning/ProjectionsSimulatorPage.tsx) e [CurrenciesPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/currencies/CurrenciesPage.tsx).
   - **Backend:** Em `CurrencyService` ([currency-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/currency/application/currency-service.ts)), remover `CivilDate.today()` sem argumento: `getExchangeRate` e `convert` resolvem `organizations.defaultTimezone` dentro de `tx` (ou usam `this.clock.today(orgTz)`); `syncDailyRates` utiliza `America/Sao_Paulo` para fechamento PTAX.

2. **Controle Explícito `FX_SYNC_ENABLED` e Coordenação por PostgreSQL Advisory Lock (`RF-080`):**
   - **`apps/api/src/shared/db/advisory-lock.ts`:**
     - `tryRunWithAdvisoryLock(adminDatabaseUrl, lockIdBigInt, fn)`: abre conexão de pool `max: 1`, executa `SELECT pg_try_advisory_lock(${lockIdBigInt}) AS acquired`. Se `acquired = false`, retorna `{ acquired: false }` imediatamente sem executar `fn`; se `true`, executa `fn()` e garante `SELECT pg_advisory_unlock(${lockIdBigInt})` no `finally` antes de fechar a conexão.
     - Chaves fixas de 64 bits:
       - `OPERATIONAL_WINDOW_LOCK_ID = 4842901001n` (`OperationalWindowService.runDailySweep`)
       - `DAILY_FX_SYNC_LOCK_ID = 4842901002n` (`DailyFxSyncService.runDailyGlobalSync`)
   - **`apps/api/src/modules/currency/application/daily-fx-sync-job.ts`:**
     - Novo scheduler diário `startDailyFxSyncScheduler(...)` iniciado em [main.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/main.ts) **somente quando `config.FX_SYNC_ENABLED === true && config.APP_ENV !== "test"`** (`RF-080.1`). Quando `FX_SYNC_ENABLED=false`, nenhuma chamada externa (BCB PTAX / Frankfurter) é agendada em segundo plano.
     - Quando executado, adquire `DAILY_FX_SYNC_LOCK_ID`, calcula `targetDate = clock.today("America/Sao_Paulo").toString()`, consulta os provedores configurados (`BcbPtaxRateProvider`, `FrankfurterRateProvider`) e grava cotações globais via `upsert_global_exchange_rate`.

3. **Determinismo Temporal nos Testes (`BAIXO-01`, `RNF-053`):**
   - Criar `ClockPort` (`today(tz?: string): CivilDate; now(): Date`) injetável opcionalmente via `AppDependencies` (default `SystemClock`).
   - Padronizar todas as suítes em `apps/api/tests/` (`reserves_test.ts`, `cards_test.ts`, `reporting_test.ts`, `qa_task005_scenarios_test.ts`, etc.) e `apps/web/src/__tests__/` (`components.test.tsx`, `planning_ui.test.tsx`, etc.) para usar **relógio fixo explícito** (`clock: new FixedClock("2026-11-15T12:00:00Z")` na API e `vi.useFakeTimers()` no Vitest), eliminando qualquer dependência de `CivilDate.today()` ou `new Date()` em tempo de execução.

---

## 7. Infraestrutura de Produção (`.gamass.com.br`), Credenciais e Backup/Restore (`PD-02`, `PD-03`)

### 7.1. Bloqueio de Credenciais Fracas e Rotação de `finance_app` (`PD-03` Opção A, `RF-082.1`)

- Em `loadConfig()` ([env.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/config/env.ts)), adicionar validação rigorosa executada quando `APP_ENV === "production"` (impedindo a API de iniciar com código de saída `!= 0` e mensagem explícita):
  1. `DATABASE_URL` parseada como URL PostgreSQL: proíbe `password` ausente, `finance_app_dev_password`, `postgres`, `password`, `admin`, `123456` ou comprimento `< 16` caracteres.
  2. `JWT_SECRET`: exige `>= 32` caracteres e rejeita valores contendo `dev-only`, `change-this` ou baixa entropia repetitiva.
  3. `COOKIE_SECURE`: obrigatoriamente `true` em produção.
  4. `CORS_ORIGIN`: valida `parseAllowedOrigins` — proíbe `*`, exige `>= 1` origem válida iniciando com `https://`.
  5. `TRUSTED_PROXY_IPS`: valida que cada item é IPv4/IPv6 ou CIDR válido.
- **Script `deploy/scripts/bootstrap-db-secrets.sh`:**
  - Executado no deploy inicial e sempre que houver rotação de segredo: lê `POSTGRES_APP_PASSWORD` do ambiente protegido, conecta usando `ADMIN_DATABASE_URL` via `psql -v app_pass="$POSTGRES_APP_PASSWORD"` (`\set` SQL parametrizado) e executa `SELECT format('ALTER ROLE finance_app WITH LOGIN PASSWORD %L', :'app_pass') \gexec`, garantindo que a senha nunca apareça em argumentos de linha de comando (`ps`) nem em arquivos versionados.

### 7.2. Artefatos Containerizados e NGINX (`deploy/`)

| Artefato | Responsabilidade e Endurecimento |
| :--- | :--- |
| **`deploy/docker/Dockerfile.api`** | Base oficial `denoland/deno`, usuário não-root `deno`, cache antecipado com `deno.lock`, execução `deno run --allow-net --allow-env --allow-read --allow-write apps/api/src/main.ts`, `HEALTHCHECK` em `/api/v1/health/live`, `STOPSIGNAL SIGTERM`. |
| **`deploy/docker/Dockerfile.web`** | Stage 1 Node 22 LTS (`npm ci && npm run build` em `apps/web`); Stage 2 `nginxinc/nginx-unprivileged:1.27-alpine` servindo `/usr/share/nginx/html` com `try_files $uri /index.html` e cache longo apenas em `/assets/*` (`Cache-Control: public, max-age=31536000, immutable`). |
| **`deploy/nginx/nginx.conf`** | Listener `80` redirecionando 301 para `443 ssl`; listener `443 ssl http2` para domínios configurados em `.gamass.com.br` com TLS 1.2/1.3; `client_max_body_size 12m`; `proxy_pass http://api:8000` para `/api/` enviando `X-Real-IP $remote_addr`, `X-Forwarded-For $proxy_add_x_forwarded_for`, `X-Forwarded-Proto $scheme`, `Host $host`; `proxy_pass http://web:8080` para `/` com cabeçalhos web (`HSTS`, `X-Frame-Options DENY`, `X-Content-Type-Options nosniff`, `Referrer-Policy`, `CSP`). |
| **`deploy/docker-compose.yml`** | Sub-rede explícita (`172.28.0.0/24`), serviço `postgres` (`postgres:18-alpine`, volume `pg_data`), job `migrate` (`deno task migrate` + `bootstrap-db-secrets.sh`), `api` (`TRUSTED_PROXY_IPS=172.28.0.0/24`), `web`, `proxy`, e serviço/cron `backup` (montando `backups_data` + `attachments_data:ro`). |

### 7.3. Backup Diário com Retenção `7d / 4w / 6m` e Restauração Testável (`PD-02` Opção A, `RF-081`, `RNF-052`)

```mermaid
flowchart LR
    Cron["Agendador Diario (03:00 America/Sao_Paulo)"] --> Script["deploy/scripts/backup.sh"]
    Script --> Dump["pg_dump --format=custom --no-owner --no-privileges (Snapshot MVCC)"]
    Script --> Tar["tar -czf attachments.tar.gz de STORAGE_DIR (:ro)"]
    Dump --> Check["Gera SHA256SUMS + permissao 0600"]
    Tar --> Check
    Check --> Daily["daily/ (retencao: 7 ultimos)"]
    Daily -->|"Domingo"| Weekly["weekly/ (retencao: 4 ultimos)"]
    Daily -->|"Dia 01"| Monthly["monthly/ (retencao: 6 ultimos)"]
```

- **`deploy/scripts/restore.sh`:**
  1. Recebe o diretório/timestamp do snapshot e `--target-db-url` (permitindo testar em banco isolado antes de tocar produção!).
  2. Verifica obrigatoriamente integridade com `sha256sum -c SHA256SUMS`.
  3. Executa `pg_restore --clean --if-exists --no-owner --no-privileges -d "$TARGET_DB_URL"` e restaura `attachments.tar.gz` no diretório destino.
  4. Executa validações automáticas pós-restore: confirma `rolbypassrls = false` e `rolsuper = false` em `finance_app`, `relforcerowsecurity = true` nas tabelas de tenant e `user_recovery_codes`, e contagem de consistência de `organizations` e `ledger_movements`.

---

## 8. Contratos HTTP/Zod e Comunicação 100% Humana (`RF-083`, `RNF-054`)

### 8.1. Novos Endpoints e Alterações de Contrato (`/api/v1`)

| Método e Rota | Auth / Limite | Payload / Resposta | Regras Principais |
| :--- | :--- | :--- | :--- |
| `POST /auth/login` | Público + `strictRateLimit` | `200`: `AuthSessionResponse` **ou** `FirstAccessChallengeResponse` (`{ requiresPasswordChange: true, challengeToken, expiresIn, user }`) | Se `must_change_password = true`, valida prazo de 24h e **bloqueia** emissão de sessão plena. |
| `POST /auth/first-access/change-password` | `challengeToken` + `strictRateLimit` | Req: `{ newPassword }` (`8..128`)<br>`200`: `AuthSessionResponse & { recoveryCodes: string[] }` | Rejeita senha idêntica à temporária; libera acesso completo + entrega 6 códigos pessoais uma única vez. |
| `GET /auth/recovery-codes/status` | Autenticado (`Bearer`) | `200`: `{ totalCount: 6, remainingCount, lastGeneratedAt }` | Nunca exibe códigos já gerados. |
| `POST /auth/recovery-codes/regenerate` | Autenticado + `strictRateLimit` | Req: `{ currentPassword }`<br>`200`: `{ recoveryCodes: string[], generatedAt }` | Revoga códigos anteriores não usados e gera 6 novos. |
| `POST /auth/recovery-codes/redeem` | Público + `recoveryRateLimit` (`5/15m`) | Req: `{ email, recoveryCode, newPassword }`<br>`204 No Content` | Consome código sob `FOR UPDATE` + RLS, troca senha e revoga todas as sessões. |
| `POST /organizations/current/members/direct` | `org:manage_users` + `strictRateLimit` | Req: `{ fullName, email, role, contextGrants }`<br>`201`: `{ mode: "DIRECT_CREATED", member, temporaryPassword, temporaryPasswordExpiresAt }` **ou** `{ mode: "INVITATION_LINK_REQUIRED", invitation, inviteToken, invitePath }` | Se e-mail já existir em outra org, nunca altera senha alheia — gera apenas link de convite copiável. |
| `POST /organizations/current/members/:membershipId/password-reset-link` | `org:manage_users` + `strictRateLimit` | `201`: `{ resetPath, expiresAt }` | Válido por 1h, uso único. **Bloqueia com `422`** se o membro pertencer a múltiplas organizações. |
| `POST /organizations/current/invitations` | `org:manage_users` | `201`: `{ invitation, inviteToken, invitePath }` | Retorna link único copiável (72h) na criação sem envio de e-mail. |
| `POST /auth/password/forgot` | **Removido** | — | Substituído integralmente pelas 3 camadas sem e-mail (`RF-075.1`). |
| `GET /contexts/consolidated/summary` | Autenticado (`@deprecated`) | `200` + header `Deprecation: true` | Delega para motor unificado Etapa 6 sem N+1 nem fallback `1:1`; UI redireciona para `/reports/consolidated`. |

### 8.2. Humanização (`apps/web/src/shared/errors/humanizeError.ts`)
- Mapear os novos `ErrorCode` (`PAYLOAD_TOO_LARGE`, `PASSWORD_CHANGE_REQUIRED`, `INVALID_RECOVERY_CODE`) e `FinancialWarningCode` (`FX_RATE_MISSING`) em português claro, sem expor tokens, enums técnicos ou UUIDs.
- Revisar todas as telas de autenticação e equipe (`LoginPage`, `RegisterPage`, `AcceptInvitePage`, `ForgotResetPasswordPage`, `TeamPermissionsPage`, `ProfileSettingsPage`) removendo qualquer texto que mencione envio de e-mail e adicionando botões de 1 clique (**"Copiar link"**, **"Copiar dados de acesso"**, **"Copiar códigos"**, **"Baixar códigos (.txt)"**).

---

## 9. Plano de Implementação e Critérios de Verificação

1. **Fase 7A — Banco, Contratos & Hardening Core (`api` + `contracts`):**
   - Aplicar `0006_hardening_no_email_stage7.sql` + atualização Drizzle e Zod (`auth.ts`, `organization.ts`, `envelope.ts`, `errors.ts`, `reserves.ts`, `reporting.ts`).
   - Remover `mailer.ts` e implementar fluxos sem e-mail + `.for("update")` + `TRUSTED_PROXY_IPS`/`INET`/RateLimit/`bodyLimit`/`secureHeaders`/CORS multi-origem + `ClockPort` + Advisory Locks + `DailyFxSyncService` + remoção de fallback `1:1` + unificação `/contexts/consolidated/summary`.
2. **Fase 7B — Proposta Visual (`DESIGN_PROPOSAL`) & Interface Web (`apps/web`):**
   - Submeter `docs/ui/TASK-006-design.md` ao PO cobrindo: cartões/modais de 1 clique em `TeamPermissionsPage`, modal de 6 códigos pós-cadastro/aceite/perfil, troca obrigatória de senha no 1º acesso, nova tela *"Esqueci minha senha"* sem e-mail em 3 abas/camadas, banners de `FX_RATE_MISSING`, redirecionamento `/consolidated -> /reports/consolidated` e timezone em `AnnualCyclesPage` / `CurrenciesPage`.
3. **Fase 7C — Artefatos de Produção, Scripts Backup/Restore & Suíte Determinística:**
   - Criar `deploy/` (`Dockerfile.api`, `Dockerfile.web`, `docker-compose.yml`, `nginx.conf`, `bootstrap-db-secrets.sh`, `backup.sh`, `restore.sh`, `.env.production.example`) + `apps/api/src/cli/emergency-reset.ts`.
   - Fixar datas determinísticas em todas as suítes (`apps/api/tests/*` e `apps/web/src/__tests__/*`) e adicionar testes automatizados cobrindo **100% dos 10 Cenários Gherkin** de [TASK-006-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-006-requirements.md) (incluindo corrida paralela em `refresh`/`resetPassword`/`recoveryCode`/`invite`, spoofing de `X-Forwarded-For`, bloqueio de `finance_app_dev_password` em produção, CORS multi-origem, fallback `1:1` eliminado e script real de `backup.sh` + `restore.sh`).

---

## 10. Pontos de Atenção para Aprovação do Product Owner (`WAITING_APPROVAL`)

1. **Remoção do endpoint legado `POST /api/v1/auth/password/forgot`:** Como o sistema não envia mais e-mails por decisão estratégica (`PD-01`), o endpoint fantasma que retornava *"Se o e-mail estiver cadastrado, enviaremos instruções..."* será removido e substituído pelo fluxo real de Códigos Pessoais de Recuperação (`/auth/recovery-codes/redeem`), Link Assistido pelo Proprietário (1h) e CLI local.
2. **Bloqueio de Operações Transacionais Multi-Moeda sem Cotação (`RF-077.1`):** Além dos painéis consolidados (que preservam o valor original com alerta humano `FX_RATE_MISSING`), liquidações/compromissos em conta de moeda diferente da moeda base da organização deixarão de gravar taxa silenciosa `1:1` no razão (`ledger_movements`), passando a exigir cotação cadastrada ou informada pelo usuário.
3. **Formato dos Códigos Pessoais de Recuperação (`XXXX-XXXX-XXXX`):** Cada usuário recebe 6 códigos legíveis de uso único (60 bits de entropia) armazenados apenas via hash e protegidos por limite estrito de 5 tentativas a cada 15 minutos + PostgreSQL RLS fail-closed (`user_recovery_codes`).
