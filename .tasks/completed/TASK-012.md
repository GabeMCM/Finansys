# TASK-012: Baixa Automática em Previsão/Recorrência Existente ao Lançar como Pago e Lançamento Extra Sem Inflar o Previsto

- **Status:** COMPLETED
- **Data de Início:** 2026-12-14
- **Data de Conclusão:** 2026-12-14
- **Responsável Atual:** Dispatcher (Concluído)
- **Dispatcher:** antigravity

## Descrição da Demanda
O Product Owner reportou um erro de lógica no uso diário:
1. Ao criar uma recorrência (ou conta prevista) de R$ 400,00 em uma categoria e depois abrir **"Novo Lançamento"** lançando R$ 400,00 como *"Já foi pago"* na mesma categoria, o sistema criava uma segunda entrada de R$ 400,00 — fazendo o **Previsto** em *Planejamento vs. Realizado por categoria* dobrar para **R$ 800,00** enquanto o *Pago* ficava em R$ 400,00.
2. **Regra aprovada pelo PO:**
   - Ao lançar em *"Novo Lançamento"* com *"Já foi pago / Já recebi"* em uma **Categoria / Subcategoria** (e mês de referência) que já possua uma previsão/recorrência em aberto (`PLANNED` / `PENDING` / `OVERDUE`), o sistema deve detectar e **dar baixa automática** nessa previsão existente (liquidando-a em vez de duplicar), mantendo `Previsto = 400,00` e `Pago = 400,00`.
   - Caso o usuário marque *"É um lançamento extra (não dar baixa na previsão)"*, o sistema deve registrar o lançamento pago com **`plannedAmountMinor = 0`** (`isUnplannedExtra = true`) para somar apenas em **Pago / Realizado**, sem inflar o **Previsto**!

## Histórico de Estados
- `INTAKE` -> `WAITING_APPROVAL` -> `ARCHITECTURE` (Regra aprovada pelo PO; delegado desenho enxuto ao `solution-architect`)
- `ARCHITECTURE` -> `IMPLEMENTATION` (Arquitetura em `docs/architecture/TASK-012-architecture.md` entregue; acionado `developer` para implementar contratos, backend e testes)
- `IMPLEMENTATION` -> `TESTING` (Implementação backend e frontend concluída; acionado `qa-engineer` para homologação unificada com TASK-011)
- `TESTING` -> `REVIEW` (Homologação QA unificada aprovada com veredito SUCCESS; acionado `code-reviewer` para auditoria final)
- `REVIEW` -> `COMPLETED` (Code Review final APPROVED com 0 achados; tarefa arquivada)
