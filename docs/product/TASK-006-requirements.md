# TASK-006 — Especificação de Requisitos de Produto (Endurecimento de Segurança e Implantação em Produção)

- **ID da Demanda:** TASK-006
- **Natureza:** Endurecimento de Segurança, Modelo 100% Sem E-mail, Confiabilidade Operacional e Prontidão para Produção (`.gamass.com.br`)
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-12-03
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Definição da Demanda: [TASK-006.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-006.md)
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md) (§8, §10 e Princípio Fundamental)
  - Especificação Funcional e Técnica: [Especificação-do-projeto.md](file:///home/capgestec/projetos/Controle_Financeiro/Especificação-do-projeto.md) (§14, §15 e §16)
  - Requisitos Anteriores: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md) a [TASK-005-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-005-requirements.md)

---

## 1. Mapeamento de Contexto

### 1.1. Problema de Negócio Central e Origem da Demanda
Com a conclusão funcional das Etapas 1 a 6, a plataforma já possui todo o ciclo financeiro completo (contas, movimentações, recorrências, ciclos anuais, reservas, cartões de crédito, DRE, fluxo de caixa projetado e consolidador multi-contexto). Entretanto, uma revisão independente geral de todo o monorepo (`MONOREPO-AUDIT`, 2026-12-03) emitiu parecer **`CHANGES_REQUESTED`** para entrada em produção, identificando **8 apontamentos (1 Crítico, 3 Altos, 3 Médios e 1 Baixo)** que comprometem a segurança real, a veracidade dos números em cenários de borda e a experiência do usuário quando publicado no servidor de produção (`.gamass.com.br`):

1. **Convites de equipe e recuperação de senha quebrados por dependência fantasma de e-mail (`CRÍTICO-01`):** Hoje, quando o usuário convida um familiar/sócio ou solicita *"Esqueci minha senha"*, o sistema exibe uma confirmação dizendo que um e-mail foi enviado — mas, em produção, não há servidor de e-mails e todas as mensagens são descartadas em memória. Por **decisão expressa do Product Owner**, a plataforma funcionará em modelo **100% sem e-mail e sem SMTP**, eliminando por completo qualquer envio de mensagens eletrônicas e oferecendo fluxos diretos, simples e seguros dentro da própria aplicação;
2. **Ausência de artefatos de implantação, backup e proteção de credenciais (`CRÍTICO-01`):** Faltam os artefatos oficiais de publicação em produção (proxy HTTPS, containerização, rotina automatizada de backup/restauração), e a credencial padrão de banco de desenvolvimento (`finance_app`) precisa ser obrigatoriamente substituída por segredo forte de produção;
3. **Proteção insuficiente contra abuso e concorrência na autenticação (`ALTO-01` e `ALTO-02`):** Falta proteção confiável contra tentativas repetidas em renovação de sessão e redefinição de senha (considerando corretamente o IP real atrás de proxy sem aceitar cabeçalhos falsificados), bloqueio de concorrência contra uso duplo de tokens e limite máximo de tamanho de requisições;
4. **Distorção silenciosa de câmbio `1:1` e coexistência de consolidação legada divergente (`ALTO-03`):** Na falta de uma cotação cambial cadastrada, certos fluxos internos assumem silenciosamente proporção `1:1` (fazendo moeda estrangeira valer igual à moeda local), e ainda existe uma tela/fluxo legado de consolidação que ignora cartões de crédito e causa divergência frente ao Consolidador oficial da Etapa 6;
5. **Robustez operacional e precisão temporal (`MÉDIO` e `BAIXO`):** Faltam cabeçalhos de segurança padrão web, suporte a múltiplas origens permitidas (CORS multi-origem), coordenação contra execução duplicada de rotinas diárias, controle explícito da sincronização cambial, consistência do fuso horário da organização em telas de planejamento/câmbio e estabilidade determinística de datas nos testes automatizados.

### 1.2. Diretriz Aprovada pelo PO: Operação 100% Sem E-mail e Sem SMTP
Em conformidade com a decisão do Product Owner (*"não usar e-mail e manter um sistema simples que não afaste o usuário"*):
- A plataforma **não utiliza e-mail nem servidor SMTP** em nenhum fluxo (o endereço de e-mail informado no cadastro permanece opcionalmente apenas como **identificador único de login**, sem jamais disparar mensagens);
- Todo o processo de **entrada de novos membros** (equipe/família) e de **recuperação de senha esquecida** passa a ser autossuficiente na própria interface (copiar/colar em 1 clique para enviar por WhatsApp ou presencialmente, além de códigos de emergência pessoais e suporte administrativo de último recurso no servidor);
- As **três arquiteturas possíveis** dentro desse modelo 100% sem e-mail (para escolha final do PO em `PD-01`) combinam:
  1. **Convites e Criação de Usuários:** Link único de convite copiável com validade curta (72h) e/ou criação direta pelo administrador com senha temporária e troca obrigatória no 1º acesso;
  2. **Recuperação de Senha:** Reset assistido pelo Proprietário/Admin para membros (via link único de 1h ou senha temporária), **Códigos Pessoais de Recuperação** guardados pelo próprio usuário para auto-atendimento (sem depender de ninguém!) e comando local seguro de emergência no servidor para o titular solo caso perca senha e códigos;
  3. **Segurança e UX Simples:** Expiração curta, uso único estrito, limitação de tentativas, revogação automática de sessões antigas, zero segredos gravados em logs ou exibidos novamente após a criação, e interface amigável com botões de 1 clique.

### 1.3. Usuários Beneficiados
- **Proprietário / Titular:** Publica a plataforma em `.gamass.com.br` sem precisar configurar ou pagar provedor de e-mail, gerencia sua equipe/família compartilhando convites e recuperações diretamente em 1 clique, protege seu próprio acesso com códigos de emergência pessoais, conta com backup rotativo e relatórios consolidados sem câmbio falso `1:1`.
- **Membros Convidados (Gestores, Operadores, Visualizadores):** Ingressam na organização em segundos abrindo o link recebido ou usando a senha temporária com troca imediata no primeiro acesso, sem depender de caixa de entrada ou spam.
- **Operador de Infraestrutura / Administrador do Servidor:** Dispõe de implantação padronizada em produção sem dependência externa de SMTP, verificação explícita de segredos fortes, backups automatizados testáveis, comando local seguro de resgate de emergência e proteção contra ataques automatizados.

### 1.4. Objetivos da Entrega (TASK-006)
1. Substituir integralmente os fluxos dependentes de e-mail por um modelo **100% sem e-mail e sem SMTP**, simples, honesto, sem burocracia e seguro para criação de usuários/convites e recuperação de senha (`PD-01`).
2. Garantir **prontidão completa para implantação em produção (`.gamass.com.br`)**, incluindo proxy seguro, proteção de credenciais do banco, cabeçalhos HTTP de segurança, CORS multi-origem e política de backup/restauração.
3. Blindar autenticação e disponibilidade contra **força bruta, falsificação de IP, condições de corrida em tokens/códigos e requisições abusivas**.
4. Eliminar **qualquer fallback cambial silencioso `1:1`** e **aposentar/unificar o resumo consolidado legado**, assegurando números 100% íntegros.
5. Garantir **fidelidade ao fuso horário da organização**, **execução coordenada única de rotinas diárias** e **estabilidade determinística de testes automatizados**.

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os requisitos `RF-074` a `RF-083` dão sequência direta à numeração do produto iniciada nas etapas anteriores (`TASK-001` a `TASK-005`).

### 2.1. Criação de Usuários, Convites e Recuperação de Acesso 100% Sem E-mail (`RF-074` a `RF-076`)

#### **RF-074 — Gestão de Convites e Criação de Usuários 100% Sem E-mail**
O sistema deve permitir incorporar novos membros à organização diretamente pela interface de Equipe e Permissões **sem qualquer envio de e-mail**, exibindo informações claras e acionáveis em 1 clique:
- **RF-074.1 (Convite por Link Único Copiável — Prazo Curto e Uso Único):**
  - Ao criar um convite informando identificador de acesso (e-mail ou usuário), papel e contextos autorizados, o sistema gera um token único protegido com validade curta (ex.: 72 horas) e exibe imediatamente um cartão de confirmação com o **link completo de aceitação do convite** e botão **"Copiar link"** para envio direto (WhatsApp, mensageiro ou entrega direta);
  - Ao abrir o link, o convidado define seu nome completo e sua própria senha pessoal (ou confirma sua senha atual se já possuir conta em outra organização) e ingressa imediatamente com as permissões concedidas.
- **RF-074.2 (Criação Direta pelo Administrador com Senha Temporária — se Opção B ou C aprovada em `PD-01`):**
  - O Proprietário/Administrador pode optar por cadastrar diretamente um novo usuário na tela de Equipe informando nome completo, identificador de login, papel e contextos autorizados;
  - O sistema gera automaticamente uma **senha temporária forte** com validade curta (ex.: 24 horas), exibida **uma única vez** na tela com botão **"Copiar dados de acesso"**, e marca a conta com **troca obrigatória de senha no 1º acesso**;
  - No primeiro login com a senha temporária, o sistema bloqueia o acesso às telas financeiras até que o usuário defina sua nova senha definitiva (garantindo privacidade individual após o 1º acesso);
  - Caso o identificador informado já pertença a um usuário existente em outra organização do sistema, o administrador **não pode** definir senha temporária para a conta alheia — o sistema aplica automaticamente o vínculo seguro via link de convite copiável.
- **RF-074.3 (Proteção Pós-Criação e Revogação):** Links de convite e senhas temporárias são exibidos **uma única vez** no momento da geração e armazenados somente em forma protegida (hash criptográfico), nunca ficando visíveis na listagem de pendentes nem gravados em logs; caso o administrador perca antes do aceite/primeiro uso, basta revogar e gerar um novo.

#### **RF-075 — Recuperação de Senha 100% Sem E-mail**
O sistema deve eliminar completamente a mensagem falsa de *"enviamos um e-mail"* e oferecer meios seguros e sem atrito para recuperação de acesso sem SMTP:
- **RF-075.1 (Tela "Esqueci minha senha" Honesta e Clara):**
  - A tela de recuperação **nunca** deve mencionar envio de e-mail;
  - Em linguagem simples e humana, apresenta as opções reais disponíveis conforme a modalidade aprovada em `PD-01`: (a) redefinição imediata usando um **Código Pessoal de Recuperação** (se Opção C aprovada), (b) instrução clara para solicitar um link/acesso temporário ao **Administrador da organização**, ou (c) orientação ao titular de servidor próprio sobre o **comando administrativo local de emergência**.
- **RF-075.2 (Redefinição Assistida pelo Proprietário/Administrador para Membros):**
  - Na tela de Equipe e Permissões, o Proprietário (ou usuário com permissão de gestão de equipe) pode acionar **"Redefinir acesso"** para um membro ativo da mesma organização, gerando um **link temporário único de redefinição (validade de 1 hora)** — ou senha temporária de troca obrigatória no próximo acesso, conforme `PD-01` — exibido uma única vez na tela para copiar em 1 clique;
  - Se o usuário pertencer a múltiplas organizações, um administrador de uma organização **não** tem autoridade para resetar a senha global que dá acesso às demais organizações do usuário (nesse caso, orienta-se o uso do Código Pessoal de Recuperação ou suporte do servidor para proteger a soberania do usuário em outros tenants!).
- **RF-075.3 (Códigos Pessoais de Recuperação de Uso Único — Auto-Atendimento sem Servidor de E-mail — se Opção C aprovada em `PD-01`):**
  - Ao criar sua conta pela primeira vez (e acessível a qualquer momento nas Configurações de Segurança do perfil), o usuário recebe um conjunto de **6 códigos pessoais de recuperação de uso único** exibidos uma única vez, com botão de **"Copiar códigos"** e **"Baixar arquivo de segurança"** (sem bloquear o uso, apenas orientando guardar em local seguro);
  - Na tela *"Esqueci minha senha"*, o próprio usuário (inclusive o **titular solo** de uso pessoal) pode informar seu identificador de login + **1 código pessoal de recuperação válido** + **nova senha desejada**, recuperando seu acesso na hora sem depender de administrador nem de terminal do servidor;
  - O usuário autenticado pode gerar um novo conjunto de códigos a qualquer momento mediante confirmação da senha atual, invalidando imediatamente todos os códigos anteriores não utilizados; o sistema exibe no perfil quantos códigos ainda restam disponíveis (ex.: *"4 de 6 códigos restantes"*), sem nunca exibir novamente os códigos já emitidos.
- **RF-075.4 (Comando Administrativo Local de Emergência no Servidor):**
  - Como último recurso para o titular solo que perder simultaneamente sua senha e seus códigos de recuperação (ou caso escolhida Opção A/B em `PD-01`), o servidor dispõe de procedimento administrativo local seguro (executado apenas por quem tem acesso administrativo à máquina do servidor) para emitir um link temporário único de redefinição (validade de 1 hora), sem gravar o token em arquivos de log.

#### **RF-076 — Uso Único Estrito, Revogação de Sessões, Auditoria e Proteção de Segredos**
- **RF-076.1 (Atomicidade contra Corrida na Renovação de Sessão e Recuperação):** Se duas requisições simultâneas tentarem consumir o mesmo token de atualização (`refresh`), link de convite, link de redefinição, senha temporária ou código pessoal de recuperação, apenas a primeira pode ter sucesso; qualquer tentativa concorrente ou repetida deve ser rejeitada imediatamente, protegendo a família de sessão em casos anômalos de `refresh`.
- **RF-076.2 (Revogação Imediata de Sessões Pós-Redefinição):** A conclusão de qualquer redefinição de senha (via link administrativo, código pessoal de recuperação, troca obrigatória de senha temporária ou comando de emergência) revoga instantaneamente todas as sessões ativas do usuário em todos os dispositivos e navegadores.
- **RF-076.3 (Auditoria Completa sem Vazamento de Segredos):** Toda emissão e uso de convite, criação com senha temporária, redefinição assistida pelo administrador, uso/regeneração de código pessoal de recuperação e comando local de emergência gera registro na trilha de auditoria imutável informando autor, alvo, ação e horário — **jamais gravando o texto do token, link, senha temporária ou código em logs da aplicação ou na auditoria**.

---

### 2.2. Integridade Cambial, Consolidação Única e Consistência Temporal (`RF-077` a `RF-079`)

#### **RF-077 — Eliminação Absoluta de Fallback Cambial Silencioso `1:1`**
O sistema **nunca** deve converter silenciosamente uma moeda estrangeira usando razão `1:1` quando não houver cotação cadastrada para aquele par de moedas (`PD-04`).
- **RF-077.1 (Movimentações e Conversões Transacionais):** Operações financeiras que exijam conversão de moeda (transferências, liquidações multimoeda, ajustes) sem cotação disponível devem exigir explicitamente a taxa informada pelo usuário ou bloqueio claro orientando cadastrar a cotação na tela de Moedas e Cotações.
- **RF-077.2 (Demonstrativos, Saldos e Consolidações):** Quando um saldo ou demonstrativo precisar converter contas/lançamentos de outra moeda e não existir cotação registrada para o par na data ou em datas anteriores:
  - Jamais atribuir taxa `1:1` fictícia nos somatórios;
  - Aplicar a política definida pelo PO em `PD-04` (sinalizar em linguagem humana qual par de moedas e data está sem cotação, mantendo a integridade do cálculo sem valores distorcidos).

#### **RF-078 — Unificação na Visão Consolidada Oficial (Depreciação do Resumo Legado)**
O sistema deve manter uma **única fonte oficial de verdade** para consolidação entre múltiplos contextos financeiros (`PD-05`).
- **RF-078.1:** A visão consolidada da organização deve refletir integralmente todos os módulos entregues até a Etapa 6 (contas bancárias, os 4 Saldos, obrigações, cartões de crédito/faturas e eliminação automática de transferências internas e intercontexto) com consulta eficiente sem lentidão N+1.
- **RF-078.2:** A rota/tela legada inicial de resumo consolidado (que omitia cartões de crédito e sofria de lentidão N+1) deve ser substituída/redirecionada para o **Consolidador Multi-Contexto oficial da Etapa 6**, evitando qualquer divergência numérica entre telas da plataforma.

#### **RF-079 — Consistência do Fuso Horário da Organização no Planejamento e Câmbio**
- **RF-079.1 (Ciclos Anuais e Telas de Planejamento):** A sugestão inicial de ano/data na criação e consulta de Ciclos Financeiros Anuais (assim como qualquer cálculo de "hoje" nas telas do sistema) deve obedecer estritamente ao **fuso horário oficial configurado na organização/contexto** (ex.: `America/Sao_Paulo`), evitando que nas últimas horas de 31 de dezembro no Brasil o sistema sugira o ano seguinte antecipadamente por utilizar UTC do navegador ou servidor.
- **RF-079.2 (Referência Temporal nas Cotações Cambiais):** A data civil padrão utilizada na consulta e sincronização de cotações cambiais deve respeitar o fuso horário civil configurado na organização/provedor de origem (ex.: data de fechamento PTAX no horário de Brasília), evitando descompasso de um dia em conversões noturnas.

---

### 2.3. Confiabilidade Operacional, Segurança de Produção e Backup (`RF-080` a `RF-083`)

#### **RF-080 — Coordenação Única e Controle Explícito das Rotinas Diárias Automáticas**
- **RF-080.1 (Controle Explícito de Sincronização Cambial):** A sincronização diária automática de cotações externas (`PTAX/BCB` e `Frankfurter`) deve possuir chave explícita de ativação por ambiente (permitindo desativação limpa em ambientes isolados ou de teste sem tentativas falhas em segundo plano).
- **RF-080.2 (Execução Única Coordenada — Anti-Duplicidade):** Todas as rotinas automáticas diárias (promoção de ocorrências recorrentes para a janela operacional e sincronização de cotações) devem utilizar mecanismo de coordenação exclusiva (trava/lock distribuído no banco) garantindo que reinícios ou múltiplas instâncias da aplicação não disparem execuções concorrentes duplicadas.

#### **RF-081 — Rotina Automatizada de Backup e Procedimento Verificável de Restauração**
O ambiente de produção deve operar com proteção contínua contra perda de dados financeiros e comprovantes anexados (`PD-02`).
- **RF-081.1 (Backup Automatizado Agendado):** Execução periódica automatizada sem interromper a operação diária, abrangendo integralmente os dados financeiros da base relacional e os arquivos de comprovantes anexados.
- **RF-081.2 (Retenção e Verificação de Restauração):** Manutenção de janelas de retenção conforme definido em `PD-02`, acompanhada de procedimento operacional documentado e testado de restauração integral para comprovar que o sistema volta ao ar com 100% da integridade financeira e das políticas de isolamento preservadas.

#### **RF-082 — Hardening de Credenciais, Origens Permitidas (CORS) e Borda de Produção**
- **RF-082.1 (Proibição de Senha Padrão em Produção):** O sistema deve recusar a inicialização em ambiente de produção caso detecte credenciais padrão de desenvolvimento (como a senha inicial de desenvolvimento da role da aplicação no banco) ou segredos de assinatura fracos/padrão.
- **RF-082.2 (Suporte a Múltiplas Origens Confiáveis — CORS Multi-Origem):** A aplicação deve aceitar configuração de **uma ou múltiplas origens permitidas explícitas** (ex.: múltiplos subdomínios sob `.gamass.com.br` configurados em lista), validando exatamente a origem da requisição tanto nas rotas gerais quanto nas proteções de renovação de sessão e bloqueando origens não autorizadas (ou uso de curinga aberto `*` em produção).

#### **RF-083 — Comunicação 100% Humana em Segurança e Erros Operacionais (`RF-068`)**
Todas as mensagens decorrentes das proteções adicionadas na `TASK-006` — limite de tentativas atingido, tamanho máximo de arquivo/requisição excedido, token/código expirado ou já utilizado, exigência de troca de senha temporária no primeiro acesso, cotação cambial ausente, orientação de recuperação sem e-mail ou origem bloqueada — devem ser traduzidas para **português claro e humano**, sem exibir códigos técnicos internos, stacktraces ou enums crus ao usuário final.

---

## 3. Requisitos Não Funcionais (RNF)

### 3.1. Segurança de Borda, Sessões e Credenciais
- **RNF-047 (Arquitetura de Implantação Containerizada para `.gamass.com.br`):** O produto deve contar com artefatos padronizados e reproduzíveis de publicação em produção sem qualquer dependência de servidor de e-mail (build otimizado da interface web e da API, execução com usuário não privilegiado, proxy reverso com HTTPS/TLS, entrega de ativos estáticos e encerramento gracioso de conexões e jobs).
- **RNF-048 (Proteção Confiável contra Força Bruta e Abuso — Rate Limit):**
  - Aplicar limitação de taxa específica e rigorosa em todos os fluxos de entrada e recuperação de acesso: login, cadastro, **renovação de sessão (`refresh`)**, **redefinição de senha (`resetPassword`)**, tentativa de **código pessoal de recuperação** e **1º acesso com senha temporária** (com proteção adicional contra enumeração de contas);
  - Identificar o endereço IP real do solicitante exclusivamente através de configuração explícita de **proxies confiáveis**, ignorando cabeçalhos de encaminhamento forjados quando a requisição não vier de proxy autorizado, impedindo tanto a burla por spoofing quanto o bloqueio coletivo indevido de todos os usuários atrás do mesmo proxy.
- **RNF-049 (Cabeçalhos de Segurança HTTP e Limite de Tamanho de Requisição):**
  - Todas as respostas da aplicação devem incluir cabeçalhos modernos de segurança web (proteção contra clickjacking, MIME sniffing, política restritiva de referência e HSTS em HTTPS);
  - Todas as rotas HTTP devem impor limite máximo de tamanho de corpo de requisição (compatível com uploads de comprovantes permitidos até 10 MB e limite restrito padrão para requisições JSON comuns), rejeitando cargas abusivas antes de sobrecarregar memória.
- **RNF-050 (Atomicidade e Bloqueio Concorrente em Tokens, Senhas Temporárias e Códigos):** Operações de consumo/rotação de tokens de sessão, aceite de convite, consumo de link de redefinição, validação de senha temporária e consumo de código pessoal de recuperação devem operar sob bloqueio transacional estrito (garantindo uso único real mesmo sob requisições paralelas no mesmo milissegundo).
- **RNF-051 (Gestão Segura de Segredos e Sigilo em Logs):** Nenhuma credencial produtiva, senha de banco ou chave de assinatura JWT pode ser versionada em código-fonte; segredos de produção são injetados exclusivamente por ambiente seguro, com rotação obrigatória da senha de desenvolvimento da role do banco antes da primeira publicação. Além disso, tokens de convite, links de redefinição, senhas temporárias e códigos pessoais de recuperação **devem ser armazenados somente via hash criptográfico e jamais impressos em logs ou na trilha de auditoria**.

### 3.2. Confiabilidade, UX Simples e Qualidade Contínua
- **RNF-052 (Recuperabilidade Garantida — Backup & Restore):** O processo de backup deve preservar consistência transacional instantânea (snapshot íntegro) sem corrupção por escrita concorrente, atendendo à meta de ponto de recuperação (RPO) definida em `PD-02`.
- **RNF-053 (Determinismo Temporal nos Testes Automatizados):** Toda a suíte de testes automatizados (unitários, integração e interface) deve utilizar datas fixas controladas e explícitas em seus cenários e asserções, eliminando falhas intermitentes causadas pela virada de mês, ano ou fuso horário da máquina executora.
- **RNF-054 (Simplicidade Operacional e Zero Burocracia na UX):** Os fluxos sem e-mail de convite, cadastro direto, códigos pessoais de recuperação e redefinição assistida devem manter interface limpa e direta (botões de copiar em 1 clique, textos humanos explicativos e ausência de etapas burocráticas que afastem o usuário pessoal ou a pequena empresa).

---

## 4. Matriz de Rastreabilidade (Achados da Auditoria ➔ Requisitos ➔ Gherkin)

| Achado (`MONOREPO-AUDIT`) | Descrição Resumida | Requisitos Relacionados | Critérios Gherkin |
| :--- | :--- | :--- | :--- |
| **CRÍTICO-01 (Sem E-mail / SMTP)** | Eliminação de SMTP; convites, criação de usuários e recuperação de senha 100% na plataforma | `RF-074`, `RF-075`, `RF-076.3`, `RF-083`, `RNF-051`, `RNF-054` | Cenário 01, Cenário 02 |
| **CRÍTICO-01 (Deploy/Backup/Senha)** | Artefatos Docker/NGINX, backup/restore e senha `finance_app` | `RF-081`, `RF-082.1`, `RNF-047`, `RNF-051`, `RNF-052` | Cenário 09, Cenário 10 |
| **ALTO-01 (Rate Limit/Proxy)** | Throttle em `/refresh`, `/reset` e códigos de recuperação + IP confiável atrás de proxy | `RNF-048`, `RF-083` | Cenário 04 |
| **ALTO-02 (Concorrência/BodyLimit)** | Bloqueio concorrente em tokens/códigos + limite de tamanho HTTP | `RF-076`, `RNF-049`, `RNF-050` | Cenário 03, Cenário 10 |
| **ALTO-03 (Câmbio & Legado)** | Fim do fallback `1:1` e depreciação do resumo legado | `RF-077`, `RF-078` | Cenário 05, Cenário 06 |
| **MÉDIO-01/02/03 & BAIXO-01** | `secureHeaders`, CORS multi-origem, fuso horário, job lock, `FX_SYNC_ENABLED`, testes determinísticos | `RF-079`, `RF-080`, `RF-082.2`, `RNF-049`, `RNF-053` | Cenário 07, Cenário 08, Cenário 09, Cenário 10 |

---

## 5. Premissas, Restrições e Fora de Escopo

### 5.1. Premissas
- O servidor de destino onde a plataforma será publicada sob `.gamass.com.br` possui suporte a execução containerizada (Docker) com gerenciamento de certificados TLS/HTTPS no proxy reverso NGINX e volume persistente para banco e backups.
- Os requisitos funcionais de domínio financeiro das Etapas 1 a 6 já estão entregues e não devem sofrer regressão comportamental nem perda de dados durante o endurecimento e unificação da consolidação.
- As variáveis sensíveis de produção (segredo JWT, senha exclusiva da role de banco e lista de origens CORS) serão fornecidas no ambiente de implantação antes da subida oficial — sem necessidade de configurar qualquer variável de SMTP ou servidor de e-mails.

### 5.2. Restrições de Negócio
- **Zero Dependência de E-mail:** Nenhum fluxo do produto pode depender de envio de e-mails, exigir servidor SMTP ou exibir mensagens sugerindo que e-mails foram enviados. O endereço de e-mail do usuário atua exclusivamente como identificador único de login.
- **Sigilo de Segredos Gerados na Tela:** Links de convite, links de redefinição, senhas temporárias e códigos pessoais de recuperação são exibidos **uma única vez** no momento da geração e armazenados apenas via hash criptográfico, nunca aparecendo em logs de sistema ou auditoria.
- **Proibição de Valores Falsos:** É estritamente proibido mascarar ausência de cotação cambial assumindo razão `1:1` em cálculos consolidados ou conversões financeiras.

### 5.3. Explicitamente Fora de Escopo nesta Tarefa
- Integração com qualquer servidor SMTP ou serviço externo de e-mail transacional (removido definitivamente por decisão do PO).
- Novas funcionalidades financeiras comerciais ou módulo SaaS de assinaturas/planos/cobrança (Etapa 7 do roadmap).
- Autenticação social externa (Google/Microsoft OAuth) ou 2FA via SMS/aplicativo externo.
- Replicação ativa multi-região ou cluster de banco de dados em alta disponibilidade multi-nó (foco em implantação containerizada sólida em servidor local `.gamass.com.br` com backup e restauração confiáveis).

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Convite e Criação Direta de Usuário 100% Sem E-mail
```gherkin
Cenário: Administrador integra novo membro via link copiável ou acesso temporário sem qualquer envio de e-mail
Dado que a organização "Empresa Alfa" opera no modelo 100% sem e-mail e sem SMTP
Quando o Proprietário cria um convite para "socia@empresa.com.br" com papel "Gestor Financeiro"
Então o sistema deve gerar um convite de uso único válido por 72 horas e exibir imediatamente na tela o link de aceitação com botão "Copiar link"
E nenhuma mensagem mencionando envio de e-mail deve ser exibida, nem o token em texto claro deve ser registrado em logs do servidor
Quando "socia@empresa.com.br" acessa o link copiado, define sua própria senha e conclui o aceite
Então ela ingressa normalmente na "Empresa Alfa" e uma segunda abertura do mesmo link deve ser rejeitada
E caso o Proprietário opte pelo fluxo de cadastro direto de novo usuário com senha temporária (quando habilitado), o novo membro deve ser obrigado a definir uma nova senha pessoal no seu 1º login antes de acessar qualquer dado financeiro
```

### Cenário 02 — Recuperação de Senha 100% Sem E-mail (Códigos Pessoais + Apoio Administrativo)
```gherkin
Cenário: Usuário recupera acesso sem e-mail usando código pessoal de recuperação ou link único emitido pelo Proprietário
Dado que o sistema opera 100% sem e-mail e o usuário titular "Marcos" guardou seus 6 códigos pessoais de recuperação gerados no cadastro
Quando "Marcos" acessa a tela "Esqueci minha senha" e informa seu login, um código pessoal de recuperação válido e sua nova senha
Então o sistema deve validar o código (armazenado via hash), atualizar a senha de "Marcos", marcar aquele código como já utilizado e revogar imediatamente todas as suas sessões ativas
E uma nova tentativa de usar o mesmo código pessoal de recuperação deve ser rejeitada com mensagem clara em linguagem humana
Quando o membro convidado "Carlos" (da organização "Empresa Alfa") esquece sua senha e não tem mais códigos disponíveis
Então a tela "Esqueci minha senha" deve orientá-lo de forma clara (sem citar e-mail) a solicitar recuperação ao administrador da organização
E o Proprietário pode gerar na tela de "Equipe e Permissões" um link temporário único de redefinição (válido por 1 hora) exibido uma única vez e registrado na auditoria (sem expor o token no log)
```

### Cenário 03 — Bloqueio de Concorrência (Uso Único Real) em Refresh, Redefinição e Códigos
```gherkin
Cenário: Requisições concorrentes com o mesmo token de atualização de sessão, redefinição de senha ou código de recuperação permitem no máximo um único uso
Dado que um usuário possui um token válido de redefinição de senha, código pessoal de recuperação ou renovação de sessão
Quando duas solicitações idênticas chegam exatamente no mesmo instante tentando consumir o mesmo segredo de uso único
Então apenas a primeira solicitação processada deve ser concluída com sucesso
E a segunda solicitação concorrente deve ser rejeitada com mensagem clara informando que o link, código ou sessão já foi utilizado ou expirou
E no caso de renovação de sessão concorrente anômala, a família de sessão deve ser protegida contra reutilização indevida
```

### Cenário 04 — Rate Limit Confiável com Proxy de Borda e Proteção contra Falsificação de IP
```gherkin
Cenário: Sistema aplica limite de tentativas em refresh, redefinição e códigos de recuperação identificando IP real somente via proxy confiável
Dado que o servidor está publicado atrás do proxy reverso confiável da infraestrutura e o limite de tentativas para recuperação/refresh foi configurado
Quando um atacante envia múltiplas requisições seguidas para tentar adivinhar um código de recuperação ou redefinir senha tentando falsificar endereços diferentes em cabeçalhos de encaminhamento sem passar pelo proxy confiável
Então o sistema deve ignorar o cabeçalho falsificado, identificar o endereço real da origem e bloquear as tentativas excessivas com mensagem humana de aguardar alguns instantes
E usuários legítimos em outros endereços reais atrás do proxy confiável não devem ser bloqueados indevidamente pelo tráfego de outro usuário
```

### Cenário 05 — Fim do Fallback Cambial Silencioso `1:1`
```gherkin
Cenário: Ausência de cotação cambial impede soma falsa 1:1 e alerta claramente em linguagem humana
Dado que a organização tem moeda base "BRL" e possui uma conta em "USD" com saldo de US$ 1.000,00
E não existe nenhuma cotação cambial registrada entre "USD" e "BRL" no histórico
Quando o usuário tenta consultar o consolidado em "BRL" ou executar operação que exija conversão para "BRL"
Então o sistema jamais deve assumir taxa fictícia 1:1 somando R$ 1.000,00 ao patrimônio brasileiro
E deve sinalizar claramente em linguagem humana que falta cotação de "USD" para "BRL", orientando cadastrar a taxa em Moedas e Cotações
```

### Cenário 06 — Consolidação Única Oficial (Depreciação do Resumo Legado)
```gherkin
Cenário: Navegação para visão consolidada direciona ao Consolidador oficial incluindo cartões e eliminando transferências
Dado que a organização possui os contextos "Empresa" e "Pessoal" com faturas de cartão em aberto e uma transferência intercontexto de R$ 2.000,00 entre eles
Quando o Proprietário acessa a visão consolidada da organização por qualquer atalho da navegação
Então o sistema deve apresentar o Consolidador Multi-Contexto oficial da Etapa 6 (sem exibir números divergentes de resumo legado)
E o consolidado deve refletir corretamente o impacto dos cartões de crédito no Saldo Comprometido e eliminar os R$ 2.000,00 da transferência interna nos totais de receitas e despesas
```

### Cenário 07 — Fidelidade ao Fuso Horário da Organização em Ciclos Anuais e Câmbio
```gherkin
Cenário: Virada de noite em UTC mantém data e ano civil corretos no fuso horário da organização
Dado que a organização possui fuso horário configurado como "America/Sao_Paulo" (UTC-3)
E o relógio atual corresponde a "2026-12-31 22:30" em São Paulo (já sendo "2027-01-01 01:30" em UTC)
Quando o Gestor abre a criação de Ciclo Anual ou consulta a cotação diária padrão
Então o sistema deve sugerir o ano civil "2026" e utilizar a data civil "2026-12-31" conforme o fuso da organização, sem avançar indevidamente para 2027
```

### Cenário 08 — Coordenação Única e Controle Explícito da Rotina Diária
```gherkin
Cenário: Rotina diária de câmbio e promoção operacional respeita ativação por ambiente e evita execução dupla simultânea
Dado que a aplicação inicia com sincronização cambial habilitada explicitamente no ambiente de produção
Quando duas instâncias ou reinícios disparam simultaneamente a rotina diária de atualização de cotações e janela operacional
Então apenas uma execução deve obter a trava exclusiva e processar o ciclo do dia sem duplicar registros ou gerar conflitos
E quando a sincronização cambial estiver explicitamente desativada na configuração do ambiente, nenhuma chamada externa de cotação deve ser disparada em segundo plano
```

### Cenário 09 — Bloqueio de Credenciais Inseguras e Validação de CORS Multi-Origem em Produção
```gherkin
Cenário: Aplicação impede subida em produção com senha padrão de desenvolvimento e valida múltiplas origens permitidas
Dado que a aplicação está configurada para executar em ambiente de produção
Quando a variável de conexão utiliza a senha padrão de desenvolvimento da role do banco ou a configuração de CORS utiliza curinga aberto "*"
Então a aplicação deve recusar a inicialização imediatamente registrando erro claro de configuração insegura
Quando as credenciais fortes exclusivas são fornecidas e o CORS é configurado com duas origens confiáveis ("https://financeiro.gamass.com.br,https://app.gamass.com.br")
Então requisições originadas de ambos os subdomínios confiáveis devem ser aceitas normalmente enquanto origens externas não listadas são rejeitadas
```

### Cenário 10 — Segurança de Borda, Limite de Carga Abusiva e Backup/Restauração Íntegra
```gherkin
Cenário: Requisições abusivas são bloqueadas, cabeçalhos de segurança são entregues e backup restaura dados intactos
Dado que a plataforma está em produção sob proxy HTTPS com cabeçalhos de segurança e limite de payload configurados
Quando um cliente envia uma requisição JSON anormalmente grande excedendo o limite permitido
Então o sistema deve rejeitar a carga com mensagem clara em linguagem humana sem degradar a memória do servidor
E todas as respostas devem conter os cabeçalhos obrigatórios de proteção web
Quando é executado um backup automatizado seguido de simulação de restauração em ambiente limpo
Então todas as contas, lançamentos, reservas, cartões, trilhas de auditoria e políticas de isolamento entre organizações devem ser restaurados com 100% de exatidão monetária
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

Com a decisão já aprovada do PO de **não utilizar e-mail nem SMTP**, reformulamos a **`PD-01`** com opções concretas para gestão de usuários, convites e senhas 100% sem e-mail, mantendo intactas as demais decisões (`PD-02` a `PD-06`) para aprovação antes da arquitetura técnica (`solution-architect`):

1. **PD-01 (TASK-006 — Revisada para 100% Sem E-mail) — Modelo Operacional de Criação de Usuários, Convites e Recuperação de Senha (`RF-074`, `RF-075`, `RF-076`):**
   - *Contexto:* Como o produto funcionará **100% sem servidor de e-mail / SMTP**, é necessário definir qual combinação de mecanismos simples e seguros atenderá convites/criação de usuários e recuperação de senha esquecida.
   - *Opções:*
     - **(A) Enxuto — Links Únicos Copiáveis + Resgate Local no Servidor:**
       - *Convites:* Proprietário gera **link único copiável (72h)** na tela de Equipe e manda via WhatsApp; o convidado define sua própria senha ao aceitar.
       - *Senha esquecida:* Proprietário gera **link temporário de redefinição (1h)** na tela de Equipe para membros da organização; titular solo que esquecer a senha usa comando local administrativo no servidor.
       - *Prós:* Muito simples de manter e o administrador nunca vê nem define a senha do colaborador. *Contra:* Usuário pessoal solo depende do servidor se esquecer a senha.
     - **(B) Administração Direta — Senha Temporária com Troca Obrigatória no 1º Acesso:**
       - *Criação/Convites:* Proprietário cadastra o membro diretamente recebendo na tela uma **senha temporária forte (validade 24h)** exibida uma única vez para copiar e enviar no WhatsApp, exigindo **troca obrigatória de senha no 1º login** (mantendo link copiável apenas quando o usuário já existir em outra organização).
       - *Senha esquecida:* Proprietário redefine o membro gerando nova senha temporária com troca obrigatória; titular solo usa comando local administrativo no servidor.
       - *Prós:* Familiar para pequenas empresas ("aqui está seu login e senha provisória"). *Contras:* Admin manuseia senha temporária inicial e titular solo ainda depende do servidor se esquecer a senha.
     - **(C — Recomendada) Fluxo Completo Sem E-mail (Link ou Acesso Temporário + Códigos Pessoais de Recuperação + Resgate Local):**
       - *Criação/Convites:* Na tela de Equipe, o Proprietário pode escolher livremente entre **(1) Gerar link de convite copiável (72h)** — padrão onde o convidado cria sua senha — **ou (2) Criar acesso direto com senha temporária copiável (24h)** com troca obrigatória imediata no 1º acesso (para novos usuários sem conta prévia).
       - *Senha esquecida:*
         1. **Auto-atendimento sem depender de ninguém:** No cadastro inicial (e no perfil), todo usuário recebe **6 códigos pessoais de recuperação de uso único** para copiar/salvar em 1 clique — permitindo que qualquer pessoa (especialmente o **titular solo**) redefina sua senha na tela *"Esqueci minha senha"* sem abrir terminal no servidor;
         2. **Apoio do Administrador:** Para membros da equipe, o Proprietário também pode gerar em 1 clique na tela de Equipe um **link único temporário de redefinição (1h)**;
         3. **Último recurso no servidor:** Comando local seguro para o operador do servidor apenas caso um titular solo perca tanto a senha quanto todos os seus códigos pessoais.
       - *Segurança garantida:* Uso único atômico, hash criptográfico, expiração curta, limitação de tentativas (`rate-limit`), revogação imediata de todas as sessões após redefinição e zero segredos gravados em logs.

2. **PD-02 (TASK-006) — Política de Frequência e Retenção de Backup em Produção (`RF-081`, `RNF-052`):**
   - *Contexto:* Em produção, uma falha de disco ou erro operacional não pode causar perda de histórico financeiro de meses/anos.
   - *Opções:*
     - **(A — Recomendada):** Backup automático **diário** (na madrugada no fuso da organização) com **retenção rotativa em camadas: 7 backups diários + 4 backups semanais + 6 backups mensais** (cobrindo os últimos 6 meses com baixo consumo de espaço), abrangendo banco de dados e anexos/comprovantes, com roteiro testado de restauração.
     - **(B):** Backup automático diário mantendo apenas os últimos **7 dias corridos** (menor uso de disco, porém menor janela para recuperar incidentes descobertos tardiamente).

3. **PD-03 (TASK-006) — Política de Segurança para Credencial da Role de Banco (`finance_app`) e Segredos em Produção (`RF-082.1`, `RNF-051`):**
   - *Contexto:* A migração inicial criou a role `finance_app` com uma senha padrão de desenvolvimento (`finance_app_dev_password`).
   - *Opções:*
     - **(A — Recomendada):** Proibir a senha padrão de desenvolvimento em ambiente de produção: fornecer procedimento claro na subida inicial para definir senha forte exclusiva na role do banco via segredo de ambiente, e **bloquear a inicialização da API em produção** caso a configuração contenha a senha de desenvolvimento ou segredos JWT/padrão fracos.
     - **(B):** Apenas documentar a recomendação de troca manual de senha no guia de deploy, sem travar a inicialização automática caso alguém esqueça de alterar.

4. **PD-04 (TASK-006) — Comportamento Quando Faltar Cotação Cambial em Relatórios/Consolidações (`RF-077`):**
   - *Contexto:* Hoje, se não houver taxa cambial cadastrada entre duas moedas (ex.: USD e BRL), um fallback interno pode assumir silenciosamente `1:1` (tratando US$ 100 como R$ 100).
   - *Opções:*
     - **(A — Recomendada):** **Eliminar totalmente o fallback `1:1`.** Em operações pontuais (transferência/baixa), bloquear exigindo taxa ou cadastro. Em painéis/consolidações multi-moeda onde faltar cotação para um par específico, **não incluir conversão falsa `1:1` na soma consolidada** — exibir aviso destacado em linguagem humana informando exatamente qual par de moedas e data está sem cotação (com link rápido para `Moedas e Cotações`) e preservando visível o valor na moeda original separadamente.
     - **(B):** Bloquear integralmente a abertura de todo o relatório/painel exibindo tela de erro até que a cotação faltante seja cadastrada.

5. **PD-05 (TASK-006) — Destino da Visão Consolidada Legada do Marco 1 (`RF-078`):**
   - *Contexto:* Coexistem uma tela/consulta inicial consolidada (que lê conta a conta de forma mais lenta e não contempla cartões de crédito) e o Consolidador Multi-Contexto completo entregue na Etapa 6.
   - *Opções:*
     - **(A — Recomendada):** **Depreciar e unificar na visão oficial da Etapa 6** (redirecionando a navegação da antiga aba/rota consolidada para o Consolidador Multi-Contexto oficial e removendo/depreciando a consulta legada incompleta), garantindo números idênticos, inclusão de cartões, eliminação de transferências e melhor desempenho.
     - **(B):** Manter as duas telas ativas em paralelo reimplementando toda a lógica de cartões e otimização dentro da tela legada também.

6. **PD-06 (TASK-006) — Política de Origens Permitidas (CORS Multi-Origem) em Produção (`RF-082.2`):**
   - *Contexto:* A plataforma será publicada em `.gamass.com.br` (podendo responder por mais de um subdomínio ou endereço web autorizado, como domínio principal e subdomínio `www` ou ambiente de homologação).
   - *Opções:*
     - **(A — Recomendada):** Suportar **lista explícita de múltiplas origens confiáveis separadas por vírgula** (ex.: `https://financeiro.gamass.com.br,https://www.financeiro.gamass.com.br`), recusando qualquer origem não listada e proibindo curinga `*` em produção (mantendo autenticação segura via cookies/sessão).
     - **(B):** Permitir apenas uma única origem exata configurada por ambiente.
