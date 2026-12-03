# TASK-006: Endurecimento de Segurança e Implantação em Produção (`.gamass.com.br`)

- **Status:** COMPLETED
- **Data de Início:** 2026-12-03
- **Data de Conclusão:** 2026-12-03
- **Responsável Atual:** Dispatcher (Concluído)
- **Dispatcher:** antigravity

## Origem
Revisão geral independente do monorepo (Code Reviewer, 2026-12-03): produção `CHANGES_REQUESTED` (1 crítico, 3 altos, 3 médios, 1 baixo).

## Escopo
- CRÍTICO-01: artefatos de implantação (Dockerfiles, docker-compose, NGINX, backup/restore); troca da senha de desenvolvimento da role `finance_app`; envio de e-mails (decisão pendente: SMTP vs. alternativa sem e-mail).
- ALTO-01: rate-limit confiável (IP validado, proxy confiável, throttle em `/auth/password/reset` e `/auth/refresh`).
- ALTO-02: `FOR UPDATE` em `refresh` e `resetPassword`; `bodyLimit` HTTP.
- ALTO-03: fim do fallback cambial silencioso 1:1; resumo consolidado legado (N+1, sem cartão).
- MÉDIO/BAIXO: `secureHeaders`, CORS multi-origem, testes com datas fixas, `AnnualCyclesPage` com fuso da organização, `FX_SYNC_ENABLED`, lock do job diário, timezone em câmbio.

## Dúvida do PO
Necessidade do SMTP para o funcionamento do sistema (convites de equipe e recuperação de senha).

## Histórico de Estados
- `INTAKE` -> `ANALYSIS` (Delegado para `product-analyst`)
- `ANALYSIS` -> `WAITING_APPROVAL` (Requisitos em docs/product/TASK-006-requirements.md; PD-01 a PD-06 submetidas ao PO)
- `WAITING_APPROVAL` -> `ARCHITECTURE` (PO aprovou PD-01 Opção C [Fluxo Completo Sem E-mail] e recomendações PD-02 a PD-06; delegado ao `solution-architect`)
- `ARCHITECTURE` -> `WAITING_APPROVAL` (Arquitetura em docs/architecture/TASK-006-architecture.md e ADRs ADR-024 a ADR-027 entregues; submetidos ao PO)
- `WAITING_APPROVAL` -> `DESIGN_PROPOSAL` (Arquitetura aprovada pelo PO; acionado `frontend-engineer` para `docs/ui/TASK-006-design.md` e `developer` para implementação backend/infra)
- `DESIGN_PROPOSAL` -> `WAITING_APPROVAL` (Proposta visual entregue em `docs/ui/TASK-006-design.md`; submetida ao PO antes da codificação frontend)
- `WAITING_APPROVAL` -> `IMPLEMENTATION` (Proposta visual aprovada pelo PO; acionado `frontend-engineer` para implementação)
- `IMPLEMENTATION` -> `TESTING` (Implementação backend, infra e frontend concluída; acionado `qa-engineer` para homologação completa)
- `TESTING` -> `IMPLEMENTATION` (QA aprovou 100% da aplicação, mas reprovou `deploy/` por `QA-DEPLOY-BUG-001`: `Dockerfile.api` sem `psql` faz `bootstrap-db-secrets.sh` pular a rotação de `finance_app` com exit 0; acionado `developer` para correção)
- `IMPLEMENTATION` -> `TESTING` (`QA-DEPLOY-BUG-001` corrigido e verificação RLS de `restore.sh` ampliada para 33 tabelas; acionado `qa-engineer` para revalidação)
- `TESTING` -> `REVIEW` (Homologação QA aprovada com veredito SUCCESS em toda a aplicação e `deploy/`; acionado `code-reviewer` para auditoria final e prontidão para produção)
- `REVIEW` -> `IMPLEMENTATION` (Code Review solicitou correções: ALTO-01 preservar ACLs de `finance_app` em `backup.sh`/`restore.sh`, MÉDIO-01 auditoria de falha em `redeemRecoveryCode` fora do rollback, MÉDIO-02 criar `.dockerignore`, BAIXO-01/02)
- `IMPLEMENTATION` -> `TESTING` (Todos os 5 apontamentos corrigidos pelo `developer`; acionado `qa-engineer` para regressão)
- `TESTING` -> `REVIEW` (Regressão completa aprovada pelo QA com veredito SUCCESS; acionado `code-reviewer` para re-revisão final)
- `REVIEW` -> `COMPLETED` (Code Review final APPROVED com 0 achados; prontidão para produção validada; tarefa arquivada)
