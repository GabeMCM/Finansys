# TASK-010: Correção de Escolha de Conta no Lançamento, Revisão Geral de Nomenclaturas e Correção Definitiva de Interrupção de Digitação em Inputs

- **Status:** COMPLETED
- **Data de Início:** 2026-12-11
- **Data de Conclusão:** 2026-12-11
- **Responsável Atual:** Dispatcher (Concluído)
- **Dispatcher:** antigravity

## Descrição da Demanda
O Product Owner relatou 3 problemas reais em uso:
1. **Escolha da conta financeira no lançamento:** *"percebi hoje durante o uso, que não consigo escolher a conta financeira na qual o lançamento está sendo realizado. Preciso que o usuário consiga informar de qual conta/banco está sendo retirado ou entrado o valor que está sendo lançado."*
2. **Nomenclaturas confusas:** *"Além disso, percebi que as nomenclaturas estão confusas em diversas partes do sistema, deixando o usuário confuso quanto à utilização de features."*
3. **Interrupção de digitação em diversos inputs:** *"Outro detalhe é o mesmo bug de interrupção de digitação em diversos inputs, algo que já havia sido mencionado anteriormente."*

## Diretriz Central do PO
- Clareza absoluta em português do dia a dia (sem termos contábeis herméticos ou rótulos ambíguos como "Conta movimentada", "Liquidação", etc.).
- O usuário deve enxergar e selecionar claramente **de qual conta/banco o dinheiro sai ou entra** ao registrar qualquer lançamento (inclusive poder criar/selecionar conta facilmente se necessário).
- Zero perda de foco ou interrupção de digitação em qualquer input da aplicação.

## Histórico de Estados
- `INTAKE` (Registrado pelo Dispatcher)
- `INTAKE` -> `ANALYSIS` (Delegado diagnóstico para `product-analyst` e `frontend-engineer`)
- `ANALYSIS` -> `WAITING_APPROVAL` (Requisitos entregues em `docs/product/TASK-010-requirements.md` e diagnóstico técnico cirúrgico da interrupção de digitação concluído; PD-01 a PD-05 submetidas ao PO)
- `WAITING_APPROVAL` -> `IMPLEMENTATION` (PO aprovou Opções A de PD-01 a PD-05 e autorizou alterações; acionados `developer` e `frontend-engineer` em paralelo)
- `IMPLEMENTATION` -> `TESTING` (Implementação backend e frontend concluída com 80 testes Deno e 99 Vitest; acionado `qa-engineer` para homologação)
- `TESTING` -> `REVIEW` (Homologação QA aprovada com veredito SUCCESS nos 10 cenários Gherkin; acionado `code-reviewer` para auditoria final)
- `REVIEW` -> `COMPLETED` (Code Review APPROVED com 0 achados críticos/altos; polimentos finais aplicados com 100/100 testes Vitest e 80/80 Deno; tarefa arquivada)
