# TASK-018: Escolha de Destino ao Estornar Lançamento (Manter em Aberto vs. Cancelar/Remover do Previsto)

- **Status:** `COMPLETED`
- **Criada em:** 2026-12-30
- **Concluída em:** 2026-12-30
- **Solicitante:** Product Owner
- **Responsável atual:** `dispatcher` (QA `SUCCESS` e Code Review `APPROVED` em `2026-12-30`; aguardando autorização explícita para publicação em produção e GitHub junto com TASK-016 e TASK-017)

## Decisões Aprovadas pelo PO (2026-12-30)
- `PD-01` = **A** (*Estornar e cancelar (`CANCELLED`)*, preservando trilha contábil imutável).
- `PD-02` = **C** (**Sem pré-seleção:** exigir escolha explícita do usuário entre *Estornar e cancelar* e *Estornar e manter em aberto* quando ambas estiverem disponíveis).
- `PD-03` = **A** (estorno de 1 pagamento por vez; desabilitar cancelar enquanto restar valor pago > 0).
- `PD-04` = **A** (manter matriz RBAC da TASK-017: `OWNER`/`MANAGER` podem estornar e cancelar; `OPERATOR` continua sem estornar; `CUSTOM` sem `entry:cancel` vê apenas *Manter em aberto*).
- `PD-05` = **Sim** (texto *"Desfazer recebimento"* para receitas; limpar `lastSettlementDate` ao zerar; avisar caso haja reserva vinculada fora do módulo Reservas, preservando `KEEP_OPEN` no estorno originado por `ReserveService`).
- `PD-06` = **A** (promover *"Lançamento extra não previsto"* para o 1º nível dentro de *"Sim, já paguei / já recebi"* sem duplicar em *"Mais opções"*).
- `PD-07` = **A** (manter regra do backend em subcategoria única exibindo a opção desabilitada com explicação clara em vez de sumir em silêncio).

## Contexto da Demanda
Durante investigação de um lançamento manual já pago de `R$ 975,75` (`Alimentação · Alimentação`, perfil `Pais`) que havia sido estornado (`ENTRY_REVERSED`, motivo `"ajustes"`) e permaneceu em aberto (`PENDING`) somando no **Previsto** do mês mesmo sem recorrência associada, o Product Owner solicitou incluir duas melhorias diretamente conectadas:
1. **Escolha de destino ao estornar lançamento:** ao estornar um lançamento (especialmente manual avulso criado já pago/recebido), permitir ao usuário escolher claramente o destino após o estorno: **manter em aberto para pagar/receber novamente** ou **estornar e cancelar/encerrar** (removendo do Previsto do mês e da fila de pendências).
2. **Destaque e acesso rápido à opção "Lançamento extra não previsto":** deixar a opção de lançar um gasto/recebimento como **extra não previsto** (sem aumentar o `Previsto` do mês) muito mais evidente e acessível diretamente no formulário principal de lançamento (`QuickEntryDrawer.tsx`), sem ficar escondida em *"Mais opções"*.

## Histórico de Etapas
- `2026-12-30` — `INTAKE` -> `ANALYSIS` (acionado `product-analyst` para mapear o fluxo atual de estorno e especificar requisitos e decisões de produto).
