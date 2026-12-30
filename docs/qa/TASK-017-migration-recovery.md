---
task_id: TASK-017
date: "2026-12-25"
status: "SUCCESS"
scope: "Migração corretiva 0013 em PostgreSQL efêmero"
---

# Correção e recuperação da migração TASK-017

A migração `0013_task017_ignored_previous_status_required.sql` exige estado anterior não nulo para uma previsão `IGNORED`. Preserva os demais critérios da constraint. A migração 0012 foi mantida intacta, porque o executor em `apps/api/src/shared/db/migrate.ts` registra arquivos por nome e não reaplica arquivos já registrados. Não há evidência local suficiente para afirmar se 0012 foi aplicada em algum ambiente implantado; nenhum ambiente remoto foi consultado.

A autorização do usuário em 2026-12-25 (“Confirmo, pode continuar”) cobre a correção discutida em MÉDIO-017-02. Este trabalho não aplica migrações em produção nem autoriza publicação.

## Impacto

| Componente | Efeito | Responsável | Evidência necessária |
| --- | --- | --- | --- |
| `financial_entries_ignored_consistency_chk` | Impede `IGNORED` com `status_before_ignore` nulo | Implementação backend/dados | PostgreSQL recusa NULL e SETTLED; aceita PLANNED/PENDING |
| `schema_migrations` e executor | 0013 é aplicada também após 0012; arquivo e versão são transacionais | Backend/dados | Falha não registra versão e mantém constraint anterior; nova tentativa e execução repetida |
| Dados históricos | Linhas inválidas impedem validação, sem preenchimento automático | Responsável pelo ambiente, antes de publicação | Conferência de dados e recuperação autorizada com evidência histórica |
| API e isolamento | Sem mudança de contrato, regra de autorização ou política de isolamento | QA e revisão independente | Suíte integrada TASK-017 com todas as migrações |

## Evidências executadas

Comando, com banco externo explicitamente desabilitado:

```sh
env -u TEST_ADMIN_DATABASE_URL deno test -A apps/api/tests/task017_ignore_forecasts_test.ts
```

A execução usa o PostgreSQL efêmero do harness existente. O teste de recuperação exige `pg.tempDir` preenchido e recusa simular a falha em banco externo. A primeira tentativa no sandbox não conseguiu abrir porta local; a execução com permissão para o ambiente local passou. Também passaram `deno fmt` e `deno lint` no arquivo alterado.

Na suíte integrada, o cenário de recuperação:

1. Aplica todas as migrações em banco novo, incluindo 0013, e guarda a definição válida da constraint.
2. Simula um banco em 0012 usando a constraint original do arquivo 0012, sem alterar esse arquivo.
3. Insere um fixture sintético `IGNORED`, com data/autor presentes e estado anterior NULL, reproduzindo a brecha original.
4. Executa o executor real: 0013 falha com SQLSTATE `23514`; a constraint anterior permanece idêntica, a versão 0013 não é registrada e a linha permanece intacta.
5. Corrige somente o fixture cujo estado anterior é conhecido (`PENDING`) e executa novamente: 0013 é registrada e a definição final coincide com a instalação nova.
6. Executa novamente e verifica ausência de migrações pendentes.
7. Confirma rejeição de NULL e SETTLED pela constraint identificada, aceitação de PLANNED/PENDING e restauração para PENDING com limpeza dos campos de ignorar.

Resultado: **3 testes, 9 etapas aprovados, zero falhas**, incluindo permissões, isolamento, concorrência, recorrências, saldos e restauração. A validação da recuperação é funcional em banco efêmero; não mede tempo de bloqueio em uma base de produção.

## Procedimento antes de publicar

Conferir `schema_migrations` e contar linhas `IGNORED` com estado anterior NULL em conexão administrativa autorizada. Não imprimir descrições financeiras ou dados pessoais em logs. O executor deve aplicar 0012 e 0013 antes de disponibilizar os novos fluxos.

Se houver dado incompatível, interromper a publicação. Não preencher automaticamente PLANNED/PENDING: esses estados afetam o saldo comprometido de maneiras diferentes. Recuperar o estado correto apenas com evidência de auditoria e aprovação aplicável. A migração falha atomicamente; após a reparação comprovada, repetir o executor. A aplicação anterior permanece disponível conforme o plano do ambiente, sem remover registros de migração ou forçar uma validação parcial.

Após sucesso, não remover status/colunas nem reverter para código sem suporte a IGNORED enquanto existirem tais registros. Esta correção reforça uma invariante já esperada pelo serviço; reverter apenas o frontend não exige enfraquecer a constraint. Ensaios de restauração de backup e disponibilidade durante implantação permanecem responsabilidade da etapa de publicação; não foram executados aqui.
