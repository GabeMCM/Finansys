# TASK-004: Cartões de Crédito, Gestão de Faturas, Parcelamentos sem Dízimas, Rolagem Parcial e Compras Internacionais

- **Status:** COMPLETED
- **Data de Início:** 2026-11-27
- **Data de Conclusão:** 2026-11-30
- **Responsável Atual:** Dispatcher (Concluído)
- **Dispatcher:** antigravity

## Diretriz Central do Product Owner (Flexibilidade e Facilidade de Uso)
O sistema deve ser **livre, ágil e desimpedido** para inserção e gestão de dados financeiros.
- O usuário frequentemente precisa lançar compras, pagamentos e eventos retroativos (que aconteceram há 1, 2 ou mais dias).
- O sistema é para ajudar a administrar e não para engessar ou burocratizar: **zero bloqueios rígidos desnecessários**, seleção inteligente de faturas com troca manual fácil, avisos informativos não-bloqueantes e fluxos objetivos de poucos cliques para evitar atrito cognitivo.

## Descrição da Demanda
Implementação do Marco 4 / Etapa 5 do SaaS de Gestão Financeira cobrindo:
1. **Cadastro e Gestão de Cartões de Crédito (RF-043):**
   - Limite de crédito total e disponível em subunidades inteiras (`creditLimitMinor` em `BigInt`);
   - Dia de fechamento da fatura (`closingDay`) e dia de vencimento (`dueDay`);
   - Conta padrão para pagamento da fatura (`defaultPaymentAccountId`);
   - Configuração de taxas padrão do cartão (% juros rotativo mensal, % multa, % IOF diário e % IOF adicional) para cálculo sugerido de rolagem parcial (PD-03);
   - Suporte a múltiplos cartões por contexto.
2. **Compras com Cartão e Parcelamento Determinístico (RF-044, RF-045, RF-046):**
   - Compras à vista e compras parceladas em até 120 parcelas com lançamento retroativo desimpedido;
   - Rateio determinístico de parcelas via `InstallmentSplitter.splitMinor` sem dízimas infinitas, com centavos residuais alocados na primeira parcela (PD-05);
   - Compras internacionais em moeda estrangeira (RF-046 / PD-06): conversão pela cotação oficial diária (PTAX/BCB + Frankfurter) na data da compra, com ajuste de variação cambial/spread/IOF opcional e simplificado;
   - Competência do DRE: compras e parcelas entram no DRE no mês do **vencimento da fatura** (`due_date`, `dre_eligible = true`), conforme regra aprovada pelo PO ("cartão afeta DRE no mês do vencimento da fatura").
3. **Ciclo de Vida das Faturas (RF-047, RF-048, RF-049):**
   - Estados da fatura: `OPEN` (aberta/em compras), `CLOSED` (fechada para pagamento), `PARTIALLY_PAID` (parcialmente paga com rolagem), `PAID` (totalmente quitada), `OVERDUE` (vencida em aberto);
   - Integração com o `Saldo Comprometido` (RF-039 / PD-01): faturas abertas e em aberto do ciclo atual compõem o Saldo Comprometido;
   - Fechamento da fatura: fechamento automático por data ou fechamento manual assistido.
4. **Pagamento da Fatura e Rolagem Parcial com Encargos (RF-050 / PD-03):**
   - Pagamento integral: gera baixa bancária em `ledger_movements` (`INVOICE_PAYMENT`, `OUT`) debitando a conta de pagamento, sem duplicar despesa no DRE;
   - Pagamento parcial e rolagem:
     - Saldo remanescente projetado para a fatura posterior;
     - Cálculo sugerido automático de juros rotativo, multa e IOF com base nas taxas configuradas no cartão, sempre editável manualmente pelo usuário;
     - O principal rolado entra na fatura seguinte com `dre_eligible = false` (neutro no DRE), enquanto os encargos entram com `dre_eligible = true`.
5. **Adiantamento de Parcelas e Estornos/Reembolsos (RF-051, RF-052):**
   - Adiantamento com desconto: desconto lançado como abatimento redutor na fatura;
   - Reembolsos e estornos lançados como créditos na fatura.
6. **Auditoria Imutável e Multi-Tenancy:** PostgreSQL 18 RLS fail-closed e trilha de auditoria completa.
7. **Linguagem 100% Humana (RF-068):** Zero jargões técnicos, enums crus ou status HTTP expostos na interface.

## Entregas Realizadas
- Documento de Requisitos: [docs/product/TASK-004-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-004-requirements.md) (Aprovado pelo PO com todas as 6 recomendações e diretriz de flexibilidade).
- Documento de Arquitetura Técnica: [docs/architecture/TASK-004-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-004-architecture.md) (Aprovado pelo PO).
- Registros de Decisão Arquitetural: [docs/decisions/TASK-004-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-004-adr.md) (4 ADRs aprovados: ADR-016 a ADR-019).
- Proposta de Direção Visual: [docs/ui/TASK-004-design.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/ui/TASK-004-design.md) (Aprovada pelo PO).

## Decisões Aprovadas pelo PO (Etapa 5)
1. **PD-01 (Regra de Corte de Compras):** Opção A — Sugestão inteligente pelo dia de fechamento com liberdade total para o usuário associar à fatura correta mesmo em compras lançadas dias depois.
2. **PD-02 (Faturas no Saldo Comprometido):** Opção A — Fatura aberta corrente e faturas em aberto somam no Saldo Comprometido; parcelas futuras não comprometem o saldo de hoje.
3. **PD-03 (Encargos na Rolagem Parcial):** Opção A — Cálculo sugerido automático de juros rotativo, multa e IOF proporcional, sempre editável linha a linha pelo usuário.
4. **PD-04 (Conferência Cambial Internacional):** Opção A — Cotação sugerida pela PTAX/Frankfurter com ajuste cambial flexível e direto.
5. **PD-05 (Limite Excedido e Cancelamento):** Opção A — Compras acima do limite são permitidas com aviso não-bloqueante; cancelamento de cartão preserva faturas e parcelas em aberto até quitação.
6. **PD-06 (Pagamento de Fatura com Reserva):** Opção A — Quitação direta usando reserva financeira sem burocracia e sem dupla redução de Saldo Livre.

## Histórico de Estados
- `INTAKE` (Registrado pelo Dispatcher)
- `INTAKE` -> `ANALYSIS` (Delegado para `product-analyst`)
- `ANALYSIS` -> `WAITING_APPROVAL` (Requisitos entregues; decisões submetidas ao PO)
- `WAITING_APPROVAL` -> `ARCHITECTURE` (Requisitos e diretriz de flexibilidade aprovados pelo PO; delegado para `solution-architect`)
- `ARCHITECTURE` -> `WAITING_APPROVAL` (Arquitetura e ADRs entregues; submetidos ao PO)
- `WAITING_APPROVAL` -> `DESIGN_PROPOSAL` (Arquitetura formalmente aprovada pelo PO; formulando proposta visual em `docs/ui/` e fundação backend)
- `DESIGN_PROPOSAL` -> `WAITING_APPROVAL` (Proposta visual entregue ao PO)
- `WAITING_APPROVAL` -> `IMPLEMENTATION` (Proposta visual aprovada pelo PO; disparada implementação frontend e backend)
- `IMPLEMENTATION` -> `TESTING` (Implementação backend e frontend concluída; acionado qa-engineer para homologação)
- `TESTING` -> `REVIEW` (Homologação QA aprovada com veredito SUCCESS em todos os 10 cenários e 110 testes automatizados; acionado code-reviewer para auditoria final)
- `REVIEW` -> `IMPLEMENTATION` (Code Review solicitou correções: ALTO-01 prioridade currentInvoiceSummary, MÉDIO-01 validação de estornos múltiplos, MÉDIO-02 eliminação de N+1 em antecipação de parcelas, BAIXO-01 guarda CONTEXT_ARCHIVED)
- `IMPLEMENTATION` -> `TESTING` (Correções de Code Review concluídas por Developer e Frontend Engineer; acionado QA para revalidação e regressão)
- `TESTING` -> `REVIEW` (Bateria de regressão executada pelo QA aprovada com 100% de sucesso em todas as suítes e cenários; acionado code-reviewer para veredito final)
- `REVIEW` -> `COMPLETED` (Auditoria estática e de segurança do Code Reviewer com veredito final APPROVED; todas as correções sanadas e homologadas; tarefa concluída e arquivada)
