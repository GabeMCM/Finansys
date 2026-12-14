# TASK-013: Remoção do Campo Descrição na Tela de Lançamento de Recorrências

- **Status:** COMPLETED
- **Data de Início:** 2026-12-14
- **Data de Conclusão:** 2026-12-14
- **Responsável Atual:** Dispatcher (Concluído)
- **Dispatcher:** antigravity

## Descrição da Demanda
O Product Owner solicitou: *"Precisa tirar descrição da tela de lançamento de recorrenci"*.
Seguindo o mesmo padrão aprovado em `ADR-039` (TASK-011 para lançamentos):
1. Remover o campo `Descrição` do formulário de criação/edição de recorrência (`RecurrenceRuleDrawer.tsx`).
2. Tornar `description` opcional/nulável em `CreateRecurrenceRequestSchema` (`packages/contracts/src/planning.ts`) e derivar automaticamente no `RecurrenceService` como `"Categoria · Subcategoria"` (ou `"Categoria"`, ou `"Reserva planejada"` / nome da reserva quando `PLANNED_RESERVE` sem categoria).
3. Evitar repetição visual título + categoria em `RecurrencesPage.tsx` usando `formatEntryDisplayHeader`, mantendo compatibilidade com recorrências históricas existentes.

## Histórico de Estados
- `INTAKE` -> `IMPLEMENTATION` (Demanda direta do PO seguindo o padrão já aprovado da `ADR-039`; acionados `developer` e `frontend-engineer` em paralelo)
- `IMPLEMENTATION` -> `TESTING` (Backend com 85 testes Deno e Frontend com 113 testes Vitest concluídos; acionado `qa-engineer` para homologação)
- `TESTING` -> `REVIEW` (Homologação QA aprovada com veredito SUCCESS; acionado `code-reviewer` para auditoria final)
- `REVIEW` -> `IMPLEMENTATION` (Code Review solicitou correções: ALTO-01 preservar descrições históricas customizadas ao reclassificar categoria, MÉDIO-01 validação fail-closed de reserveId, BAIXO-01 prévia/resolveRuleTitle em regra histórica customizada)
- `IMPLEMENTATION` -> `TESTING` (Todos os 3 apontamentos corrigidos por Developer e Frontend Engineer; acionado `qa-engineer` para regressão)
- `TESTING` -> `REVIEW` (Regressão QA aprovada com veredito SUCCESS em 85 testes Deno e 113 testes Vitest; acionado `code-reviewer` para re-revisão final)
- `REVIEW` -> `COMPLETED` (Code Review final APPROVED com 0 achados; tarefa arquivada)
