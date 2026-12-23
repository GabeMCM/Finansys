# Plataforma de gestão e planejamento financeiro

Aplicação full stack para organizar movimentações, compromissos e projeções financeiras em múltiplos contextos e organizações. Reúne lançamentos, contas, cartões, reservas e relatórios em uma estrutura com regras de negócio compartilhadas entre API e interface.

## Funcionalidades implementadas no código

- Contas, lançamentos, transferências e formas de pagamento.
- Categorias, subcategorias e centros de custo.
- Recorrências, compromissos, ciclos anuais e simulações financeiras.
- Reservas, cartões de crédito, compras e faturas.
- Câmbio, consolidação, fluxo de caixa e relatórios gerenciais.
- Administração de organizações, permissões e registros de auditoria.

## Decisões técnicas

A API organiza responsabilidades em módulos de domínio. Contratos e regras monetárias ficam em pacotes compartilhados, permitindo reutilização entre backend e frontend. O módulo monetário utiliza unidades mínimas e operações com BigInt para explicitar arredondamentos e cálculos de parcelas.

O acesso aos dados utiliza transações com contexto de organização e usuário e políticas de isolamento no PostgreSQL. Requisitos, decisões arquiteturais e relatórios de verificação estão em `docs/`.

## Tecnologias

| Camada | Tecnologias |
| --- | --- |
| API | TypeScript, Deno, Hono, Zod |
| Persistência | PostgreSQL, Drizzle ORM, migrations SQL |
| Interface | React, Vite, Tailwind CSS |
| Testes | Deno Test, Vitest, Testing Library |
| Ambiente e implantação | Nix, Docker Compose, Nginx |

## Organização

```text
apps/api/           API, migrations e testes de integração
apps/web/           Interface e testes de componentes
packages/money/     Valores monetários, câmbio e calendário
packages/contracts/ Contratos e validações compartilhadas
docs/               Requisitos, arquitetura, decisões e verificação
deploy/             Configuração de implantação e manutenção
```

## Desenvolvimento local

Requer Deno, Node.js/npm e PostgreSQL. Consulte [flake.nix](flake.nix) e os arquivos em `deploy/docker/` para os ambientes definidos pelo projeto.

1. Prepare um banco PostgreSQL exclusivo para desenvolvimento.
2. Configure as variáveis descritas em [.env.example](.env.example). Disponibilize-as ao processo: os scripts da API leem o ambiente e não carregam automaticamente esse arquivo.
3. Use uma conexão administrativa em `ADMIN_DATABASE_URL` para aplicar migrations e uma conexão da aplicação em `DATABASE_URL`.
4. Na raiz, execute `deno task migrate` e depois `deno task dev`.
5. Em `apps/web`, instale as dependências com `npm install` e execute `npm run dev`.

A configuração padrão utiliza API na porta 8000 e interface na porta 5173; o Vite encaminha `/api` para a API local. Ajuste as variáveis conforme o ambiente.

## Verificação

Comandos disponíveis na raiz:

```sh
deno task check
deno task lint
deno task fmt:check
deno task test
```

Em `apps/web`:

```sh
npm run typecheck
npm run test
npm run build
```

Os testes de integração utilizam PostgreSQL e podem criar um cluster temporário. Se configurar `TEST_ADMIN_DATABASE_URL`, utilize somente um banco de teste descartável: o harness aplica migrations nesse destino.

## Estado e documentação

O repositório contém implementação, testes e documentação de evolução. A presença desses arquivos não equivale a uma validação atual de produção. Consulte os relatórios em `docs/qa/` e execute as verificações no ambiente utilizado antes de uma entrega.

A configuração de implantação está em [deploy/docker-compose.yml](deploy/docker-compose.yml), com modelos de ambiente e scripts de manutenção. Não utilize valores de exemplo em produção.
