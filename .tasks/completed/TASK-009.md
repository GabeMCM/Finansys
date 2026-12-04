# TASK-009: Guia Contextual de Uso ("?" ao lado dos Labels) nas Telas de Lançamento e Configurações

- **Status:** COMPLETED
- **Data de Início:** 2026-12-04
- **Data de Conclusão:** 2026-12-04
- **Responsável Atual:** Dispatcher (Concluído)
- **Dispatcher:** antigravity

## Descrição da Demanda
O Product Owner solicitou: *"Coloca um botão de '?' ao lado do label com as explicações de cada item em cada tela de lançamento e configurações, para servir como um manual/guia de uso"*.

## Diretriz Central do PO
- Explicações em **linguagem 100% humana**, clara e prática (o que é, para que serve, no que interfere — ex.: Conta prevista, Natureza orçamentária, Competência vs. Liquidação, Classificação DRE, Teto do Centro de Custo, Taxas de Rolagem do Cartão, etc.).
- O botão `"?"` deve ser discreto, acessível e **não atrapalhar** quem já sabe usar o sistema nem quebrar o fluxo rápido de teclado/preenchimento.

## Entregas a Serem Produzidas
- [x] `docs/product/TASK-009-requirements.md` (Product Analyst — entregue e submetido ao PO)
- [x] `docs/ui/TASK-009-design.md` (Frontend Engineer)
- [x] Implementação Frontend (`HelpTip` + cobertura em todas as telas de lançamento e configurações + testes UI)
- [x] Homologação QA & Code Review (QA SUCCESS + Code Review APPROVED)
- [x] Atualização em produção (`FinansysV2`)

## Histórico de Estados
- `INTAKE` (Registrado pelo Dispatcher)
- `INTAKE` -> `ANALYSIS` (Delegado para `product-analyst`)
- `ANALYSIS` -> `WAITING_APPROVAL` (Requisitos e catálogo de 86 campos entregues em `docs/product/TASK-009-requirements.md`; decisões PD-01 a PD-03 submetidas ao PO)
- `WAITING_APPROVAL` -> `IMPLEMENTATION` (PO aprovou Opções A de PD-01 a PD-03 e autorizou início; acionado `frontend-engineer` para `docs/ui/TASK-009-design.md`, implementação completa e testes)
- `IMPLEMENTATION` -> `TESTING` (Frontend concluído com 86 entradas, 92 testes Vitest e build OK; acionado `qa-engineer` para homologação)
- `TESTING` -> `REVIEW` (Homologação QA aprovada com veredito SUCCESS nos 8 cenários Gherkin e 93 testes Vitest; acionado `code-reviewer` para auditoria final)
- `REVIEW` -> `COMPLETED` (Code Review APPROVED com 0 achados críticos/altos; polimentos textuais aplicados com 87 entradas no catálogo e 93/93 testes Vitest; tarefa arquivada)
