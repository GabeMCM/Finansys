# TASK-008 — Especificação de Requisitos de Produto (Gestão Completa de Categorias e Subcategorias)

- **ID da Demanda:** TASK-008
- **Natureza:** Evolução de Produto, Usabilidade e Governança de Cadastros (`Categorias & Subcategorias`)
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-12-04
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Definição da Demanda: [TASK-008.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-008.md)
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md) (§9 e Princípio Fundamental)
  - Especificação Funcional e Técnica: [Especificação-do-projeto.md](file:///home/capgestec/projetos/Controle_Financeiro/Especificação-do-projeto.md) (§13)
  - Requisitos Anteriores: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md) (`RF-007`, `RF-008`), [TASK-005-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-005-requirements.md) (`PD-01` DRE), [TASK-007-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-007-requirements.md)

---

## 1. Mapeamento de Contexto e Diagnóstico das Lacunas Atuais

### 1.1. Problema de Negócio Central
O Product Owner solicitou: **"Precisa ter gestão de categoria e subcategoria"**.
Embora o sistema já possua categorias e subcategorias cadastradas internamente desde o Marco 1 (e utilizadas em lançamentos, cartões, recorrências, compromissos, orçamento anual, DRE e despesas indexadas por percentual sobre receita), a inspeção detalhada da experiência atual do produto revelou **7 lacunas críticas** que dão ao usuário a sensação de que não existe gestão de categorias e subcategorias:

1. **Descoberta Escondida no Menu:** No menu lateral atual (`Governança`), existe apenas o item `"Contextos & Categorias"`, cuja página abre inicialmente na aba `Contextos Financeiros`, deixando `Categorias` oculta em uma aba secundária (enquanto `Centros de Custo` possui item próprio evidente no menu).
2. **Ausência de Edição de Nome na Interface:** Hoje é possível apenas *criar* ou *inativar* uma categoria/subcategoria e alterar a classificação DRE da categoria raiz na tela — **não existe botão para renomear** uma categoria nem uma subcategoria criada!
3. **Impossibilidade de Reorganizar a Hierarquia:** Não é possível mover uma subcategoria para outra categoria pai, promover uma subcategoria para categoria principal ou transformar uma categoria principal (sem filhas) em subcategoria de outra, nem há validação formal impedindo acidentalmente a criação de um 3º nível invisível aos formulários.
4. **Falta de Exclusão Segura e Mesclagem / Substituição:** Caso o usuário crie uma categoria por erro de digitação (mesmo com 0 lançamentos), não existe botão para **excluir definitivamente**; e caso tenha criado categorias duplicadas (ex.: `"Mercado"` e `"Supermercado"`), não consegue **mesclar/substituir** transferindo todos os lançamentos e regras para a definitiva.
5. **Falta de Visibilidade de Uso, Busca e Personalização Visual:** A tela atual não mostra quantos lançamentos, recorrências ou compras de cartão usam cada item, não possui campo de busca nem filtro por Classificação DRE, não permite cor identificadora discreta ou ordenação e não alerta ao inativar uma categoria pai que possui subcategorias filhas ativas.
6. **Zero Agilidade nos Fluxos Diários:** Ao registrar um lançamento rápido, compra no cartão ou recorrência, caso falte uma categoria ou subcategoria específica, o usuário precisa abandonar o formulário (perdendo o que já preencheu), navegar até as configurações, cadastrar e recomeçar do zero. Além disso, quando uma categoria ainda não tem subcategorias, o campo de subcategoria sequer aparece nos formulários!
7. **Clareza de Classificação DRE em Subcategorias:** Hoje a classificação gerencial no DRE fica visível apenas na categoria raiz, sem explicitar a herança para subcategorias ou permitir ajuste fino quando necessário.

### 1.2. Usuários-Alvo e Personas

| Persona | Papel no Contexto | Necessidades na Gestão de Categorias e Subcategorias |
| :--- | :--- | :--- |
| **Proprietário / Titular** | Administração integral dos contextos | Encontrar `"Categorias & Subcategorias"` direto no menu principal; organizar plano de contas simples por contexto; mesclar duplicidades antigas; ajustar classificação no DRE; personalizar cores/ordem para leitura rápida. |
| **Gestor Financeiro** | Administração cotidiana do contexto autorizado | Criar, renomear, reorganizar subcategorias entre categorias pai, inativar/excluir itens sem uso, acompanhar contagem de uso e criar categorias/subcategorias direto durante lançamentos e faturas sem perder o trabalho. |
| **Operador Financeiro** | Lançamento operacional diário | Visualizar claramente categorias e subcategorias (com cores e hierarquia nítida) para classificar corretamente receitas, despesas e compras de cartão sem permissão de apagar ou alterar a estrutura sem autorização. |
| **Visualizador / Auditor** | Consulta e conferência | Consultar o catálogo de categorias/subcategorias do contexto, suas classificações no DRE e estatísticas de uso em modo somente leitura. |

### 1.3. Objetivos da Entrega (TASK-008)
1. Tornar a **gestão de Categorias & Subcategorias evidente e imediatamente acessível** no menu lateral, separada de Contextos Financeiros.
2. Entregar **gestão completa (CRUD + Ciclo de Vida + Reorganização Hierárquica)** de categorias e subcategorias de 2 níveis, com busca, filtros, contagem real de vínculos e personalização visual sóbria.
3. Garantir **integridade absoluta na exclusão, arquivamento e mesclagem/substituição**, transferindo vínculos em lote sem jamais corromper lançamentos, recorrências, compromissos, compras no cartão, orçamentos anuais ou despesas indexadas a receita.
4. Eliminar o atrito do dia a dia habilitando **criação rápida inline** de categoria e subcategoria dentro dos fluxos operacionais (sem fechar o formulário nem perder campos preenchidos).
5. Manter linguagem **100% humana** (`RF-068`) e aderência total ao estilo *Precision Ledger Editorial*.

### 1.4. Jornadas Principais de Uso
1. **Organização Estruturada via Menu Direto:** A usuária clica diretamente em `"Categorias & Subcategorias"` no menu lateral, busca `"Transporte"`, vê 18 lançamentos em `"Combustível"` e 0 em `"Estacionamento (teste)"`, exclui `"Estacionamento (teste)"` com segurança, renomeia `"Uber/Taxi"` para `"Transporte por App"` e move `"Pedágio"` de `"Outras Despesas"` para `"Transporte"`.
2. **Limpeza e Mesclagem de Duplicidades:** Ao perceber que sua equipe lançou 12 despesas em `"Mercado"` e 45 em `"Alimentação > Supermercado"`, o gestor aciona `"Mesclar / Substituir"` em `"Mercado"`, seleciona `"Alimentação > Supermercado"` como destino e confirma: todas as movimentações, recorrências e compras no cartão migram atomicamente, eliminando a duplicidade sem perder histórico.
3. **Criação Rápida Sem Perder o Lançamento:** No meio do preenchimento de uma compra parcelada no cartão ou lançamento rápido (descrição, valor, 6 parcelas e cartão já selecionados), o gestor percebe que não há a subcategoria `"Veterinário"` dentro de `"Pet"`. Clica em `+ Nova` ali mesmo no formulário, cria `"Pet"` (ou a subcategoria `"Veterinário"`), que já fica automaticamente selecionada no campo, e conclui a compra em segundos!

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os requisitos `RF-094` a `RF-103` dão sequência direta ao catálogo do produto (`TASK-001` a `TASK-007`), evoluindo e detalhando os requisitos originais `RF-007` e `RF-008`.

### 2.1. Descoberta, Navegação e Visualização Analítica (`RF-094` e `RF-095`)

#### **RF-094 — Acesso Direto e Evidente no Menu Lateral (`PD-01`)**
- O sistema deve expor **"Categorias & Subcategorias"** de forma clara e independente na navegação principal (sem ficar oculta dentro da página de Contextos Financeiros), acessível a qualquer usuário que possua permissão de leitura de categorias (`category:read`) no contexto ativo.
- A troca de contexto financeiro (seletor superior ou seletor da tela) atualiza imediatamente a árvore exibida, respeitando que cada contexto possui sua árvore própria independente (`RF-007`).

#### **RF-095 — Busca, Filtros Avançados e Contagem Real de Vínculos**
A tela de gestão de Categorias & Subcategorias deve oferecer visão estruturada em árvore hierárquica clara (Categoria Pai expansível/recolhível com suas Subcategorias indentadas), contando com:
- **RF-095.1 (Busca e Filtros):**
  - Busca instantânea por nome (filtrando tanto categorias quanto subcategorias correspondentes mantendo visível a categoria pai para contexto);
  - Filtro por Natureza (`Todas`, `Despesas`, `Receitas`);
  - Filtro por Classificação no DRE (`Todas`, `Receita Bruta`, `Deduções sobre Receita`, `Despesa Operacional Fixa`, `Despesa Operacional Variável`, `Despesa Financeira`);
  - Alternador de situação (`Somente ativas` / `Incluir arquivadas/inativas`).
- **RF-095.2 (Contagem Transparente de Uso):**
  - Para cada categoria e subcategoria, exibir de forma discreta e legível a **quantidade total de vínculos existentes** no contexto (somando lançamentos financeiros, regras de recorrência, compromissos limitados, compras no cartão, itens orçamentários anuais e vinculações de despesas indexadas), além de detalhar em tooltip/resumo ao passar o mouse ou abrir detalhes, permitindo ao usuário tomar decisões seguras antes de renomear, mover, inativar ou excluir.

---

### 2.2. Gestão Completa (CRUD), Hierarquia de 2 Níveis e Ciclo de Vida (`RF-096` a `RF-099`)

#### **RF-096 — Cadastro, Edição Completa e Personalização Visual (`PD-05`)**
Usuários com permissão de gestão (`category:manage`) devem poder criar e editar completamente categorias e subcategorias não protegidas pelo sistema:
- **RF-096.1 (Criação):**
  - Criar Categoria Raiz informando: Nome, Natureza (`Receita` ou `Despesa`), Classificação no DRE (pré-preenchida de forma inteligente conforme natureza/nome), Cor identificadora opcional da paleta editorial e Ícone/ordem opcional (`PD-05`);
  - Criar Subcategoria vinculada a uma Categoria Raiz ativa informando: Nome, Categoria Pai (herdando automaticamente a Natureza `Receita`/`Despesa` da categoria pai) e Classificação no DRE (herdando da categoria pai por padrão, com ajuste opcional conforme `PD-03`).
- **RF-096.2 (Edição Completa):**
  - **Renomear** qualquer categoria ou subcategoria (exceto categorias protegidas do sistema), refletindo o novo nome imediatamente nos relatórios, extratos e gráficos sem perder o histórico;
  - **Alterar Classificação no DRE** (respeitando compatibilidade com a natureza `Receita` ou `Despesa`);
  - **Alterar Cor identificadora, Ícone e Ordem de exibição** (`PD-05`) para facilitar leitura rápida em seletores, gráficos e tabelas.
- **RF-096.3 (Unicidade de Nomes):** Impedir duplicação de nome (ignorando maiúsculas/minúsculas e espaços extras nas pontas) entre categorias raiz da mesma natureza no mesmo contexto, e entre subcategorias irmãs dentro da mesma categoria pai.

#### **RF-097 — Reorganização Hierárquica Segura em 2 Níveis (`PD-03`)**
O sistema deve garantir estritamente a estrutura máxima de **2 níveis (`Categoria Pai ➔ Subcategoria`)**, permitindo reorganizar itens com segurança e integridade:
- **RF-097.1 (Restrição Estrita de 2 Níveis):** É proibido criar subcategoria de outra subcategoria (3º nível). Apenas categorias raiz (`sem pai`) podem receber subcategorias.
- **RF-097.2 (Mover Subcategoria para Outra Categoria Pai):** Permitir mover uma subcategoria para outra categoria pai ativa da **mesma natureza** (`Receita` ➔ `Receita`; `Despesa` ➔ `Despesa`), atualizando atomicamente todos os lançamentos, recorrências, compras de cartão, compromissos e orçamentos que apontavam para aquela subcategoria para que passem a apontar também para a nova categoria pai.
- **RF-097.3 (Promover Subcategoria a Categoria Raiz):** Permitir transformar uma subcategoria em categoria principal independente (preservando os vínculos históricos sob a nova categoria raiz).
- **RF-097.4 (Rebaixar Categoria Raiz a Subcategoria):** Permitir transformar uma categoria raiz **que não possua subcategorias filhas** (e não seja categoria de sistema) em subcategoria de outra categoria raiz ativa da mesma natureza, atualizando atomicamente os vínculos existentes (`categoria` passa a ser o novo pai e `subcategoria` passa a ser o item rebaixado).

#### **RF-098 — Exclusão Segura e Arquivamento / Inativação Coordenada (`PD-02`)**
- **RF-098.1 (Exclusão Definitiva Segura — Apenas Sem Vínculos):**
  - Permitir **excluir definitivamente** uma categoria ou subcategoria **somente** quando ela atender simultaneamente a todos os critérios: (1) possuir **0 vínculos** em lançamentos, recorrências, compromissos, compras no cartão, itens de fatura, orçamentos anuais, simulações e despesas indexadas; (2) não possuir subcategorias filhas; e (3) não ser categoria protegida do sistema;
  - Caso possua qualquer vínculo (mesmo 1 lançamento histórico ou subcategoria), a exclusão definitiva deve ser bloqueada com mensagem humana clara informando a quantidade exata de vínculos e oferecendo as alternativas corretas: **"Inativar"** ou **"Mesclar / Substituir para outra categoria"**.
- **RF-098.2 (Inativar / Arquivar e Reativar):**
  - Categorias e subcategorias inativas deixam de aparecer para seleção em novos lançamentos, compras no cartão, recorrências e compromissos, mas permanecem 100% preservadas e legíveis em registros históricos, extratos, DRE e filtros de consulta;
  - Ao tentar **inativar uma categoria pai que possua subcategorias filhas ativas**, o sistema deve informar quantas subcategorias filhas existem e inativar a categoria pai junto com todas as suas subcategorias filhas em cascata mediante confirmação explícita (impedindo subcategorias ativas órfãs sob uma categoria pai inativa);
  - Ao **reativar** uma subcategoria cuja categoria pai esteja inativa, deve reativar a categoria pai em conjunto (mediante confirmação) ou exigir que o pai esteja ativo primeiro.

#### **RF-099 — Substituição e Mesclagem Atômica de Categorias e Subcategorias (`PD-02`)**
Para corrigir cadastros duplicados ou reestruturar o plano de contas sem perder histórico:
- O usuário autorizado pode acionar **"Mesclar / Substituir"** em qualquer categoria ou subcategoria não protegida pelo sistema;
- Seleciona uma **categoria ou subcategoria ativa de destino** dentro do mesmo contexto e da **mesma natureza** (`Receita` ou `Despesa`), visualizando resumo prévio claro do impacto (quantidade de lançamentos, compras de cartão, recorrências, compromissos, orçamentos e despesas indexadas que serão migrados);
- Se a origem for uma categoria pai que possui subcategorias filhas, o sistema orienta claramente (ou permite mover/mesclar as subcategorias primeiro, ou converter a origem com transparência para que nenhuma subcategoria fique sem pai);
- Ao confirmar, executa atomicamente a transferência de todos os vínculos da origem para o destino (atualizando categoria e subcategoria nos módulos integrados e preservando observância às regras de auditoria para períodos de ciclos fechados conforme `PD-02`), e em seguida **arquiva ou exclui** a origem conforme escolha do usuário, registrando o evento completo na trilha de auditoria.

---

### 2.3. Agilidade nos Fluxos Diários (`RF-100`)

#### **RF-100 — Criação Rápida *Inline* nos Formulários Operacionais (`PD-04`)**
Para eliminar interrupções durante lançamentos cotidianos, os formulários de **Lançamento Rápido / Edição de Lançamento**, **Compra no Cartão de Crédito**, **Regra de Recorrência** e **Compromisso Limitado** devem oferecer criação rápida integrada:
- **RF-100.1 (Acesso Direto nos Seletores):** Ao lado do campo `Categoria` (e também de `Subcategoria`, **exibindo a opção de criar subcategoria mesmo quando a categoria selecionada ainda possuir zero subcategorias cadastradas**!), usuários com permissão `category:manage` veem um botão discreto **`+ Nova`**;
- **RF-100.2 (Fluxo Sobreposto Sem Perder Preenchimento):** Ao clicar em `+ Nova`, abre-se um mini-formulário leve sobreposto exigindo apenas o **Nome** (herdando automaticamente o contexto ativo e a natureza `Receita`/`Despesa` do formulário pai, e pré-selecionando a Categoria Pai no caso de nova subcategoria, com opção expandível discreta para Classificação DRE/Cor);
- **RF-100.3 (Seleção Automática Imediata):** Ao confirmar, a categoria/subcategoria recém-criada é salva, imediatamente incluída na lista e **selecionada automaticamente** no formulário principal, mantendo 100% intactos os demais campos já digitados (descrição, valor, data, conta, cartão, parcelas, etc.).
- **RF-100.4 (Respeito a Permissões):** Usuários sem permissão `category:manage` (ex.: `Operador` padrão ou `Visualizador`) não veem o botão `+ Nova` nos seletores, mantendo a consistência de governança.

---

### 2.4. Proteções de Sistema, Governança e Linguagem Humana (`RF-101` a `RF-103`)

#### **RF-101 — Proteção Clara de Categorias de Sistema**
Categorias geradas automaticamente para integridade contábil do sistema (como *Ajuste de Conciliação (Receita)*, *Ajuste de Conciliação (Despesa)* e *Encargos e Juros de Cartão*) permanecem sinalizadas com selo discreto de `"Padrão do sistema"`, protegidas contra **exclusão**, **inativação**, **mesclagem para fora** e **alteração de natureza ou classificação DRE incompatível**, exibindo explicação humana clara sobre o motivo da proteção.

#### **RF-102 — Permissões Granulares e Auditoria Imutável**
- Toda consulta e contagem de categorias respeita a permissão `category:read` no contexto alvo; toda criação, edição, reorganização hierárquica, inativação/reativação, exclusão e mesclagem exige permissão `category:manage` no contexto alvo (com acesso irrestrito garantido ao `Proprietário`).
- Todas as mutações — especialmente **movimentação hierárquica**, **exclusão definitiva**, **inativação em cascata** e **mesclagem/substituição em lote** — registram entrada detalhada na trilha de auditoria append-only (`antes/depois`, quantidade de registros migrados, usuário ator e contexto).

#### **RF-103 — Comunicação 100% Humana (`RF-068`)**
Todas as classificações DRE, contagens de vínculos, alertas de exclusão bloqueada, confirmações de inativação em cascata ou mesclagem e mensagens de erro devem utilizar exclusivamente português claro e natural, sem expor códigos técnicos, UUIDs ou enums crus ao usuário final.

---

## 3. Requisitos Não Funcionais (RNF)

### 3.1. Segurança, Integridade e Atomicidade
- **RNF-061 (Isolamento Multi-Tenant e Restrição Estrita por Contexto):** Todas as consultas, contagens de uso, validações de categoria pai, exclusões, mesclagens e criações inline devem validar que origem, destino e categoria pai pertencem estritamente à mesma organização e ao mesmo contexto financeiro (`RLS fail-closed`), bloqueando qualquer tentativa de manipulação cruzada (IDOR).
- **RNF-062 (Atomicidade Transacional em Reorganizações e Mesclagens):** Operações que afetam múltiplos registros (mover subcategoria para outra categoria pai, rebaixar categoria raiz, inativar categoria pai com filhas, e mesclar/substituir transferindo vínculos entre módulos) devem executar dentro de uma única transação atômica (tudo ou nada), impedindo inconsistência entre tabelas de lançamentos, recorrências, compromissos, cartões e orçamentos.
- **RNF-063 (Integridade Estrutural da Árvore):** O modelo deve garantir estruturalmente o máximo de 2 níveis (`Categoria Pai` e `Subcategoria`), compatibilidade obrigatória de natureza (`Receita` / `Despesa`) entre pai e filha e proteção contra referências órfãs ou circulares.

### 3.2. Desempenho, Usabilidade e Estética
- **RNF-064 (Agilidade na Listagem e Criação Inline):** O carregamento da árvore completa com contagens de uso por contexto e as operações de criação rápida *inline* nos drawers operacionais devem responder em tempo percebido como instantâneo (meta p95 < 300 ms).
- **RNF-065 (Estética Editorial e Acessibilidade):** Seguindo o padrão *Precision Ledger Editorial*, a tela dedicada de Categorias & Subcategorias deve apresentar estrutura limpa com linhas divisórias sutis, hierarquia clara entre pai e subcategoria, paleta de cores discreta e harmoniosa (sem cores neon), controles acessíveis por teclado e responsividade completa em desktop e mobile.
- **RNF-066 (Preservação de Estado nos Formulários):** Nenhuma criação *inline* de categoria ou subcategoria pode resetar, fechar ou descartar dados previamente preenchidos pelo usuário no formulário principal em andamento.

---

## 4. Matriz de Rastreabilidade (Necessidades ➔ Requisitos ➔ Critérios Gherkin)

| Necessidade do Produto / Lacuna Atual | Requisitos Relacionados | Critérios Gherkin |
| :--- | :--- | :--- |
| Acesso direto e evidente no menu lateral + busca/filtros/contagem | `RF-094`, `RF-095`, `RNF-064` | Cenário 01 |
| Edição completa (renomear, classificação DRE, cor/ícone/ordem) | `RF-096`, `RNF-065` | Cenário 02, Cenário 09 |
| Mover subcategoria, promover, rebaixar e travar em 2 níveis | `RF-097`, `RNF-062`, `RNF-063` | Cenário 03 |
| Exclusão definitiva segura apenas quando 0 vínculos | `RF-098.1` | Cenário 04 |
| Inativação coordenada em cascata e preservação histórica | `RF-098.2` | Cenário 05 |
| Mesclagem / Substituição atômica entre módulos | `RF-099`, `RNF-062` | Cenário 06 |
| Proteção clara de categorias de sistema | `RF-101`, `RF-103` | Cenário 07 |
| Criação rápida inline nos drawers sem perder preenchimento + permissão | `RF-100`, `RF-102`, `RNF-066` | Cenário 08 |
| Isolamento multi-tenant/contexto e linguagem 100% humana | `RF-102`, `RF-103`, `RNF-061` | Cenário 10 |

---

## 5. Premissas, Restrições e Fora de Escopo

### 5.1. Premissas
- Todos os contextos financeiros continuam possuindo catálogo próprio independente de categorias e subcategorias (permitindo que a `Empresa` tenha plano de contas diferente da vida `Pessoal`).
- Os registros de movimentações (`financial_entries`), regras de recorrência, compromissos limitados, compras no cartão, orçamentos de ciclos anuais e despesas indexadas por categoria já existem e integram o cálculo de vínculos de uso.

### 5.2. Restrições de Negócio
- **Máximo 2 Níveis (`Categoria` ➔ `Subcategoria`):** Árvore mantida simples e objetiva em 2 níveis para preservar agilidade de leitura e preenchimento no dia a dia.
- **Mesma Natureza Obrigatória:** Uma categoria/subcategoria de `Despesa` jamais pode se tornar subcategoria de `Receita` ou ser mesclada para uma de `Receita` (e vice-versa).
- **Zero Perda Histórica:** Inativar ou renomear uma categoria nunca apaga ou oculta lançamentos já registrados em extratos ou relatórios passados.

### 5.3. Explicitamente Fora de Escopo nesta Tarefa
- Árvore contábil multinível ilimitada (3, 4 ou mais níveis estilo plano de contas contábil SPED/ERP pesado).
- Compartilhamento automático de alterações de categoria entre contextos diferentes (ex.: renomear na Empresa não altera Pessoal automaticamente, preservando a independência entre contextos).
- Importação em massa de plano de contas via arquivo CSV/OFX nesta entrega.

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Navegação Direta no Menu, Busca, Filtros e Contagem de Uso
```gherkin
Cenário: Usuário acessa Categorias & Subcategorias direto pelo menu e filtra visualizando contagem de uso
Dado que "Carla" possui permissão de leitura e gestão de categorias no contexto "Empresa"
Quando "Carla" visualiza o menu lateral da aplicação
Então deve existir o item próprio e evidente "Categorias & Subcategorias" acessível em 1 clique sem passar pela aba de Contextos
Quando "Carla" acessa "Categorias & Subcategorias", digita "Energia" na busca e alterna filtros de natureza ou classificação DRE
Então o sistema deve filtrar dinamicamente a árvore exibindo a categoria correspondente e suas subcategorias com a contagem exata de vínculos em uso (lançamentos, recorrências, cartões e compromissos)
```

### Cenário 02 — Edição Completa de Categorias e Subcategorias
```gherkin
Cenário: Gestor renomeia categoria e subcategoria e atualiza classificação DRE e cor identificadora
Dado que o contexto "Pessoal" possui a categoria de despesa "Moradia" com a subcategoria "Luz" e 12 lançamentos associados
Quando o Gestor edita a subcategoria "Luz" alterando o nome para "Energia Elétrica"
E edita a categoria "Moradia" alterando sua classificação no DRE para "Custo / Despesa Fixa" e seleciona a cor azul petróleo da paleta
Então ambos os nomes e configurações devem ser atualizados imediatamente na árvore e refletidos nos 12 lançamentos e relatórios de DRE sem perder histórico
E a trilha de auditoria deve registrar os valores anteriores e posteriores da edição
```

### Cenário 03 — Reorganização Hierárquica Segura em 2 Níveis (Mover, Promover e Rebaixar)
```gherkin
Cenário: Gestor move subcategoria para outro pai, promove subcategoria e bloqueia 3º nível ou troca de natureza
Dado que o contexto "Pessoal" possui as categorias raiz de despesa "Outras Despesas" (com subcategoria "Pedágio" usada em 5 lançamentos), "Transporte" (ativa) e a categoria de receita "Salário"
Quando o Gestor move a subcategoria "Pedágio" de "Outras Despesas" para a categoria pai "Transporte"
Então "Pedágio" deve passar a aparecer abaixo de "Transporte", e todos os 5 lançamentos vinculados devem refletir atomicamente "Transporte > Pedágio"
Quando o Gestor tenta colocar uma subcategoria abaixo de outra subcategoria ou mover "Pedágio" (Despesa) para abaixo de "Salário" (Receita)
Então o sistema deve impedir a operação explicando em português claro o limite de 2 níveis e a exigência da mesma natureza
Quando o Gestor promove uma subcategoria para categoria raiz ou rebaixa uma categoria raiz sem filhas para subcategoria de "Transporte"
Então a hierarquia e todos os vínculos associados devem ser atualizados atomicamente mantendo integridade total
```

### Cenário 04 — Exclusão Definitiva Segura Apenas Quando Sem Vínculos
```gherkin
Cenário: Sistema permite excluir categoria sem uso e bloqueia exclusão de categoria com vínculos sugerindo alternativas
Dado que o contexto "Pessoal" possui a categoria "Teste Errado" com 0 vínculos e 0 subcategorias, e a categoria "Alimentação" com 24 lançamentos e compras no cartão
Quando o Gestor solicita excluir definitivamente "Teste Errado" e confirma
Então "Teste Errado" deve ser removida definitivamente e registrada na auditoria
Quando o Gestor tenta excluir definitivamente "Alimentação"
Então o sistema deve impedir a exclusão exibindo mensagem humana informando que existem 24 vínculos ativos/históricos e oferecendo as opções "Inativar" ou "Mesclar / Substituir"
```

### Cenário 05 — Inativação Coordenada de Categoria Pai com Subcategorias Filhas
```gherkin
Cenário: Inativar categoria pai com subcategorias filhas trata as filhas em cascata preservando histórico
Dado que a categoria ativa "Lazer" possui duas subcategorias ativas ("Cinema" e "Viagens") e lançamentos passados registrados
Quando o Gestor solicita inativar a categoria "Lazer"
Então o sistema deve alertar claramente que 2 subcategorias ativas também serão inativadas em conjunto
Quando o Gestor confirma a inativação
Então "Lazer", "Cinema" e "Viagens" devem passar para situação inativa, deixando de aparecer nos seletores de novos lançamentos
E todos os lançamentos passados e relatórios históricos de DRE e extrato devem continuar exibindo "Lazer > Cinema" e "Lazer > Viagens" normalmente
```

### Cenário 06 — Mesclagem / Substituição Atômica entre Categorias e Subcategorias
```gherkin
Cenário: Mesclagem transfere atomicamente todos os vínculos da origem para o destino sem quebrar relatórios ou recorrências
Dado que o contexto "Pessoal" possui a categoria duplicada "Mercado" vinculada a 8 lançamentos, 1 regra de recorrência, 2 compras de cartão e 1 orçamento anual
E existe a subcategoria ativa de destino "Alimentação > Supermercado"
Quando o Gestor aciona "Mesclar / Substituir" em "Mercado" selecionando "Alimentação > Supermercado" como destino e escolhe arquivar/excluir a origem após migrar
Então em uma operação atômica todos os 8 lançamentos, a recorrência, as 2 compras no cartão e o item de orçamento devem passar a apontar para "Alimentação > Supermercado"
E a categoria "Mercado" deve ser arquivada/excluída conforme escolhido, com registro completo na auditoria informando a quantidade de itens transferidos
```

### Cenário 07 — Proteção de Categorias de Sistema
```gherkin
Cenário: Categorias padrão protegidas do sistema não podem ser excluídas, inativadas ou alteradas destrutivamente
Dado que o contexto possui a categoria de sistema "Encargos e Juros de Cartão"
Quando o Gestor acessa "Categorias & Subcategorias"
Então o item deve exibir selo claro "Padrão do sistema" e não deve disponibilizar botões de excluir, inativar ou mesclar para outra categoria
E se houver tentativa direta de inativação ou exclusão, o sistema deve rejeitar com mensagem humana explicativa
```

### Cenário 08 — Criação Rápida *Inline* nos Formulários Sem Perder Dados Digitados
```gherkin
Cenário: Gestor cria categoria e subcategoria direto no Lançamento Rápido sem perder os campos já preenchidos
Dado que o Gestor "Lucas" abriu o "Lançamento Rápido" (ou "Compra no Cartão" / "Regra de Recorrência") e já preencheu descrição "Consulta Tóbi", valor "R$ 250,00" e data "2026-12-04"
E a categoria "Pet" ainda não existe no contexto
Quando "Lucas" clica em "+ Nova" ao lado de Categoria, informa "Pet" e salva
Então a categoria "Pet" deve ser criada e selecionada automaticamente no campo Categoria sem perder descrição, valor ou data digitados
Quando mesmo sem existir nenhuma subcategoria prévia em "Pet", "Lucas" clica em "+ Nova" na área de Subcategoria, informa "Veterinário" e salva
Então a subcategoria "Veterinário" deve ser criada abaixo de "Pet" e selecionada automaticamente para que "Lucas" conclua o lançamento em seguida
E para um usuário "Operador" sem permissão de gerenciar categorias, os botões "+ Nova" não devem ser exibidos
```

### Cenário 09 — Unicidade de Nomes e Classificação DRE em Subcategorias
```gherkin
Cenário: Sistema impede nomes duplicados no mesmo nível e aplica herança ou ajuste DRE na subcategoria
Dado que o contexto já possui a categoria de despesa "Moradia" com a subcategoria "Aluguel"
Quando o Gestor tenta criar outra categoria de despesa chamada "  moradia  " ou outra subcategoria "aluguel" dentro de "Moradia"
Então o sistema deve impedir com mensagem clara informando que já existe item com esse nome neste nível
Quando o Gestor cria a subcategoria "Manutenção" dentro de "Moradia" (que está classificada como "Custo / Despesa Fixa")
Então "Manutenção" deve herdar por padrão "Custo / Despesa Fixa", podendo o Gestor ajustá-la opcionalmente para "Custo / Despesa Variável" caso deseje detalhamento fino no DRE
```

### Cenário 10 — Isolamento Multi-Tenant/Contexto e Linguagem 100% Humana
```gherkin
Cenário: Bloqueio de manipulação cruzada entre organizações ou contextos e comunicação 100% humana
Dado que existem dois contextos ("Empresa" e "Pessoal") na "Organização Alfa" e um contexto na "Organização Beta"
Quando um usuário tenta mover uma subcategoria do contexto "Empresa" para uma categoria pai do contexto "Pessoal" ou tenta excluir/mesclar uma categoria da "Organização Beta"
Então o sistema deve bloquear a operação por isolamento de contexto e organização e registrar tentativa anômala entre organizações em auditoria
E todas as confirmações, alertas de contagem de uso, classificações DRE e mensagens de erro exibidas na tela devem estar exclusivamente em português humano sem códigos técnicos ou enums crus
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

Para garantir alinhamento total de experiência do usuário e regras de negócio antes da modelagem arquitetural (`solution-architect`), submetemos **5 Decisões de Produto** para aprovação do PO:

1. **PD-01 (TASK-008) — Navegação e Visibilidade no Menu Lateral (`RF-094`):**
   - *Contexto:* Hoje Categorias ficam na segunda aba de `"Contextos & Categorias"`, passando despercebidas.
   - *Opções:*
     - **(A — Recomendada):** Criar item dedicado **"Categorias & Subcategorias"** no menu lateral (separando de `"Contextos Financeiros"` e alinhado ao lado de `"Centros de Custo"`), visível a todos com permissão de leitura de categorias (`category:read`).
     - **(B):** Manter página única `"Contextos & Categorias"`, apenas adicionando um atalho secundário no menu que abre diretamente na aba Categorias.

2. **PD-02 (TASK-008) — Regras de Exclusão, Inativação em Cascata e Mesclagem em Ciclos Fechados (`RF-098`, `RF-099`):**
   - *Contexto:* Precisamos definir como lidar quando o usuário exclui, inativa ou mescla categorias com uso histórico (inclusive se parte do histórico estiver dentro de um Ciclo Anual já `Fechado`).
   - *Opções:*
     - **(A — Recomendada):** (1) **Excluir definitivamente** somente quando `0` vínculos e `0` subcategorias; (2) **Inativar categoria pai** inativa suas subcategorias filhas em cascata mediante confirmação explícita; e (3) **Mesclar / Substituir** migra todos os vínculos de ciclos abertos/atuais/futuros e oferece escolha transparente quando houver lançamentos em ciclos fechados (por padrão preserva o histórico já encerrado de ciclos fechados inativando a origem para novos usos, **ou** permite migração histórica integral com registro em auditoria se o usuário tiver permissão de intervenção em ciclo fechado).
     - **(B):** Permitir apenas Inativar e Excluir (quando 0 vínculos), sem funcionalidade de mesclagem/substituição em massa.

3. **PD-03 (TASK-008) — Movimentação Hierárquica e Classificação DRE de Subcategorias (`RF-096`, `RF-097`):**
   - *Contexto:* Usuário pode querer transformar uma categoria em subcategoria (ou vice-versa), mover subcategorias entre categorias pai e ajustar a classificação DRE de subcategorias específicas.
   - *Opções:*
     - **(A — Recomendada):** Permitir **mover subcategoria** entre categorias pai da mesma natureza, **promover** subcategoria a raiz e **rebaixar** categoria raiz sem filhas a subcategoria (mantendo limite estrito de 2 níveis e atualizando vínculos automaticamente); e nas subcategorias, **herdar por padrão** a classificação DRE da categoria pai com **opção de ajuste individual** caso queira separar fixo vs. variável dentro da mesma categoria no DRE.
     - **(B):** Permitir apenas renomear e mover subcategoria entre pais (sem promover/rebaixar) e herdar obrigatoriamente a classificação DRE da categoria pai sem override na subcategoria.

4. **PD-04 (TASK-008) — Criação Rápida *Inline* nos Formulários Operacionais (`RF-100`):**
   - *Contexto:* Hoje quem está preenchendo um lançamento rápido, compra no cartão ou recorrência precisa sair do formulário e perder o preenchimento se faltar uma categoria ou subcategoria.
   - *Opções:*
     - **(A — Recomendada):** Disponibilizar ação rápida **`+ Nova`** ao lado dos campos `Categoria` e `Subcategoria` (inclusive permitindo adicionar subcategoria mesmo quando ainda não existir nenhuma naquela categoria) no `Lançamento Rápido`, `Compra no Cartão`, `Recorrência` e `Compromisso`, abrindo um mini-formulário leve sobreposto para usuários com permissão `category:manage` e selecionando automaticamente o item criado sem perder o preenchimento atual.
     - **(B):** Manter a criação exclusiva na tela de Categorias (exibindo apenas um link que abre a gestão em outra aba).

5. **PD-05 (TASK-008) — Personalização Visual (Cor, Ícone e Ordem de Exibição) (`RF-096.2`):**
   - *Contexto:* Em listas grandes, extratos e gráficos, cores e ordenação customizada ajudam a identificar visualmente categorias principais em segundos.
   - *Opções:*
     - **(A — Recomendada):** Permitir definir **cor discreta** (a partir de paleta editorial harmoniosa predefinida), **ícone opcional** e **ordem de exibição** nas categorias raiz (subcategorias herdam visualmente a cor do pai e seguem ordenação alfabética/manual dentro do pai), mantendo ordenação alfabética como padrão inicial.
     - **(B):** Manter categorias e subcategorias puramente textuais em ordem alfabética sem cor, ícone ou ordenação personalizada.
