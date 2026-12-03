# TASK-007: Despesas Variáveis Indexadas a Percentual sobre Receita (ex.: Pensão Alimentícia, Comissões e Repasses)

- **Status:** COMPLETED
- **Data de Início:** 2026-12-03
- **Data de Conclusão:** 2026-12-03
- **Responsável Atual:** Dispatcher (Concluído)
- **Dispatcher:** antigravity

## Descrição da Demanda
O usuário precisa registrar despesas cujo valor não é fixo, mas sim calculado como um **percentual (%) sobre uma receita específica** (ou conjunto/categoria de receitas) — caso clássico de **pensão alimentícia** vinculada ao salário/pró-labore/rendimentos, além de comissões, royalties ou repasses variáveis.

## Diretriz Central do PO
- O sistema deve continuar simples, ágil e livre para uso cotidiano (sem engessar lançamentos ou exigir configurações contábeis complexas para quem quer rapidez).
- Precisão financeira determinística em `BigInt` sem ponto flutuante binário ou dízimas.
- Linguagem 100% humana, clara e intuitiva na interface.

## Entregas a Serem Produzidas
- [x] `docs/product/TASK-007-requirements.md` (Product Analyst — entregue e submetido ao PO)
- [x] `docs/architecture/TASK-007-architecture.md` (Solution Architect — entregue e submetido ao PO)
- [x] `docs/decisions/TASK-007-adr.md` (Solution Architect — ADR-028 a ADR-031 submetidos)
- [ ] `docs/ui/TASK-007-design.md` (Frontend Engineer)
- [ ] Implementação Backend & Frontend
- [ ] Homologação QA & Revisão de Código
- [ ] Atualização em produção (`FinansysV2`)

## Histórico de Estados
- `INTAKE` (Registrado pelo Dispatcher)
- `INTAKE` -> `ANALYSIS` (Delegado para `product-analyst`)
- `ANALYSIS` -> `WAITING_APPROVAL` (Requisitos entregues em `docs/product/TASK-007-requirements.md`; decisões PD-01 a PD-05 submetidas ao PO)
- `WAITING_APPROVAL` -> `ARCHITECTURE` (PO aprovou Opções A de PD-01 a PD-05; delegado ao `solution-architect`)
- `ARCHITECTURE` -> `WAITING_APPROVAL` (Arquitetura em docs/architecture/TASK-007-architecture.md e ADRs ADR-028 a ADR-031 entregues; submetidos ao PO)
- `WAITING_APPROVAL` -> `IMPLEMENTATION` (PO aprovou arquitetura e autorizou execução contínua até finalização; acionados `developer` e `frontend-engineer` em paralelo)
- `IMPLEMENTATION` -> `TESTING` (Implementação backend e frontend concluída com 77 testes Deno e 80 Vitest; acionado `qa-engineer` para homologação)
- `TESTING` -> `REVIEW` (Homologação QA aprovada com veredito SUCCESS nos 10 cenários Gherkin; acionado `code-reviewer` para auditoria final)
- `REVIEW` -> `COMPLETED` (Code Review APPROVED com 0 achados críticos/altos; polimentos finais aplicados e validados; tarefa arquivada)
