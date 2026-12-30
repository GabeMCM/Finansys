# TASK-017: Ignorar Previsões (Despesa ou Recebimento que Não Ocorreu)

- **Status:** `COMPLETED`
- **Criada em:** 2026-12-24
- **Concluída em:** 2026-12-28
- **Solicitante:** Product Owner
- **Responsável atual:** `dispatcher` (QA `SUCCESS` e Code Review `APPROVED` em `2026-12-28`; aguardando autorização explícita para publicação em produção e GitHub)

## Decisões Aprovadas pelo PO (2026-12-24)
- `PD-01` = **A** (novo status `IGNORED` — "Ignorada", separado de `CANCELLED`).
- `PD-02` = **A** (remove do `Previsto` do mês com impacto zero em Saldo Comprometido, Fluxo de Caixa, DRE e Alertas + resumo discreto de previsões ignoradas no mês).
- `PD-03` = **A** (diálogo enxuto com motivo opcional em 1-2 cliques + botão Desfazer no aviso imediato).
- `PD-04` = **A** (permitir Restaurar a qualquer momento, validando ano encerrado, subcategoria única e cascata em indexadas).
- `PD-05` = **A** (Despesas e Receitas `PLANNED`/`PENDING`/`OVERDUE` com valor pago/recebido = 0; recusa `PARTIALLY_SETTLED`/`SETTLED`; recorrências não afetam demais meses e não recriam na reconciliação; parcelas de compromisso seguem fluxo do compromisso).
- `PD-06` = **B** (liberar também para `OPERATOR`, além de `OWNER` e `MANAGER`).
- `PD-07` = **A1 + B1** (ocultar ignoradas por padrão em Lançamentos & Extrato com filtro/toggle dedicado; manter botão **Ignorar** diretamente na seção **"Pendências e vencimentos do mês"** do Painel do Perfil, conforme pedido explícito do PO, além de Lançamentos & Extrato, Novo Lançamento e Ocorrências de Recorrências).

## Contexto da Demanda
Relato do Product Owner:
> "Precisa ter como ignorar previsões para casos onde o pagamento(despesa ou recebimento) não ocorrer."

## Histórico de Etapas
- `2026-12-24` — Revalidação concluída em `WAITING_APPROVAL`: 94/94 testes backend e 140/140 frontend; tipos, lint, formatação e build aprovados. [QA atualizado](../../docs/qa/TASK-017-qa-report.md) preserva histórico e nega aprovação da entrega devido revisão e lacunas de validação. Código idêntico ao revisado (fingerprint em docs/CURRENT_STATE.md). Nenhuma correção implementada; aguarda resposta do PO.
- `2026-12-24` — `REVIEW` -> `WAITING_APPROVAL`: revisão independente solicita correções em [TASK-017-review.md](../../docs/review/TASK-017-review.md). Restaurar/Desfazer não oferece justificativa de ano encerrado; constraint SQL aceita estado anterior nulo. Correções propostas: fluxo de justificativa existente também na restauração e exigência explícita de estado anterior não nulo, verificando situação da migração antes de escolher alteração ou migração posterior. Solicitada confirmação da arquitetura e autorização de correções. QA da retomada em conclusão; nenhuma implementação iniciada. Próximos responsáveis após aprovação: frontend e backend/dados, seguidos de QA e revisão da mesma versão. Publicação depende de autorização separada.
- `2026-12-24` — `INTAKE` -> `ANALYSIS` (acionado `product-analyst` para mapear o comportamento atual de cancelamento/pulo de previsões e especificar os requisitos para ignorar previsões).
- `2026-12-24` — Retomada em `REVIEW` solicitada pelo usuário após interrupção da equipe anterior. Base Git `cc66660452e35e627c614900d8f0c86d0c2c8e19` com alterações locais preservadas. QA histórico será reconferido. Perfis especializados indisponíveis; revisão e validação atribuídas a dois agentes padrão independentes, com skills das funções. Arquitetura/ADRs ainda indicam `WAITING_APPROVAL`; resposta explícita de aprovação não localizada. Risco alto: valores financeiros, restauração, permissões e migração de dados. Próximo responsável: Dispatcher, após receber pareceres. Nenhuma publicação autorizada nesta retomada.

## Aprovação e continuidade em 2026-12-25

2026-12-25 — O PO confirmou nesta conversa: “Confirmo, pode continuar”, em resposta à aprovação das arquiteturas TASK-016/017, direção visual TASK-016 e correções descritas nos pareceres de revisão. Escopo aprovado: corrigir Escape, justificativa de restauração e invariante no banco, seguido de QA e revisão independente. Publicação exige decisão separada.

`WAITING_APPROVAL` → `IMPLEMENTATION`. Agentes padrão designados por indisponibilidade dos perfis especializados. Responsabilidade frontend: apps/web/src; backend/dados: migrações e testes de banco. QA prepara validação visual sem disputar arquivos. Preservar alterações existentes. Evidências de QA/revisão anteriores serão atualizadas após as correções.
