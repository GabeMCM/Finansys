# TASK-011: Formas de Pagamento por Conta/Banco, Autonomia de Edição/Exclusão ao Usuário Principal e Remoção de Descrição nos Lançamentos

- **Status:** COMPLETED
- **Data de Início:** 2026-12-14
- **Data de Conclusão:** 2026-12-14
- **Responsável Atual:** Dispatcher (Concluído)
- **Dispatcher:** antigravity

## Descrição da Demanda
O Product Owner solicitou 3 evoluções essenciais:
1. **Formas de Pagamento por Conta/Banco no Lançamento:** permitir cadastrar/gerir formas de pagamento por conta bancária (ex.: PIX, TED, Cartão de Débito, Boleto, Dinheiro, Cheque, etc.) e selecionar no lançamento/pagamento qual forma de pagamento daquela conta foi utilizada.
2. **Mais Autonomia ao Usuário Principal (`OWNER`):** permitir editar (valores, datas, nomenclaturas) e excluir toda e qualquer informação/cadastro que não esteja vinculada a dados que firam a integridade do sistema (Contas/Bancos, Formas de Pagamento, Perfis Financeiros, Centros de Custo, Cartões, Reservas, Recorrências, Compromissos, Lançamentos, Categorias).
3. **Remoção do campo Descrição na aba de Lançamentos:** remover o campo de descrição no formulário de lançamentos (`QuickEntryDrawer` / `EditEntryModal`), pois na prática executa a mesma função das categorias/subcategorias.

## Entregas a Serem Produzidas
- [x] `docs/product/TASK-011-requirements.md` (Product Analyst — entregue e submetido ao PO)
- [x] `docs/architecture/TASK-011-architecture.md` & `docs/decisions/TASK-011-adr.md` (Solution Architect — ADR-036 a ADR-039)
- [x] `docs/ui/TASK-011-design.md` (Frontend Engineer — Proposta visual)
- [ ] Implementação Backend & Frontend
- [ ] Homologação QA & Code Review
- [ ] Atualização em produção (`FinansysV2`)

## Histórico de Estados
- `INTAKE` (Registrado pelo Dispatcher)
- `INTAKE` -> `ANALYSIS` (Delegado para `product-analyst`)
- `ANALYSIS` -> `WAITING_APPROVAL` (Requisitos entregues em `docs/product/TASK-011-requirements.md`; decisões PD-01 a PD-04 submetidas ao PO)
- `WAITING_APPROVAL` -> `ARCHITECTURE` (PO aprovou Opções A de PD-01 a PD-04; acionados `solution-architect` e `frontend-engineer` para arquitetura e proposta visual)
- `ARCHITECTURE` -> `WAITING_APPROVAL` (Arquitetura, ADRs ADR-036..039 e Design Doc entregues; submetidos ao PO antes da implementação)
- `WAITING_APPROVAL` -> `IMPLEMENTATION` (PO aprovou Arquitetura e Proposta Visual; disparada implementação backend e frontend em paralelo)
- `IMPLEMENTATION` -> `TESTING` (Implementação backend e frontend concluída, incluindo correção do Header mobile; acionado `qa-engineer` para homologação)
- `TESTING` -> `REVIEW` (Homologação QA unificada aprovada com veredito SUCCESS; acionado `code-reviewer` para auditoria final)
- `REVIEW` -> `IMPLEMENTATION` (Code Review solicitou correções: ALTO-01 humanizeError/SafeDeleteConfirmModal para RESOURCE_HAS_MOVEMENTS/PAYMENT_METHOD_IN_USE/INVOICE_NOT_OPEN_FOR_EDIT, MÉDIO-01 status PT-BR em serializeEntriesToCsv, BAIXO-01 limpeza de anexos em deleteEntry)
- `IMPLEMENTATION` -> `TESTING` (Todos os 3 apontamentos corrigidos por Frontend Engineer e Developer; acionado `qa-engineer` para regressão)
- `TESTING` -> `REVIEW` (Regressão QA aprovada com veredito SUCCESS em 84 testes Deno e 112 testes Vitest; acionado `code-reviewer` para re-revisão final)
- `REVIEW` -> `COMPLETED` (Code Review final APPROVED com 0 achados; tarefa arquivada)
