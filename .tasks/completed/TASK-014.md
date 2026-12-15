# TASK-014: Auto-preenchimento por Categoria/Subcategoria na Baixa e Regra de Unicidade de Lançamento por Subcategoria

- **Status:** COMPLETED
- **Data de Início:** 2026-12-15
- **Data de Conclusão:** 2026-12-15
- **Responsável Atual:** Dispatcher (Concluído)
- **Dispatcher:** antigravity

## Descrição da Demanda
O Product Owner solicitou:
> *"Eu acho mais interessante, que ao colocar categoria/subcategoria, o sistema ja puxe o valor, da mesma forma, que só pode haver um lançamento de subcategoria. Tornando a gestão de gastos, receita, etc, mais vinculado a categorias e subcategorias. Assim, ao lançar, o usuário escolhe categoria/subcategoria e o sistema ja puxa o dado(valor, data, etc...) para dar baixa"*

## Entregas a Serem Produzidas
- [x] `docs/product/TASK-014-requirements.md` (Product Analyst — entregue e submetido ao PO)
- [x] `docs/architecture/TASK-014-architecture.md` & `docs/decisions/TASK-014-adr.md` (Solution Architect — ADR-040 e ADR-041)
- [x] `docs/ui/TASK-014-design.md` (Frontend Engineer — Proposta visual)
- [x] Implementação Backend & Frontend (Developer + Frontend Engineer concluídos com 87 testes Deno / 117 Vitest)
- [x] Homologação QA & Code Review (QA SUCCESS + Code Review APPROVED + polimentos aplicados)
- [ ] Atualização em produção (`FinansysV2`)

## Histórico de Estados
- `INTAKE` (Registrado pelo Dispatcher)
- `INTAKE` -> `ANALYSIS` (Delegado para `product-analyst`)
- `ANALYSIS` -> `WAITING_APPROVAL` (Requisitos entregues em `docs/product/TASK-014-requirements.md`; decisões PD-01 a PD-04 submetidas ao PO)
- `WAITING_APPROVAL` -> `ARCHITECTURE` (PO aprovou Opções A de PD-01 a PD-04; acionados `solution-architect` e `frontend-engineer` para arquitetura e proposta visual)
- `ARCHITECTURE` -> `WAITING_APPROVAL` (Arquitetura, ADRs ADR-040..041 e Design Doc entregues; submetidos ao PO antes da implementação)
- `WAITING_APPROVAL` -> `IMPLEMENTATION` (PO aprovou Arquitetura e Proposta Visual; disparada implementação backend e frontend em paralelo)
- `IMPLEMENTATION` -> `TESTING` (Implementação backend e frontend concluída; acionado `qa-engineer` para homologação completa)
- `TESTING` -> `REVIEW` (Homologação QA aprovada com veredito SUCCESS nos 10 cenários Gherkin; acionado `code-reviewer` para auditoria final)
- `REVIEW` -> `COMPLETED` (Code Review APPROVED com 0 achados críticos/altos; 5 polimentos aplicados com 87 testes Deno / 97 steps e 117 testes Vitest aprovados; tarefa arquivada)
