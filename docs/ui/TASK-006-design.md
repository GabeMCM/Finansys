---
task_id: "TASK-006"
title: "Direção Visual e Experiência do Usuário — Fluxos 100% Sem E-mail (1º Acesso, Códigos Pessoais, Equipe e Recuperação), Consolidação Única, Alertas FX_RATE_MISSING e Timezone"
status: "WAITING_APPROVAL"
agent: "frontend-engineer"
skill: "design-craft"
design_direction: "Precision Ledger Editorial — Onboarding & Recuperação Autossuficientes Sem E-mail + Integridade Cambial"
related_documents:
  - "docs/product/TASK-006-requirements.md"
  - "docs/architecture/TASK-006-architecture.md"
  - "docs/decisions/TASK-006-adr.md"
  - ".tasks/active/TASK-006.md"
---

# Proposta de Direção Visual e Experiência do Usuário — TASK-006

> **Estado:** `WAITING_APPROVAL` — Proposta visual elaborada conforme `AGENTS.md` (Regra Estrita de Aprovação Humana #3) e skill `design-craft`. Nenhuma alteração de código frontend foi iniciada enquanto aguarda validação do Product Owner.

---

## 1. Resumo Executivo e Diretrizes do Produto

Com a aprovação da Arquitetura Técnica e dos ADRs `ADR-024` a `ADR-027`, a interface da **TASK-006** resolve dois grandes eixos de experiência e confiança:

1. **Modelo Operacional 100% Sem E-mail / Sem SMTP (`PD-01` Opção C, `ADR-024`):**
   - Elimina completamente promessas falsas de envio de e-mail em todo o produto.
   - O campo `E-mail` atua estritamente como identificador único de login.
   - Entrega fluxos simples, honestos e com ações em **1 clique** (*Copiar link*, *Copiar dados de acesso*, *Copiar/Baixar 6 códigos de recuperação*) mantendo zero burocracia para uso pessoal e pequenas empresas.
2. **Transparência Cambial, Fonte Única Consolidada e Precisão Temporal (`PD-04`, `PD-05`, `ADR-026`):**
   - Unifica a visão consolidada redirecionando `/consolidated` para `/reports/consolidated` (aposentando `ConsolidatedPage.tsx`).
   - Substitui qualquer omissão/fallback `1:1` pelo componente visual **`MissingFxBanner` (`FX_RATE_MISSING`)**, mantendo valores originais separados e oferecendo atalho imediato para `/currencies`.
   - Garante uso estrito do fuso horário da organização em `AnnualCyclesPage.tsx`, `ProjectionsSimulatorPage.tsx` e `CurrenciesPage.tsx`, além de suíte de testes 100% determinística sem dependência de data corrente.

---

## 2. Exploração Visual e Decisões de Craft (`design-craft`)

### Alternativas Exploradas para Fluxos de Credenciais Únicas e Recuperação

| Critério | Alternativa A: *Toast Efêmero + Modal Bloqueante Rígido* | Alternativa B: *Wizard Multi-Etapas Longo* | Alternativa C *(Escolhida)*: *Cartão Único Editorial + Divulgação Honesta em Camadas* |
| :--- | :--- | :--- | :--- |
| **Exibição de segredos únicos** | Exibir senha temporária ou link apenas em Toast que some em segundos | Exigir 3 telas extras de confirmação digitando códigos antes de acessar | **Cartão destacado dentro do próprio diálogo/tela pós-ação**, com badge `"Exibido uma única vez"`, texto monoespaçado selecionável e botões de **1 clique** (*Copiar* e *Baixar .txt*) |
| **Proteção no 1º acesso** | Redirecionar silenciosamente para `/settings/profile` | Exigir reautenticação manual após troca | **Tela dedicada `FirstAccessPasswordPage`** isolada no `AuthShellLayout` (sem acesso às rotas financeiras via `challengeToken`), seguida imediatamente pelos **6 códigos pessoais** com saída direta para `/overview` |
| **Tela "Esqueci minha senha"** | Texto genérico em lista estática | Formulário separado por URL oculta | **Formulário direto de Código Pessoal (`XXXX-XXXX-XXXX`) em primeiro plano** + seção explicativa honesta para **Apoio do Proprietário (1h)** e **Resgate Local CLI (último recurso)** |
| **Consistência visual** | Baixa — toasts somem rápido e geram perda de convite | Baixa — atrito alto afasta o usuário pessoal (`RNF-054`) | **Máxima** — mantém `AuthShellLayout` editorial (`#164E63`), bordas `1px hairline` e tokens semânticos de `tokens.css` |

### Paleta e Semântica Visual (Reutilizando `tokens.css`, Zero Pacotes Novos)

| Elemento Visual (TASK-006) | Tokens Aplicados | Propósito Cognitivo |
| :--- | :--- | :--- |
| **Cartão de Credencial/Link Único** | `--bg-surface`, `--border-strong`, `--accent-primary-subtle`, `.font-mono-ledger` | Destaca o link ou senha temporária com leitura nítida sem caracteres ambíguos e botão de cópia com confirmação instantânea (`"Copiado!"`). |
| **Cartão dos 6 Códigos Pessoais (`XXXX-XXXX-XXXX`)** | `--bg-surface-subtle`, `--border-hairline`, grid `2x3` em `.font-mono-ledger` | Facilita leitura visual e conferência; acompanha botões **Copiar todos** e **Baixar códigos (.txt)**. |
| **Alerta de Proteção Multi-Organização** | `--semantic-warning-bg`, `--semantic-warning-border`, `--semantic-warning` | Explica em português simples por que um administrador não pode redefinir a senha de alguém que participa de outra organização. |
| **Banner `FX_RATE_MISSING` (Sem Fallback `1:1`)** | `--semantic-warning-bg`, `--semantic-warning-border`, `--semantic-warning` | Lista par de moedas, data e montante original preservado fora da soma, com botão `"Cadastrar cotação →"`. |

---

## 3. Catálogo de Linguagem 100% Humana (`RF-083`)

### 3.1. Novos Códigos de Erro, Avisos e Auditoria (`humanizeError.ts` & `AuditLogPage.tsx`)

| Código / Evento | Tipo | Texto Humano na UI / Auditoria |
| :--- | :--- | :--- |
| `PAYLOAD_TOO_LARGE` | `ErrorCode` | *"O conteúdo ou arquivo enviado ultrapassa o limite máximo permitido."* |
| `PASSWORD_CHANGE_REQUIRED` | `ErrorCode` | *"Por segurança, é necessário definir sua senha definitiva de primeiro acesso antes de continuar."* |
| `INVALID_RECOVERY_CODE` | `ErrorCode` | *"Código pessoal de recuperação inválido, já utilizado ou incorreto. Verifique os caracteres e tente novamente."* |
| `FX_RATE_MISSING` | `FinancialWarningCode` | *"Sem cotação de `{ORIGEM}` para `{DESTINO}` em `{DATA}`: o valor original de `{VALOR_ORIGINAL}` não foi somado ao total em `{DESTINO}`. Cadastre a taxa em Moedas e Cotações."* |
| `MEMBER_DIRECT_CREATED` | Auditoria | *"Acesso direto de membro criado com senha temporária"* (sem senha nos detalhes!) |
| `FIRST_ACCESS_PASSWORD_COMPLETED` | Auditoria | *"Troca obrigatória de senha de 1º acesso concluída"* |
| `RECOVERY_CODES_GENERATED` | Auditoria | *"Códigos pessoais de recuperação emitidos"* |
| `RECOVERY_CODES_REGENERATED` | Auditoria | *"Novo lote de 6 códigos pessoais gerado"* |
| `PASSWORD_RESET_BY_RECOVERY_CODE` | Auditoria | *"Senha redefinida via código pessoal de recuperação"* |
| `MEMBER_PASSWORD_RESET_LINK_ISSUED` | Auditoria | *"Link temporário de redefinição emitido para membro"* (sem token!) |
| `EMERGENCY_LOCAL_RESET_LINK_ISSUED` | Auditoria | *"Link de emergência emitido localmente no servidor"* (sem token!) |
| `REFRESH_TOKEN_REUSE_DETECTED` | Auditoria | *"Tentativa anômala de reutilização de sessão bloqueada"* |
| `user_recovery_code` | Entidade Auditoria | *"Código pessoal de recuperação"* |

> **Regra Absoluta de Texto (`RF-074`, `RF-075`):** Nenhuma tela ou toast deve conter expressões como *"enviamos um e-mail"*, *"verifique sua caixa de entrada"*, *"SMTP"*, *"spam"* ou ícone decorativo de envelope sugerindo disparo de correio eletrônico.

---

## 4. Especificação das Telas, Fluxos e Wireframes

### 4.1. Fluxo de 1º Acesso Obrigatório (`FirstAccessPasswordPage`) e Entrega Única dos 6 Códigos

**Onde entra:**
1. **`LoginPage.tsx` & `AuthProvider.tsx`:**
   - Ao enviar login, se a resposta for `FirstAccessChallengeResponse` (`requiresPasswordChange === true`), o `AuthProvider` armazena o `challengeToken` exclusivamente em memória da sessão (sem `refresh_token`, sem `status = "authenticated"` nas rotas financeiras) e redireciona para **`/first-access`** (`FirstAccessPasswordPage`).
   - Qualquer tentativa de navegar manualmente para `/overview`, `/ledger`, `/dashboard` etc. com desafio pendente redireciona de volta para `/first-access`.
2. **`FirstAccessPasswordPage.tsx` (Etapa 1 — Troca Obrigatória):**

```
+-------------------------------------------------------------------+
| [AuthShellLayout]                                                 |
| Defina sua senha definitiva (1º acesso)                           |
| Você entrou com uma senha temporária (válida por 24h). Crie sua   |
| senha pessoal para liberar o acesso aos seus contextos.           |
|-------------------------------------------------------------------|
| Conta: carlos@empresa.com.br                                      |
|                                                                   |
| Nova senha pessoal (mínimo 8 caracteres)     [👁]                 |
| [_________________________________________________]               |
| Confirmar nova senha                                              |
| [_________________________________________________]               |
|                                                                   |
| [!] A nova senha deve ser diferente da senha temporária.          |
| [           Definir senha e continuar             ]               |
+-------------------------------------------------------------------+
```

3. **Etapa 2 imediata (também exibida no fim de `RegisterPage` e `AcceptInvitePage` para conta nova) — `RecoveryCodesCard.tsx`:**

```
+-------------------------------------------------------------------+
| [✓] Senha definitiva salva! Acesso liberado.                      |
|                                                                   |
| Seus 6 códigos pessoais de recuperação (Uso único)                |
| Este sistema não envia e-mails. Guarde estes códigos em local     |
| seguro — se esquecer sua senha, qualquer um deles recupera sua    |
| conta na hora. Eles serão exibidos somente desta vez.             |
|-------------------------------------------------------------------|
|   1. ABCD-EFGH-JKLM      4. NPQR-STUV-WXYZ                        |
|   2. 2345-6789-ABCD      5. EFGH-2345-MNOP                        |
|   3. QRST-UVWX-YZ23      6. 6789-ABCD-EFGH                        |
|-------------------------------------------------------------------|
| [ Copiar 6 códigos ]   [ Baixar arquivo (.txt) ]                  |
|                                                                   |
| [                 Ir para o Painel Financeiro →                 ] |
+-------------------------------------------------------------------+
```

- **Regra UX (`RNF-054`):** Ao clicar em `"Baixar arquivo (.txt)"`, gera localmente `codigos-recuperacao-razao-gestao.txt` via `Blob` com instruções humanas simples e data de geração. Não trava o botão `"Ir para o Painel Financeiro →"` com quiz ou redigitação burocrática — apenas destaca com clareza visual que é exibição única.

---

### 4.2. Tela "Esqueci minha senha" 100% Sem E-mail (`ForgotResetPasswordPage.tsx`)

**Substitui integralmente o antigo formulário de e-mail em `/forgot-password`:**

```
+-------------------------------------------------------------------+
| [AuthShellLayout]                                                 |
| Recuperar acesso à conta                                          |
| Este ambiente funciona 100% sem envio de e-mails. Escolha abaixo  |
| a forma mais rápida de redefinir sua senha.                       |
|-------------------------------------------------------------------|
| 1. Redefinir agora com Código Pessoal de Recuperação              |
|                                                                   |
| Identificador de login (E-mail)                                   |
| [ nome@exemplo.com.br                                           ] |
| Código pessoal de recuperação (1 dos 6 códigos guardados)         |
| [ XXXX-XXXX-XXXX                                                ] |
| Nova senha (mínimo 8 caracteres)              [👁]                |
| [ _____________________________________________________________ ] |
| Confirmar nova senha                                              |
| [ _____________________________________________________________ ] |
|                                                                   |
| [          Redefinir senha com código pessoal          ]          |
|-------------------------------------------------------------------|
| 2. Não tem seus códigos pessoais agora?                           |
|                                                                   |
| • Faz parte de uma equipe ou família?                             |
|   Peça ao Proprietário da organização para gerar um link único    |
|   de redefinição (válido por 1 hora) na tela "Equipe e Permissões"|
|   e enviá-lo a você.                                              |
|                                                                   |
| • É o titular único sem códigos e administra o servidor?          |
|   Execute no servidor o comando local de emergência:              |
|   deno task recovery:reset-link --email=seu@login.com             |
|-------------------------------------------------------------------|
|                    ← Voltar para a tela de entrada                |
+-------------------------------------------------------------------+
```

- **Tratamento de Segurança e Rate Limit (`RF-083`):**
  - Erros de código incorreto/usado exibem `"Código pessoal de recuperação inválido, já utilizado ou expirado..."` sem revelar se o e-mail existe quando aplicável.
  - Resposta `429 RATE_LIMITED` (`5` tentativas / `15 min`) exibe mensagem humana amigável para aguardar alguns minutos.
- **Redefinição via Link Único (`/reset-password?token=...` — `ResetPasswordPage`):**
  - Consome `POST /auth/password/reset`, valida senha `>= 8` e confirmação, informa claramente que todas as sessões anteriores foram encerradas e direciona para `/login`. Se o link já foi consumido (incluindo requisição concorrente `ALTO-02`) ou passou de 1 hora, exibe mensagem humana clara orientando solicitar novo link ao Proprietário ou usar código pessoal.

---

### 4.3. Tela de Equipe e Permissões (`TeamPermissionsPage.tsx`)

**Transformações visuais principais (`RF-074`, `RF-075.2`):**

1. **Botão Principal:** `"+ Adicionar Membro"` (substitui ícone `Mail` / *"Convidar Usuário"*).
2. **Modal "+ Adicionar Membro" com Seletor de Modalidade:**
   - **Opção 1 (Padrão):** **Gerar link de convite copiável (72h)**
     - Campos: `Identificador de acesso (E-mail)`, `Perfil de acesso`, `Contextos e permissões`.
     - Submissão (`POST /organizations/current/invitations`) transiciona o modal para o **Cartão de Link Único Copiável**:
       - Link completo (`${origin}${invitePath}`), validade `72 horas · uso único`, aviso *"Exibido uma única vez — envie via WhatsApp ou pessoalmente"* e botão **"Copiar link de convite"** (`Link2` + feedback `"Link copiado!"`).
   - **Opção 2:** **Criar membro direto com senha temporária (24h)**
     - Campos: `Nome completo`, `Identificador de login (E-mail)`, `Perfil de acesso`, `Contextos e permissões`.
     - Submissão (`POST /organizations/current/members/direct`) trata os **dois retornos possíveis**:
       - **`mode === "DIRECT_CREATED"`:** exibe o **Cartão de Acesso Temporário (exibido uma única vez)** com Identificador, `temporaryPassword` destacado em `.font-mono-ledger`, validade `24 horas`, nota *"Troca obrigatória de senha no 1º acesso"* e botão **"Copiar dados de acesso"** (copia texto limpo formatado pronto para enviar no WhatsApp com endereço de acesso, login, senha temporária e prazo de 24h).
       - **`mode === "INVITATION_LINK_REQUIRED"` (Proteção Multi-Organização):** exibe painel informativo âmbar: *"Este usuário já possui uma conta ativa em outra organização. Para não alterar a senha dele nos outros ambientes, geramos automaticamente um link de convite único (72h)."* + link copiável e botão **"Copiar link de convite"**.
3. **Ações na Linha de Cada Membro Ativo (`role !== "OWNER"`):**
   - Mantém **`Permissões`** e **`Suspender / Reativar`**.
   - Adiciona **`Gerar link de redefinição (1h)`** (visível quando `member.status === "ACTIVE"`):
     - Ao clicar, abre modal compacto de confirmação/resultado (`POST /organizations/current/members/:membershipId/password-reset-link`):
       - **Sucesso (`201`):** exibe link completo (`${origin}${resetPath}`), validade `1 hora · uso único`, botão **"Copiar link de redefinição"** e nota de encerramento automático de sessões antigas.
       - **Bloqueio Multi-Organização (`422`):** exibe card de aviso claro em linguagem humana: *"Este colaborador participa de mais de uma organização na plataforma. Para proteger a conta dele nos outros ambientes, a senha não pode ser redefinida por um administrador — oriente-o a usar um Código Pessoal de Recuperação na tela de entrada."*
4. **Seção "Convites Pendentes":**
   - Atualiza ícone `Mail` -> `Link2` e título *"Links de convite ativos"*; remove qualquer palavra sobre envio de e-mail e esclarece que links perdidos antes do aceite devem ser revogados e gerados novamente.

---

### 4.4. Perfil e Segurança (`ProfileSettingsPage.tsx`)

Adiciona a seção **`Códigos Pessoais de Recuperação`** logo abaixo de *Alterar senha de acesso*:

```
+-------------------------------------------------------------------+
| [KeyRound] Códigos Pessoais de Recuperação                        |
| Utilize estes códigos de uso único caso esqueça sua senha, sem    |
| depender de e-mail ou de administradores.                         |
|-------------------------------------------------------------------|
| Situação atual:  [ 4 de 6 códigos disponíveis ]                   |
| Última emissão:  03/12/2026 às 10:15                              |
| Por segurança, os códigos emitidos anteriormente não podem ser     |
| visualizados novamente.                                           |
|                                                                   |
| [ Gerar 6 novos códigos de recuperação ]                          |
+-------------------------------------------------------------------+
```

- **Estado de Atenção (`remainingCount <= 2`):** badge muda de neutro/verde para **âmbar** (`<= 2`) ou **vermelho** (`0 restante`) com sugestão amigável para regenerar o lote.
- **Fluxo de Regeneração:** clicar em `"Gerar 6 novos códigos de recuperação"` abre um bloco inline ou Modal pedindo a **Senha atual**, avisando que os códigos anteriores não usados serão invalidados imediatamente, e exibindo o novo lote de 6 códigos no `RecoveryCodesCard` com **Copiar 6 códigos** e **Baixar (.txt)**.

---

### 4.5. Consolidação Única, Banner `FX_RATE_MISSING` e Fuso Horário

1. **Consolidação Única (`/consolidated -> /reports/consolidated`):**
   - `AppShell.tsx`: item **"Visão Consolidada"** e seleção `"CONSOLIDATED"` no seletor de contexto passam a navegar diretamente para `/reports/consolidated`.
   - `App.tsx`: `/consolidated` executa redirecionamento automático (`navigate("/reports/consolidated", { replace: true })`), removendo `ConsolidatedPage.tsx` e qualquer consulta ao resumo legado divergente.
   - `ConsolidatedAnalyticsPage.tsx` passa a ser a única experiência oficial (já inclui cartões de crédito no Saldo Comprometido, eliminação de transferências intercontexto e transparência de taxas).

2. **Eliminação do Fallback `1:1` e Componente `MissingFxBanner.tsx`:**
   - Exibido de forma destacada (tom âmbar, **não-bloqueante**) em `OverviewPage`, `ExecutiveDashboardPage`, `DreReportPage`, `CashFlowPage` e `ConsolidatedAnalyticsPage` sempre que `missingExchangeRates?.length > 0` ou existir `FinancialWarning` com `code === "FX_RATE_MISSING"`:

```
+-------------------------------------------------------------------+
| [!] Cotações cambiais pendentes — valores não convertidos para BRL|
| Para evitar somas falsas (1:1), os itens abaixo foram mantidos    |
| apenas na moeda original e não entraram nos totais em BRL:        |
| • USD → BRL (03/12/2026 · Contas): US$ 1.000,00 sem cotação       |
|                                     [ Cadastrar cotação agora → ] |
+-------------------------------------------------------------------+
```

   - Na tabela do Consolidador e no strip de saldos (`FourBalanceStrip` / breakdown por contexto), itens sem cotação exibem o valor original (`US$ 1.000,00`) e indicador claro `"Aguardando cotação"` na coluna convertida — **jamais** `R$ 1.000,00` (`1:1`).

3. **Fuso Horário Organizacional e Determinismo de Testes (`RF-079`, `RNF-053`):**
   - Adicionar `currentOrganizationYear(timeZone?: string)` em `moneyFormatters.ts` usando `todayCivilDate(timeZone)`.
   - `AnnualCyclesPage.tsx`, `ProjectionsSimulatorPage.tsx` e `CurrenciesPage.tsx` passam a usar `activeOrganization?.defaultTimezone ?? activeContext?.timezone` em toda inicialização de ano/data civil (`todayCivilDate(orgTimezone)` e `currentOrganizationYear(orgTimezone)`).
   - Suíte `reporting_ui.test.tsx` (e demais suítes com dependência de ano/mês atual) passa a utilizar relógio fixo determinístico (`vi.useFakeTimers()` / `vi.setSystemTime(...)`), eliminando qualquer fragilidade em viradas de mês ou ano.

---

## 5. Acessibilidade (WCAG 2.1 AA+) e Responsividade

- **Mobile (`360px+`):** `RecoveryCodesCard` adapta de grid `2` colunas para `1` coluna confortável com botões `Copiar` e `Baixar (.txt)` em largura total; cartões de link copiável usam `break-all` ou campo `readonly` rolável para cópia manual fácil mesmo no celular; modais da tela de Equipe operam com scroll interno sem cortar botões de ação.
- **Acessibilidade:**
  - `role="alert"` / `aria-live="polite"` para erros humanos (incluindo `429 RATE_LIMITED`, `413 PAYLOAD_TOO_LARGE`, bloqueio multi-org) e confirmações de cópia (`"Link copiado"`).
  - Campos de senha possuem `type="password"` com toggle explícito `aria-label="Mostrar senha" / "Ocultar senha"`.
  - Campo de código pessoal de recuperação possui rótulo explícito, dica de formato (`XXXX-XXXX-XXXX`) e `autocomplete="one-time-code"`.

---

## 6. Pontos de Validação para o Product Owner (`WAITING_APPROVAL`)

Solicitamos sua validação sobre a direção visual proposta antes de iniciarmos a implementação no frontend:

1. **Cartão de Credencial Única com Ações em 1 Clique (`TeamPermissionsPage`, `FirstAccessPasswordPage`, `ProfileSettingsPage`):**
   - Confirmar a exibição imediata dentro do próprio diálogo/tela (com botão **"Copiar"**, download `.txt` para os 6 códigos e aviso claro de exibição única) para evitar perda acidental por fechamento de notificações temporárias.
2. **Fluxo "Esqueci minha senha" Unificado (`ForgotResetPasswordPage`):**
   - Confirmar o formulário direto de **Código Pessoal de Recuperação** em primeiro plano, acompanhado das instruções em linguagem humana sobre **Link Assistido pelo Proprietário (1h)** e **Comando CLI Local** (último recurso), sem qualquer referência a e-mail/SMTP.
3. **Unificação Visual e Transparência `FX_RATE_MISSING`:**
   - Confirmar redirecionamento completo de `/consolidated` -> `/reports/consolidated` e exibição do banner `MissingFxBanner` com atalho para `/currencies` sempre que faltar cotação cambial (nunca convertendo `1:1`).
