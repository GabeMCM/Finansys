export type HelpSectionId =
  | "entries"
  | "cards"
  | "planning"
  | "reserves"
  | "categories"
  | "governance";

export interface HelpSectionMeta {
  id: HelpSectionId;
  title: string;
  description: string;
}

export const HELP_SECTIONS: readonly HelpSectionMeta[] = [
  {
    id: "entries",
    title: "Lançamentos, Pagamentos & Conferência",
    description:
      "Mês de referência (DRE) vs. movimentação bancária, tipos de previsão, estornos e conferência de saldo.",
  },
  {
    id: "cards",
    title: "Cartões de Crédito, Faturas & Rolagem",
    description:
      "Compras parceladas ou internacionais, vencimento no Resultado (DRE), pagamento parcial e rolagem.",
  },
  {
    id: "planning",
    title: "Recorrências, Financiamentos & Planejamento Anual",
    description:
      "Como estimar no próximo ano, edições em série, financiamentos parcelados e planejamento anual.",
  },
  {
    id: "reserves",
    title: "Reservas Financeiras",
    description:
      "Guardar e retirar metas sem dupla contagem no Resultado (DRE) nem redução duplicada do Saldo Livre.",
  },
  {
    id: "categories",
    title: "Perfis, Categorias & Centros de Custo",
    description:
      "Separação entre perfis, árvore de 2 níveis, mesclagem segura e tetos por área.",
  },
  {
    id: "governance",
    title: "Equipe, Perfil, Segurança & Moedas",
    description:
      "Acesso sem envio de e-mails, códigos pessoais de recuperação, fuso, prazo do Saldo Livre e câmbio.",
  },
] as const;

export interface HelpEntry {
  id: HelpTopicId;
  section: HelpSectionId;
  screen: string;
  title: string;
  whatIs: string;
  impact: string;
}

export type HelpTopicId =
  // A1 - QuickEntryDrawer (20)
  | "entry.kind"
  | "entry.consolidatedTargetContext"
  | "entry.transferTargetContext"
  | "entry.amountMode"
  | "entry.percentageBps"
  | "entry.indexTargetType"
  | "entry.amount"
  | "entry.fxConverter"
  | "entry.settledNow"
  | "entry.initialStatus"
  | "entry.account"
  | "entry.useReserve"
  | "entry.distinctPlannedAmount"
  | "entry.competenceDate"
  | "entry.dueDateOrSettlementDate"
  | "entry.categorySubcategory"
  | "entry.costCenter"
  | "entry.transferCustomRate"
  | "entry.attachment"
  | "entry.closedCycleOverrideReason"
  // A2 - EntryActionModals (5)
  | "entryAction.settlementMode"
  | "entryAction.account"
  | "entryAction.settlementDate"
  | "entryAction.reverseDestination"
  | "entryAction.auditReason"
  // A3 - Contas & Conferência de Saldo (6)
  | "account.type"
  | "account.initialBalanceAndDate"
  | "account.isLiquid"
  | "reconciliation.referenceDate"
  | "reconciliation.impactMode"
  | "reconciliation.justification"
  // A4 - Cartões: Operações (12)
  | "cardPurchase.purchaseDate"
  | "cardPurchase.internationalFx"
  | "cardPurchase.installments"
  | "cardPurchase.targetInvoice"
  | "payInvoice.account"
  | "payInvoice.useReserve"
  | "payInvoice.partialVsRollover"
  | "payInvoice.rolloverCharges"
  | "fxReconcile.finalAmount"
  | "anticipate.targetAndDiscount"
  | "refund.fullVsPartial"
  | "refund.creditCategory"
  // A5 - Planejamento (11)
  | "recurrence.entryKind"
  | "recurrence.accountNature"
  | "recurrence.frequencyBiweekly"
  | "recurrence.expectedAccount"
  | "recurrence.nominalDayShortMonth"
  | "recurrence.weekendPolicy"
  | "recurrence.dateRange"
  | "scopeEdit.scope"
  | "scopeEdit.overwriteOverrides"
  | "commitment.typeAndDirection"
  | "annualCycle.yearAndStatus"
  // A6 - Reservas (6)
  | "reserve.scopeAndAccount"
  | "reserve.goalAndTargetDate"
  | "reserve.monthlySchedule"
  | "reserveContribution.mode"
  | "reserveRedemption.purpose"
  | "reserveRedemption.mixedPayment"
  // B1 - Perfis Financeiros (2)
  | "context.nameAndType"
  | "context.defaultCurrency"
  // B2 - Categorias & Subcategorias (7)
  | "category.parentHierarchy"
  | "category.dreClassification"
  | "category.dreInheritVsOverride"
  | "category.propagateDreToChildren"
  | "category.colorAndSortOrder"
  | "category.reorganize"
  | "category.mergeClosedPolicy"
  | "category.allowMultipleMonthlyEntries"
  // B3 - Centros de Custo (3)
  | "costCenter.code"
  | "costCenter.monthlyBudgetLimit"
  | "costCenter.isActive"
  // B4 - Cadastro de Cartão (6)
  | "card.currency"
  | "card.creditLimit"
  | "card.closingDay"
  | "card.dueDay"
  | "card.defaultPaymentAccount"
  | "card.rolloverRates"
  // B5 - Equipe e Permissões (4)
  | "team.onboardingMode"
  | "team.loginEmail"
  | "team.roleAndContextPermissions"
  | "team.singleUseLink"
  // B6 - Perfil e Segurança (5)
  | "profile.timezone"
  | "profile.committedHorizon"
  | "profile.singleKeyShortcuts"
  | "profile.recoveryCodes"
  | "profile.displayScale"
  // B7 - Moedas e Cotações (2)
  | "currency.pairAndDate"
  | "currency.customRate"
  // B8 - Formas de Pagamento por Conta & Autonomia Segura (TASK-011 - 8)
  | "account.paymentMethods"
  | "entry.paymentMethod"
  | "entry.categoryAsTitle"
  | "transfer.paymentMethods"
  | "governance.safeDeleteVsArchive"
  | "card.editOrDeletePurchase"
  | "planning.editOrDeleteRule"
  | "owner.fullAutonomyScope"
  // B9 - Baixa em Previsão Existente & Lançamento Extra (TASK-012 - 1)
  | "entry.matchPendingOrExtra"
  // B10 - Auto-preenchimento Guiado & Unicidade Mensal por Subcategoria (TASK-014 - 2)
  | "entry.subcategoryMonthlyUniqueness"
  | "entry.autofillAndDateRule"
  // B11 - Ignorar e Restaurar Previsões que Não Ocorreram (TASK-017 - 1)
  | "entry.ignoreForecast";

export const HELP_CATALOG: Record<HelpTopicId, HelpEntry> = {
  // =========================================================================
  // A1. Lançamento Rápido e Edição de Lançamento (QuickEntryDrawer)
  // =========================================================================
  "entry.kind": {
    id: "entry.kind",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Tipo de lançamento",
    whatIs:
      "Define se o registro é um gasto (Despesa), uma entrada de dinheiro (Receita) ou uma troca entre contas suas (Transferência).",
    impact:
      "Receitas e despesas entram no Resultado (DRE); transferências apenas movem dinheiro entre contas e não alteram lucro nem gastos.",
  },
  "entry.consolidatedTargetContext": {
    id: "entry.consolidatedTargetContext",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Perfil financeiro destino",
    whatIs:
      "Quando você inicia uma Receita ou Despesa na Visão Consolidada (ou tem mais de um perfil), escolhe em qual perfil ou empresa o lançamento será registrado.",
    impact:
      "Define quais contas, categorias e orçamento mensal receberão este lançamento e em qual perfil ele aparecerá.",
  },
  "entry.transferTargetContext": {
    id: "entry.transferTargetContext",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Transferência entre Perfis",
    whatIs:
      "Permite enviar dinheiro para uma conta de outro perfil financeiro seu (ex.: da Empresa para o Perfil Pessoal).",
    impact:
      "Exige descrição obrigatória para rastreabilidade e continua neutra na Visão Consolidada (não altera lucro nem gastos).",
  },
  "entry.amountMode": {
    id: "entry.amountMode",
    section: "entries",
    screen: "Lançamento Rápido e Recorrências",
    title: "Modo de cálculo da despesa",
    whatIs:
      "Escolha Valor fixo para contas com valor em reais ou % sobre receita quando a despesa variar conforme um ganho (ex.: pensão alimentícia ou comissão).",
    impact:
      "No modo percentual, o valor da despesa atualiza sozinho se a receita vinculada mudar antes do pagamento.",
  },
  "entry.percentageBps": {
    id: "entry.percentageBps",
    section: "entries",
    screen: "Despesa indexada (%)",
    title: "Percentual (%)",
    whatIs:
      "Informe a porcentagem aplicada sobre a receita escolhida (ex.: 30% ou 12,50%).",
    impact:
      "É usada para calcular automaticamente quanto você deve pagar ou projetar em cada mês.",
  },
  "entry.indexTargetType": {
    id: "entry.indexTargetType",
    section: "entries",
    screen: "Despesa indexada (%)",
    title: "Tipo de vínculo da receita base",
    whatIs:
      "Define de onde vem o valor base: de um único lançamento específico, de uma receita mensal recorrente (ex.: Salário) ou da soma de toda uma categoria de receitas no mês.",
    impact:
      "Se ainda não houver receita recebida/prevista na base escolhida no mês, a despesa fica em R$ 0,00 aguardando receita.",
  },
  "entry.amount": {
    id: "entry.amount",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Valor / Valor pago agora",
    whatIs: "Valor monetário do lançamento na moeda da conta.",
    impact:
      "Se marcado como Sim, já paguei / já recebi, este valor altera imediatamente o saldo real da conta no extrato do banco.",
  },
  "entry.fxConverter": {
    id: "entry.fxConverter",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Conversor interno de moedas",
    whatIs:
      "Abre a calculadora cambial com a cotação oficial do dia para converter valores entre moedas sem precisar sair do lançamento.",
    impact:
      "Ajuda a preencher rapidamente lançamentos em dólar, euro ou outras moedas mantendo a conversão fiel.",
  },
  "entry.settledNow": {
    id: "entry.settledNow",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Já foi pago? / Já recebeu?",
    whatIs:
      "Escolha Sim, já paguei (ou Sim, já recebi) quando o dinheiro já entrou ou saiu da conta; escolha Ainda vou pagar / receber para agendar uma conta futura.",
    impact:
      "Se já foi pago ou recebido, atualiza o saldo bancário na hora; caso contrário, fica apenas como conta em aberto no planejamento.",
  },
  "entry.initialStatus": {
    id: "entry.initialStatus",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Tipo de previsão (Confirmada vs. Futura)",
    whatIs:
      "Conta confirmada é uma obrigação real a pagar ou receber; Apenas previsão futura é uma estimativa opcional no orçamento.",
    impact:
      "Contas confirmadas dentro do seu prazo já descontam do Saldo Livre de hoje; previsões futuras apenas orientam o planejamento.",
  },
  "entry.account": {
    id: "entry.account",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Conta / Banco de saída ou entrada",
    whatIs:
      "Conta bancária, carteira digital ou dinheiro de onde o valor saiu/entrou (ou de onde deverá sair/entrar quando for pago ou recebido).",
    impact:
      "Enquanto estiver marcado como Ainda vou pagar/receber, a conta prevista serve apenas de planejamento e não altera o saldo bancário real.",
  },
  "entry.useReserve": {
    id: "entry.useReserve",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Pagar utilizando uma reserva financeira",
    whatIs:
      "Vincula o pagamento desta despesa ao dinheiro que você já havia separado em uma reserva (ex.: reserva de IPTU ou Viagem).",
    impact:
      "Abate a reserva junto com a conta bancária para que o gasto entre no Resultado (DRE) uma única vez e não reduza seu Saldo Livre em dobro.",
  },
  "entry.distinctPlannedAmount": {
    id: "entry.distinctPlannedAmount",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Valor previsto original",
    whatIs:
      "Mantém registrado o quanto você havia previsto gastar antes do pagamento efetivo (ex.: previu R$ 200 e pagou R$ 240).",
    impact:
      "Preserva o comparativo fiel de Previsto vs. Pago/Recebido sem apagar o orçamento original.",
  },
  "entry.competenceDate": {
    id: "entry.competenceDate",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Mês de referência (Resultado / DRE)",
    whatIs:
      "Mês ou data a que essa receita ou despesa pertence economicamente (ex.: energia consumida em outubro, mesmo paga em novembro).",
    impact:
      "Define em qual mês o valor aparece no Resultado do Período (DRE) e no Planejamento Anual.",
  },
  "entry.dueDateOrSettlementDate": {
    id: "entry.dueDateOrSettlementDate",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Data de vencimento / Data do pagamento ou recebimento",
    whatIs:
      "Quando em aberto, é o dia limite para pagar/receber; quando já pago ou recebido, é o dia exato em que o dinheiro mexeu no banco.",
    impact:
      "Rege as Entradas e Saídas Bancárias e o Saldo Comprometido, além de marcar a conta como Atrasada se passar do vencimento sem pagamento.",
  },
  "entry.categorySubcategory": {
    id: "entry.categorySubcategory",
    section: "entries",
    screen: "Formulários de Lançamento",
    title: "Categoria / Subcategoria",
    whatIs:
      "Agrupamento do gasto ou ganho (ex.: Moradia > Energia Elétrica). Você pode criar uma nova na hora clicando em + Nova.",
    impact:
      "Organiza os gráficos do Painel, o orçamento anual e a posição nas linhas do Resultado (DRE).",
  },
  "entry.costCenter": {
    id: "entry.costCenter",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Centro de custo (opcional)",
    whatIs:
      "Classificação extra para separar projetos, departamentos ou dependentes dentro do mesmo perfil (ex.: Obra Centro, Comercial).",
    impact:
      "Permite filtrar relatórios e acompanhar o consumo frente ao teto mensal configurado por centro de custo.",
  },
  "entry.transferCustomRate": {
    id: "entry.transferCustomRate",
    section: "entries",
    screen: "Lançamento Rápido (Transferência)",
    title: "Informar taxa efetiva negociada",
    whatIs:
      "Marque quando o banco ou corretora aplicou uma taxa diferente da cotação oficial do dia (incluindo spread ou IOF).",
    impact:
      "Garante que os valores debitados na origem e creditados no destino batam exatamente com seus extratos bancários reais.",
  },
  "entry.attachment": {
    id: "entry.attachment",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Comprovante",
    whatIs:
      "Anexo opcional (PDF ou imagem até 10 MB) vinculado ao lançamento.",
    impact:
      "Fica armazenado com segurança para conferência rápida nos detalhes do lançamento e auditoria futura.",
  },
  "entry.closedCycleOverrideReason": {
    id: "entry.closedCycleOverrideReason",
    section: "entries",
    screen: "Lançamentos e Conferência",
    title: "Motivo para alterar um ano já encerrado",
    whatIs:
      "Justificativa obrigatória ao alterar ou lançar movimentação em um mês pertencente a um planejamento anual já encerrado.",
    impact:
      "Preserva a transparência na trilha de auditoria e sinaliza o ajuste posterior sem apagar o retrato original do fechamento.",
  },

  // =========================================================================
  // A2. Pagamento, Estorno e Cancelamento (EntryActionModals)
  // =========================================================================
  "entryAction.settlementMode": {
    id: "entryAction.settlementMode",
    section: "entries",
    screen: "Pagar / Receber",
    title: "Quitação total vs. Pagamento parcial",
    whatIs:
      "Quitar conta totalmente encerra o lançamento com o valor pago/recebido agora (com desconto ou diferença); Pagar só uma parte abate apenas este valor.",
    impact:
      "No pagamento ou recebimento parcial, a diferença restante continua em aberto para você pagar em outra data.",
  },
  "entryAction.account": {
    id: "entryAction.account",
    section: "entries",
    screen: "Pagar / Receber",
    title: "Conta / Banco movimentado",
    whatIs:
      "Conta bancária ou carteira de onde o dinheiro efetivamente saiu ou onde entrou nesta operação.",
    impact:
      "Gera a movimentação real no extrato do banco e atualiza o saldo na data informada.",
  },
  "entryAction.settlementDate": {
    id: "entryAction.settlementDate",
    section: "entries",
    screen: "Pagar / Receber",
    title: "Data do pagamento / recebimento",
    whatIs:
      "Data real em que o pagamento ou recebimento aconteceu no banco.",
    impact:
      "Determina o dia exato no extrato da conta e nas Entradas e Saídas Bancárias.",
  },
  "entryAction.reverseDestination": {
    id: "entryAction.reverseDestination",
    section: "entries",
    screen: "Desfazer pagamento ou recebimento",
    title: "O que fazer com o lançamento ao desfazer",
    whatIs:
      "Escolha entre estornar e cancelar (quando o lançamento foi desfeito em definitivo e não deve continuar no Previsto do mês) ou estornar e manter em aberto (quando você vai pagar ou receber de novo depois, por exemplo na conta certa).",
    impact:
      "Em ambos os casos o dinheiro é devolvido ou retirado da conta bancária mantendo todo o histórico no extrato. Ao cancelar, o lançamento sai do Previsto e das pendências do mês e libera a subcategoria; quando ainda restam outros pagamentos ativos, apenas manter em aberto fica disponível.",
  },
  "entryAction.auditReason": {
    id: "entryAction.auditReason",
    section: "entries",
    screen: "Desfazer pagamento ou recebimento e Cancelamento",
    title: "Motivo para desfazer ou cancelar",
    whatIs:
      "Explicação curta e obrigatória do porquê você está desfazendo o pagamento/recebimento ou cancelando o lançamento.",
    impact:
      "Como registros bancários reais nunca são apagados silenciosamente, o motivo fica salvo junto ao estorno no extrato e no histórico para conferência futura.",
  },

  // =========================================================================
  // A3. Contas & Bancos e Conferência de Saldo
  // =========================================================================
  "account.type": {
    id: "account.type",
    section: "entries",
    screen: "Contas & Bancos",
    title: "Tipo de conta",
    whatIs:
      "Classifica onde o dinheiro está guardado (Conta corrente, Poupança, Carteira digital, Dinheiro físico ou Investimentos).",
    impact:
      "Ajuda a organizar seus saldos por finalidade e sugere se o dinheiro está disponível na hora.",
  },
  "account.initialBalanceAndDate": {
    id: "account.initialBalanceAndDate",
    section: "entries",
    screen: "Contas & Bancos",
    title: "Saldo inicial e Data do saldo inicial",
    whatIs:
      "Quanto existia na conta no dia em que você começou a controlá-la neste sistema.",
    impact:
      "Todo o saldo atual da conta é calculado somando e subtraindo movimentações confirmadas a partir deste marco.",
  },
  "account.isLiquid": {
    id: "account.isLiquid",
    section: "entries",
    screen: "Contas & Bancos",
    title: "Dinheiro disponível para uso imediato",
    whatIs:
      "Indica se o dinheiro dessa conta pode ser usado a qualquer momento (Disponível na hora) ou possui carência/bloqueio (Aplicado / Com carência).",
    impact:
      "Compõe o cálculo do Saldo Livre e a verificação automática de cobertura das suas reservas acumuladas.",
  },
  "reconciliation.referenceDate": {
    id: "reconciliation.referenceDate",
    section: "entries",
    screen: "Conferir Saldo com o Banco",
    title: "Data do extrato bancário",
    whatIs:
      "Dia do extrato bancário real que você está conferindo.",
    impact:
      "O sistema compara o saldo calculado exatamente até essa data com o saldo real informado do banco.",
  },
  "reconciliation.impactMode": {
    id: "reconciliation.impactMode",
    section: "entries",
    screen: "Conferir Saldo com o Banco",
    title: "Como classificar a diferença encontrada",
    whatIs:
      "Define se a diferença encontrada com o banco deve entrar no resultado do mês ou apenas acertar o saldo antigo.",
    impact:
      "Contar como receita ou despesa do mês entra no Resultado (DRE) — ideal para tarifas ou rendimentos esquecidos; Apenas acertar o saldo antigo corrige o banco sem distorcer seus gastos ou ganhos.",
  },
  "reconciliation.justification": {
    id: "reconciliation.justification",
    section: "entries",
    screen: "Conferir Saldo com o Banco",
    title: "Justificativa para auditoria",
    whatIs:
      "Registro obrigatório explicando o motivo da diferença encontrada entre o sistema e o banco (ex.: Tarifa bancária não lançada).",
    impact:
      "Garante histórico transparente de todo acerto de saldo na trilha de auditoria.",
  },

  // =========================================================================
  // A4. Cartões de Crédito: Compra, Fatura, Rolagem, Antecipação e Estorno
  // =========================================================================
  "cardPurchase.purchaseDate": {
    id: "cardPurchase.purchaseDate",
    section: "cards",
    screen: "Compra no Cartão",
    title: "Data da compra",
    whatIs: "Dia em que a compra foi passada no cartão de crédito.",
    impact:
      "O sistema compara com o dia de fechamento do cartão para sugerir automaticamente em qual fatura a compra será cobrada.",
  },
  "cardPurchase.internationalFx": {
    id: "cardPurchase.internationalFx",
    section: "cards",
    screen: "Compra no Cartão",
    title: "Moeda original & Taxa aplicada",
    whatIs:
      "Para compras internacionais, informe o valor na moeda estrangeira (ex.: USD ou EUR).",
    impact:
      "Converte pela cotação oficial do dia como estimativa inicial; depois você pode acertar pelo valor final em reais cobrado na fatura.",
  },
  "cardPurchase.installments": {
    id: "cardPurchase.installments",
    section: "cards",
    screen: "Compra no Cartão",
    title: "Parcelamento (1 a 120x)",
    whatIs: "Quantidade de parcelas da compra.",
    impact:
      "Divide o total sem dízimas (eventual centavo restante vai na 1ª parcela), consome o limite disponível pelo total e projeta parcelas futuras mesmo após viradas de ano.",
  },
  "cardPurchase.targetInvoice": {
    id: "cardPurchase.targetInvoice",
    section: "cards",
    screen: "Compra no Cartão",
    title: "Cobrar em qual fatura?",
    whatIs:
      "Fatura mensal sugerida pelo fechamento do cartão (editável caso o banco tenha lançado no mês anterior ou seguinte).",
    impact:
      "Define o mês de vencimento da fatura — e é exatamente no mês do vencimento que a compra entra no seu Resultado (DRE).",
  },
  "payInvoice.account": {
    id: "payInvoice.account",
    section: "cards",
    screen: "Pagar / Rolar Fatura",
    title: "Conta / Banco de saída",
    whatIs: "Conta bancária de onde sairá o pagamento da fatura.",
    impact:
      "Reduz o saldo bancário da conta e recompõe o limite do cartão, sem lançar uma segunda despesa no Resultado (DRE).",
  },
  "payInvoice.useReserve": {
    id: "payInvoice.useReserve",
    section: "cards",
    screen: "Pagar / Rolar Fatura",
    title: "Quitar utilizando uma Reserva",
    whatIs:
      "Permite usar dinheiro separado em uma reserva para abater ou quitar esta fatura.",
    impact:
      "Abate a reserva e a conta bancária em conjunto sem penalizar duplamente seu Saldo Livre nem duplicar despesa no Resultado (DRE).",
  },
  "payInvoice.partialVsRollover": {
    id: "payInvoice.partialVsRollover",
    section: "cards",
    screen: "Pagar / Rolar Fatura",
    title: "Deixar Parcialmente Paga vs. Jogar saldo para o próximo mês",
    whatIs:
      "Parcialmente Paga mantém o restante em aberto ainda neste mês; Jogar saldo restante para o próximo mês (Rolagem) transfere o valor não pago para a fatura seguinte.",
    impact:
      "A rolagem transfere o saldo sem duplicar as compras originais no Resultado (DRE) e sugere os juros e IOF editáveis na próxima fatura.",
  },
  "payInvoice.rolloverCharges": {
    id: "payInvoice.rolloverCharges",
    section: "cards",
    screen: "Pagar / Rolar Fatura",
    title: "Encargos da rolagem (Juros, Multa, IOF)",
    whatIs:
      "Sugestão calculada com as taxas do cartão sobre o saldo jogado para o próximo mês — você pode editar livremente cada campo para bater com a fatura real.",
    impact:
      "Apenas estes novos encargos entram como despesa financeira no Resultado (DRE) da fatura seguinte.",
  },
  "fxReconcile.finalAmount": {
    id: "fxReconcile.finalAmount",
    section: "cards",
    screen: "Acertar Valor Final em Moeda Estrangeira",
    title: "Valor final cobrado na fatura",
    whatIs:
      "Valor exato em reais (já incluindo dólar do fechamento, spread e IOF) cobrado pelo seu banco nas compras internacionais.",
    impact:
      "Gera um acerto cambial transparente na fatura mantendo preservado o registro original na moeda estrangeira.",
  },
  "anticipate.targetAndDiscount": {
    id: "anticipate.targetAndDiscount",
    section: "cards",
    screen: "Antecipar Parcelas",
    title: "Cobrar em qual fatura & Desconto por antecipação",
    whatIs:
      "Move parcelas futuras selecionadas para uma fatura aberta próxima aplicando eventual desconto negociado com o emissor.",
    impact:
      "Reduz o valor final a pagar, libera imediatamente o valor economizado no limite e ajusta o Resultado (DRE) para o vencimento da fatura escolhida.",
  },
  "refund.fullVsPartial": {
    id: "refund.fullVsPartial",
    section: "cards",
    screen: "Estorno / Reembolso no Cartão",
    title: "Estorno integral vs. parcial",
    whatIs:
      "Cancela totalmente ou reduz o valor de uma compra já lançada no cartão.",
    impact:
      "Remove parcelas futuras ainda abertas ou gera crédito redutor na fatura aberta atual caso a compra já tenha fechado.",
  },
  "refund.creditCategory": {
    id: "refund.creditCategory",
    section: "cards",
    screen: "Crédito / Cashback na Fatura",
    title: "Categoria redutora no Resultado (DRE)",
    whatIs:
      "Categoria de despesa onde esse reembolso, estorno avulso ou cashback será abatido.",
    impact:
      "Reduz o gasto apurado nessa categoria no Resultado (DRE) referente ao mês de vencimento da fatura.",
  },

  // =========================================================================
  // A5. Planejamento: Recorrências, Financiamentos e Planejamento Anual
  // =========================================================================
  "recurrence.entryKind": {
    id: "recurrence.entryKind",
    section: "planning",
    screen: "Regra de Recorrência",
    title: "Tipo da recorrência",
    whatIs:
      "Define se a regra automática gera despesas, receitas ou depósitos programados em reservas.",
    impact:
      "Receitas e despesas alimentam os demonstrativos operacionais; depósitos programados em reservas planejam poupança sem contar como despesa no DRE.",
  },
  "recurrence.accountNature": {
    id: "recurrence.accountNature",
    section: "planning",
    screen: "Regra de Recorrência",
    title: "Como estimar no próximo ano",
    whatIs:
      "Indica como o sistema deve sugerir o orçamento desta conta na virada do ano (Pela média dos gastos, Valor fixo do contrato, Conta anual em mês fixo ou Meses específicos).",
    impact:
      "Garante previsões realistas ao montar o planejamento do próximo ano sem depender de lançamentos manuais um a um.",
  },
  "recurrence.frequencyBiweekly": {
    id: "recurrence.frequencyBiweekly",
    section: "planning",
    screen: "Regra de Recorrência",
    title: "Frequência & Opção Quinzenal",
    whatIs:
      "Define de quanto em quanto tempo a recorrência se repete. Na quinzenal, escolha A cada 14 dias ou 2x por mês em dias fixos.",
    impact:
      "A cada 14 dias gera 26 ocorrências no ano seguindo o calendário; 2x por mês gera sempre 24 ocorrências em dias fixos (ex.: dias 15 e 30).",
  },
  "recurrence.expectedAccount": {
    id: "recurrence.expectedAccount",
    section: "planning",
    screen: "Regra de Recorrência",
    title: "Conta / Banco previsto (opcional)",
    whatIs: "Conta bancária padrão sugerida nas ocorrências geradas.",
    impact:
      "Facilita a organização futura sem debitar o banco antes do pagamento ou recebimento real de cada mês.",
  },
  "recurrence.nominalDayShortMonth": {
    id: "recurrence.nominalDayShortMonth",
    section: "planning",
    screen: "Regra de Recorrência",
    title: "Dia padrão de vencimento & Meses menores (fev/30 dias)",
    whatIs:
      "Dia de referência do vencimento. Para dias 29, 30 ou 31 quando o mês for menor (como fevereiro ou abril), escolha Último dia corrido ou Último dia útil.",
    impact:
      "O ajuste vale só para o mês menor e retorna automaticamente ao dia original (ex.: dia 31) nos meses seguintes.",
  },
  "recurrence.weekendPolicy": {
    id: "recurrence.weekendPolicy",
    section: "planning",
    screen: "Regra de Recorrência",
    title: "Se cair em sábado ou domingo",
    whatIs:
      "Define se vencimentos em fim de semana mantêm o dia original, antecipam para sexta-feira ou postergam para segunda-feira.",
    impact:
      "Alinha as datas projetadas nas Entradas e Saídas Bancárias ao comportamento real do seu banco.",
  },
  "recurrence.dateRange": {
    id: "recurrence.dateRange",
    section: "planning",
    screen: "Regra de Recorrência",
    title: "Data inicial / Data final (opcional)",
    whatIs:
      "Define quando a série começa e, caso tenha prazo conhecido, a última data em que novas ocorrências podem ser geradas.",
    impact:
      "Se deixar a Data final em branco, a regra permanece contínua até ser encerrada manualmente.",
  },
  "scopeEdit.scope": {
    id: "scopeEdit.scope",
    section: "planning",
    screen: "Edição em Série da Recorrência",
    title: "Alcance da alteração",
    whatIs:
      "Escolha entre alterar Apenas esta ocorrência, Esta e as próximas em aberto ou Toda a regra.",
    impact:
      "Lançamentos já pagos ou recebidos nunca são alterados silenciosamente por edições em série.",
  },
  "scopeEdit.overwriteOverrides": {
    id: "scopeEdit.overwriteOverrides",
    section: "planning",
    screen: "Edição em Série da Recorrência",
    title: "Sobrescrever ajustes manuais futuros",
    whatIs:
      "Indica se a alteração em lote deve substituir também meses futuros que você já havia editado pontualmente antes.",
    impact:
      "Fica desmarcado por padrão para proteger suas exceções manuais já planejadas.",
  },
  "commitment.typeAndDirection": {
    id: "commitment.typeAndDirection",
    section: "planning",
    screen: "Financiamentos & Parcelamentos",
    title: "Modalidade & Tipo (A pagar / A receber)",
    whatIs:
      "Classifica parcelamentos fora do cartão (Financiamento, Empréstimo, Consórcio, Contrato ou Seguro) como Tenho a pagar ou Tenho a receber.",
    impact:
      "Financiamentos e parcelamentos atravessam viradas de ano preservando todas as parcelas restantes sem recriação por média.",
  },
  "annualCycle.yearAndStatus": {
    id: "annualCycle.yearAndStatus",
    section: "planning",
    screen: "Planejamento Anual",
    title: "Ano civil & Situação inicial",
    whatIs:
      "Cria o painel orçamentário de janeiro a dezembro para o ano escolhido no fuso da organização (Ano Ativo ou Em Planejamento).",
    impact:
      "Use Ano Ativo para acompanhar o ano em curso e Em Planejamento para montar orçamentos de anos futuros.",
  },

  // =========================================================================
  // A6. Reservas Financeiras (ReserveDrawer, Guardar e Retirar)
  // =========================================================================
  "reserve.scopeAndAccount": {
    id: "reserve.scopeAndAccount",
    section: "reserves",
    screen: "Reservas Financeiras",
    title: "Tipo / Conta bancária vinculada",
    whatIs:
      "Global no perfil usa a liquidez geral das contas disponíveis na hora; Vinculada a uma conta associa a reserva a um banco específico (como Poupança ou CDB) na mesma moeda.",
    impact:
      "Se o saldo da conta vinculada cair abaixo do valor reservado, o sistema exibe alerta preventivo de Reserva Descoberta.",
  },
  "reserve.goalAndTargetDate": {
    id: "reserve.goalAndTargetDate",
    section: "reserves",
    screen: "Reservas Financeiras",
    title: "Meta financeira & Data-alvo (opcionais)",
    whatIs:
      "Quanto você deseja acumular nesta reserva e até qual data prevista.",
    impact:
      "Calcula automaticamente o depósito mensal sugerido até o prazo sem travar seu caixa bancário.",
  },
  "reserve.monthlySchedule": {
    id: "reserve.monthlySchedule",
    section: "reserves",
    screen: "Reservas Financeiras",
    title: "Referência mensal / Cronograma para guardar",
    whatIs:
      "Planejamento periódico de quanto pretende separar por mês para este objetivo.",
    impact:
      "Aparece nas projeções de longo prazo como destinação planejada, mas não conta como despesa no DRE nem soma no Saldo Comprometido.",
  },
  "reserveContribution.mode": {
    id: "reserveContribution.mode",
    section: "reserves",
    screen: "Guardar na Reserva (Aporte)",
    title: "Como guardar na reserva",
    whatIs:
      "Separar do Saldo Livre (mesma conta) apenas reserva um dinheiro que já está no banco; Com transferência move primeiro o valor entre duas contas suas e já guarda na reserva.",
    impact:
      "Ambos diminuem o Saldo Livre e aumentam o Saldo Reservado, e nenhum deles gera despesa no Resultado (DRE).",
  },
  "reserveRedemption.purpose": {
    id: "reserveRedemption.purpose",
    section: "reserves",
    screen: "Retirar / Utilizar Reserva (Resgate)",
    title: "Finalidade da retirada",
    whatIs:
      "Devolver ao Saldo Livre libera o valor reservado de volta para uso livre; Utilizar em despesa paga uma conta real usando a reserva.",
    impact:
      "Devoluções ao Saldo Livre não geram receita no DRE; ao utilizar em despesa, o gasto entra no Resultado (DRE) uma única vez sem reduzir seu Saldo Livre duas vezes.",
  },
  "reserveRedemption.mixedPayment": {
    id: "reserveRedemption.mixedPayment",
    section: "reserves",
    screen: "Retirar / Utilizar Reserva (Resgate)",
    title: "Pagamento misto",
    whatIs:
      "Permite usar todo o saldo disponível na reserva e completar a diferença faltante usando o Saldo Livre bancário em um único pagamento.",
    impact:
      "Zera apenas a parcela coberta pela reserva e abate do Saldo Livre somente a parte complementar.",
  },

  // =========================================================================
  // B1. Perfis Financeiros (ContextsCategoriesPage)
  // =========================================================================
  "context.nameAndType": {
    id: "context.nameAndType",
    section: "categories",
    screen: "Perfis Financeiros",
    title: "Nome e Finalidade do perfil",
    whatIs:
      "Define o nome e o tipo do perfil financeiro (Pessoal, Familiar, Empresarial ou Autônomo).",
    impact:
      "Perfis financeiros separam completamente contas, categorias, cartões e patrimônio dentro da organização para nunca misturar finanças pessoais com empresariais.",
  },
  "context.defaultCurrency": {
    id: "context.defaultCurrency",
    section: "categories",
    screen: "Perfis Financeiros",
    title: "Moeda padrão do perfil",
    whatIs:
      "Moeda principal usada para exibir saldos, metas, orçamentos e relatórios deste perfil.",
    impact:
      "Movimentações ou contas em outras moedas são convertidas para ela usando a cotação oficial registrada.",
  },

  // =========================================================================
  // B2. Categorias & Subcategorias (CategoriesPage e Modais)
  // =========================================================================
  "category.parentHierarchy": {
    id: "category.parentHierarchy",
    section: "categories",
    screen: "Categorias & Subcategorias",
    title: "Categoria principal / Hierarquia de 2 níveis",
    whatIs:
      "Agrupamento superior (Categoria) que pode conter detalhamentos filhos (Subcategorias, ex.: Alimentação > Supermercado).",
    impact:
      "O limite máximo é de 2 níveis para manter o preenchimento diário ágil em todos os formulários.",
  },
  "category.dreClassification": {
    id: "category.dreClassification",
    section: "categories",
    screen: "Categorias & Subcategorias",
    title: "Classificação no Resultado (DRE)",
    whatIs:
      "Define em qual bloco do Demonstrativo de Resultado a categoria entra (Receita Bruta, Deduções, Despesa Fixa, Variável ou Financeira).",
    impact:
      "Já vem sugerida automaticamente; ajuste apenas se desejar separar custos fixos, variáveis ou impostos sobre venda no Resultado (DRE).",
  },
  "category.dreInheritVsOverride": {
    id: "category.dreInheritVsOverride",
    section: "categories",
    screen: "Categorias & Subcategorias",
    title: "Herdar da categoria principal vs. Ajuste individual",
    whatIs:
      "Define se a subcategoria segue a mesma linha de DRE da categoria pai ou possui classificação própria.",
    impact:
      "Escolha Ajuste individual se quiser destacar uma subcategoria em outra linha do DRE (ex.: despesa fixa dentro de categoria variável).",
  },
  "category.propagateDreToChildren": {
    id: "category.propagateDreToChildren",
    section: "categories",
    screen: "Categorias & Subcategorias",
    title: "Atualizar subcategorias filhas",
    whatIs:
      "Ao alterar a classificação no DRE da categoria pai, propaga a mudança às subcategorias filhas.",
    impact:
      "Atualiza automaticamente as que seguiam o padrão anterior, preservando as que possuírem ajuste individual customizado.",
  },
  "category.colorAndSortOrder": {
    id: "category.colorAndSortOrder",
    section: "categories",
    screen: "Categorias & Subcategorias",
    title: "Cor identificadora e Ordem de exibição",
    whatIs:
      "Cor discreta da paleta editorial e número opcional de ordenação para listas e árvore.",
    impact:
      "Facilita leitura visual rápida nos seletores e relatórios; números menores aparecem antes e itens sem ordem seguem ordem alfabética.",
  },
  "category.reorganize": {
    id: "category.reorganize",
    section: "categories",
    screen: "Reorganizar Categoria",
    title: "Reorganização hierárquica (Mover / Promover / Rebaixar)",
    whatIs:
      "Move uma subcategoria para outro pai, promove subcategoria a raiz ou rebaixa categoria raiz sem filhas mantendo 2 níveis e mesma natureza.",
    impact:
      "Atualiza atomicamente todos os lançamentos, cartões, recorrências e orçamentos vinculados sem perder histórico.",
  },
  "category.mergeClosedPolicy": {
    id: "category.mergeClosedPolicy",
    section: "categories",
    screen: "Mesclar / Substituir Categoria",
    title: "Política de anos encerrados e Ação após migrar",
    whatIs:
      "Define como tratar vínculos antigos em anos já encerrados e o que fazer com a categoria de origem após transferir tudo para o destino.",
    impact:
      "Preservar anos encerrados mantém demonstrativos fechados intactos e arquiva a origem; Migrar histórico integral exige permissão e justificativa para liberar exclusão definitiva.",
  },
  "category.allowMultipleMonthlyEntries": {
    id: "category.allowMultipleMonthlyEntries",
    section: "categories",
    screen: "Categorias & Subcategorias",
    title: "Permitir vários lançamentos no mesmo mês",
    whatIs:
      "Por padrão, cada subcategoria aceita apenas 1 lançamento por mês para proteger contas fixas (como Aluguel, Internet ou Salário). Ao marcar esta opção, a subcategoria passa a aceitar vários lançamentos no mesmo mês e recorrências diárias, semanais ou quinzenais (ideal para Farmácias, Postos ou Supermercados).",
    impact:
      "Você pode ativar ou desativar esta opção a qualquer momento sem perder lançamentos passados. Ao lançar novamente nessa subcategoria dentro do mesmo mês, o sistema deixa o campo Valor limpo para você digitar o novo valor e sugere apenas o banco e a forma de pagamento usuais.",
  },

  // =========================================================================
  // B3. Centros de Custo (CostCentersPage & CostCenterDrawer)
  // =========================================================================
  "costCenter.code": {
    id: "costCenter.code",
    section: "categories",
    screen: "Centros de Custo",
    title: "Código curto (opcional)",
    whatIs:
      "Sigla prática de até 40 caracteres (ex.: ADM, COM, OBRA-01) para identificação rápida.",
    impact:
      "É exibida ao lado do nome nos filtros, listagens e relatórios gerenciais.",
  },
  "costCenter.monthlyBudgetLimit": {
    id: "costCenter.monthlyBudgetLimit",
    section: "categories",
    screen: "Centros de Custo",
    title: "Teto orçamentário mensal (opcional)",
    whatIs:
      "Limite de referência mensal configurado para despesas associadas a este centro de custo.",
    impact:
      "Os relatórios emitem alerta preventivo âmbar em 85% do teto e alerta crítico vermelho ao ultrapassar 100%, sem nunca bloquear lançamentos.",
  },
  "costCenter.isActive": {
    id: "costCenter.isActive",
    section: "categories",
    screen: "Centros de Custo",
    title: "Centro de custo ativo para novos lançamentos",
    whatIs:
      "Controla se o projeto ou departamento continua disponível para seleção em novas contas.",
    impact:
      "Ao desmarcar, deixa de aparecer nos formulários novos, preservando 100% dos relatórios e extratos passados.",
  },

  // =========================================================================
  // B4. Cadastro e Taxas de Cartão de Crédito (CardDrawer)
  // =========================================================================
  "card.currency": {
    id: "card.currency",
    section: "cards",
    screen: "Cadastro de Cartão",
    title: "Moeda principal do cartão",
    whatIs: "Moeda na qual a fatura do cartão é fechada e paga (ex.: BRL).",
    impact:
      "Compras internacionais em outras moedas são convertidas inicialmente para esta moeda e acertadas no fechamento.",
  },
  "card.creditLimit": {
    id: "card.creditLimit",
    section: "cards",
    screen: "Cadastro de Cartão",
    title: "Limite total de crédito",
    whatIs: "Limite total concedido pelo banco ou emissor do cartão.",
    impact:
      "O sistema desconta faturas abertas e parcelas futuras para exibir o limite disponível em tempo real (alerta se ultrapassar, sem bloquear registros).",
  },
  "card.closingDay": {
    id: "card.closingDay",
    section: "cards",
    screen: "Cadastro de Cartão",
    title: "Dia de fechamento (1–31)",
    whatIs: "Dia do mês em que a fatura fecha para novas compras.",
    impact:
      "Compras registradas a partir deste dia entram automaticamente na fatura do mês seguinte (ajustável na tela da compra).",
  },
  "card.dueDay": {
    id: "card.dueDay",
    section: "cards",
    screen: "Cadastro de Cartão",
    title: "Dia de vencimento (1–31)",
    whatIs: "Dia do pagamento do boleto da fatura.",
    impact:
      "Define tanto o dia da saída prevista nas Entradas e Saídas Bancárias quanto o mês exato em que as compras compõem o Resultado (DRE).",
  },
  "card.defaultPaymentAccount": {
    id: "card.defaultPaymentAccount",
    section: "cards",
    screen: "Cadastro de Cartão",
    title: "Conta / Banco padrão para pagamento",
    whatIs:
      "Conta bancária pré-selecionada como sugestão rápida ao pagar uma fatura deste cartão.",
    impact:
      "Agiliza pagamentos recorrentes permitindo ainda trocar de conta na hora de pagar.",
  },
  "card.rolloverRates": {
    id: "card.rolloverRates",
    section: "cards",
    screen: "Cadastro de Cartão",
    title: "Juros rotativo mensal, Multa e IOF (%)",
    whatIs:
      "Taxas contratuais opcionais configuradas no cartão para financiamento ou atraso de fatura.",
    impact:
      "Ao jogar um saldo parcial para a próxima fatura, o sistema usa estas taxas apenas como sugestão pré-calculada — você sempre pode editar o valor final na hora.",
  },

  // =========================================================================
  // B5. Equipe e Permissões (TeamPermissionsPage)
  // =========================================================================
  "team.onboardingMode": {
    id: "team.onboardingMode",
    section: "governance",
    screen: "Equipe e Permissões",
    title: "Modalidade de integração de membro",
    whatIs:
      "Escolha entre gerar Link de convite (válido por 72h, pessoa define a senha) ou criar Acesso direto com senha temporária (24h, troca obrigatória no 1º acesso).",
    impact:
      "A plataforma funciona 100% sem envio de e-mails: você copia os dados em 1 clique e entrega diretamente ao colaborador.",
  },
  "team.loginEmail": {
    id: "team.loginEmail",
    section: "governance",
    screen: "Equipe e Permissões",
    title: "Identificador de login (e-mail)",
    whatIs:
      "Identificador único usado pelo membro para entrar na conta na tela de login.",
    impact:
      "Serve exclusivamente para autenticação — o sistema nunca envia mensagens automáticas para este endereço.",
  },
  "team.roleAndContextPermissions": {
    id: "team.roleAndContextPermissions",
    section: "governance",
    screen: "Equipe e Permissões",
    title: "Papel / Acesso e Permissões por perfil financeiro",
    whatIs:
      "Define quais perfis financeiros (Empresa, Família, Pessoal) o usuário acessa e quais operações pode realizar em cada um.",
    impact:
      "Por exemplo, um Operador pode registrar contas do dia a dia sem poder excluir categorias, encerrar planejamento anual ou visualizar outros perfis não autorizados.",
  },
  "team.singleUseLink": {
    id: "team.singleUseLink",
    section: "governance",
    screen: "Equipe e Permissões",
    title: "Link único de convite / Redefinição assistida",
    whatIs:
      "Link temporário de uso único (72h para convite ou 1h para redefinição de senha) exibido somente no momento da emissão.",
    impact:
      "Por segurança, nunca fica salvo em texto aberto após fechar a janela — copie e envie por canal seguro (WhatsApp ou pessoalmente).",
  },

  // =========================================================================
  // B6. Perfil, Organização e Segurança (ProfileSettingsPage & RecoveryCodesCard)
  // =========================================================================
  "profile.timezone": {
    id: "profile.timezone",
    section: "governance",
    screen: "Perfil e Organização",
    title: "Fuso horário padrão da organização",
    whatIs:
      "Fuso oficial adotado pela organização para calendário financeiro.",
    impact:
      "Controla viradas de dia, cálculo de atrasos, fechamento anual e sincronização de cotações cambiais sem deslocamento por horário UTC.",
  },
  "profile.committedHorizon": {
    id: "profile.committedHorizon",
    section: "governance",
    screen: "Perfil e Organização",
    title: "Prazo das contas a descontar do Saldo Livre",
    whatIs:
      "Define o alcance de curto prazo (Fim do mês corrente ou Próximos 30 dias) considerado no Saldo Comprometido.",
    impact:
      "Determina quais contas confirmadas já abatem seu Saldo Livre de hoje e quando previsões de recorrências passam a contar como confirmadas.",
  },
  "profile.singleKeyShortcuts": {
    id: "profile.singleKeyShortcuts",
    section: "governance",
    screen: "Perfil e Segurança",
    title: "Habilitar atalho rápido de tecla única (N)",
    whatIs:
      "Permite abrir o painel de Novo Lançamento apertando apenas a tecla N fora de campos de digitação.",
    impact:
      "Desative se utilizar leitor de tela ou preferir evitar acionamentos acidentais por tecla única.",
  },
  "profile.recoveryCodes": {
    id: "profile.recoveryCodes",
    section: "governance",
    screen: "Perfil e Segurança",
    title: "Códigos pessoais de recuperação",
    whatIs:
      "Lote de 6 códigos de uso único para recuperar sua senha diretamente na tela de entrada sem depender de e-mail nem de administrador.",
    impact:
      "Cada código só pode ser usado uma vez; ao gerar um novo lote, códigos antigos não utilizados são invalidados imediatamente.",
  },
  "profile.displayScale": {
    id: "profile.displayScale",
    section: "governance",
    screen: "Menu do usuário / Preferências",
    title: "Tamanho da tela",
    whatIs:
      "Ajusta a proporção geral dos textos, campos e tabelas no computador para mostrar mais informações de uma vez ou priorizar letras maiores.",
    impact:
      "Vale apenas neste navegador e somente em telas de computador. Em celulares e tablets, a tela permanece no tamanho padrão para facilitar a leitura e o toque. Relatórios impressos ou em PDF sempre saem em tamanho real.",
  },

  // =========================================================================
  // B7. Moedas e Cotações (CurrenciesPage)
  // =========================================================================
  "currency.pairAndDate": {
    id: "currency.pairAndDate",
    section: "governance",
    screen: "Moedas e Cotações",
    title: "Moeda base, Moeda destino e Data civil",
    whatIs:
      "Define o par de moedas e o dia exato de validade da cotação (1 Moeda Base = X Moeda Destino).",
    impact:
      "Usado em conversões de transferências, contas multimoeda, consolidação e relatórios na data correspondente.",
  },
  "currency.customRate": {
    id: "currency.customRate",
    section: "governance",
    screen: "Moedas e Cotações",
    title: "Taxa personalizada da organização",
    whatIs:
      "Cotação manual cadastrada para a sua organização em determinada data e par de moedas.",
    impact:
      "Quando cadastrada, tem prioridade sobre a cotação oficial automática (PTAX/BCB e Frankfurter) garantindo exatidão com taxas negociadas; nunca aplicamos conversão 1:1 falsa.",
  },

  // =========================================================================
  // B8. Formas de Pagamento por Conta, Simplificação & Autonomia Segura (TASK-011)
  // =========================================================================
  "account.paymentMethods": {
    id: "account.paymentMethods",
    section: "governance",
    screen: "Contas & Bancos",
    title: "Formas de pagamento aceitas nesta conta",
    whatIs:
      "Define quais meios de pagamento ou recebimento estão habilitados especificamente para esta conta bancária (ex.: PIX, Cartão de Débito, Boleto, TED/DOC ou Dinheiro).",
    impact:
      "Somente formas cadastradas e ativas nessa conta ficam disponíveis ao lançar ou quitar pagamentos; formas já usadas em lançamentos podem ser inativadas sem afetar o histórico.",
  },
  "entry.paymentMethod": {
    id: "entry.paymentMethod",
    section: "entries",
    screen: "Lançamento Rápido & Quitações",
    title: "Forma de pagamento ou recebimento",
    whatIs:
      "Informa o canal exato utilizado na conta bancária escolhida para pagar ou receber o valor (ex.: PIX, Cartão de Débito, Boleto).",
    impact:
      "Atualiza automaticamente ao trocar de conta, facilita filtros no extrato detalhado e registra o histórico completo no relatório exportado.",
  },
  "entry.categoryAsTitle": {
    id: "entry.categoryAsTitle",
    section: "entries",
    screen: "Lançamento Rápido & Extrato",
    title: "Identificação automática pela Categoria e Subcategoria",
    whatIs:
      "Nos lançamentos de Receita e Despesa, você escolhe primeiro a Categoria e a Subcategoria no topo. O sistema identifica o lançamento automaticamente (sem pedir título separado) e já puxa previsões em aberto ou sugestões do seu histórico.",
    impact:
      "Acelera o registro diário, mantém o extrato limpo e evita duplicar contas previstas na mesma subcategoria dentro do mês.",
  },
  "transfer.paymentMethods": {
    id: "transfer.paymentMethods",
    section: "entries",
    screen: "Transferências & Reservas",
    title: "Forma de saída e entrada na transferência",
    whatIs:
      "Permite registrar opcionalmente qual canal foi usado para tirar o dinheiro da conta de origem e como ele entrou na conta de destino (ex.: PIX ou TED).",
    impact:
      "Mantém a rastreabilidade do meio usado no extrato bancário sem alterar a neutralidade contábil da transferência no Resultado (DRE).",
  },
  "governance.safeDeleteVsArchive": {
    id: "governance.safeDeleteVsArchive",
    section: "governance",
    screen: "Cadastros & Governança",
    title: "Excluir definitivamente vs. Inativar / Arquivar",
    whatIs:
      "Excluir apaga o cadastro de forma permanente quando não existem vínculos; Inativar ou Arquivar apenas oculta dos novos formulários preservando saldos e relatórios passados.",
    impact:
      "Cadastros que já possuem lançamentos, faturas ou movimentações reais não podem ser apagados sem desfazer os vínculos antes, mas podem ser editados ou inativados com segurança.",
  },
  "card.editOrDeletePurchase": {
    id: "card.editOrDeletePurchase",
    section: "cards",
    screen: "Detalhe da Fatura do Cartão",
    title: "Editar, cancelar ou excluir compra no cartão",
    whatIs:
      "Compras lançadas em uma fatura ainda Aberta e sem pagamentos podem ser editadas ou excluídas definitivamente, recompondo o limite na hora.",
    impact:
      "Quando a fatura já foi fechada, paga ou rolada, as parcelas anteriores permanecem protegidas e a correção deve ser feita por estorno na fatura.",
  },
  "planning.editOrDeleteRule": {
    id: "planning.editOrDeleteRule",
    section: "planning",
    screen: "Recorrências & Financiamentos",
    title: "Editar ou excluir recorrências e financiamentos",
    whatIs:
      "Enquanto não houver ocorrências ou parcelas já pagas/recebidas, você pode ajustar livremente valor, moeda, periodicidade e data inicial — ou excluir a série inteira.",
    impact:
      "Se já existir histórico liquidado, valores passados ficam protegidos e você pode alterar parcelas futuras, pausar, renegociar ou encerrar a vigência.",
  },
  "owner.fullAutonomyScope": {
    id: "owner.fullAutonomyScope",
    section: "governance",
    screen: "Cadastros & Segurança",
    title: "Autonomia de correção para Usuário Principal (Proprietário)",
    whatIs:
      "Concede ao responsável principal liberdade para editar parâmetros iniciais (como moeda ou saldo inicial) e excluir cadastros sem movimentações vinculadas.",
    impact:
      "Elimina travas artificiais em cadastros novos ou errados sem comprometer a integridade contábil quando já houver histórico real registrado.",
  },
  "entry.matchPendingOrExtra": {
    id: "entry.matchPendingOrExtra",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Dar baixa em previsão vs. Lançamento extra não previsto",
    whatIs:
      "Disponível diretamente em Sim, já paguei / Sim, já recebi (sem precisar abrir Mais opções). Quando já existe uma previsão em aberto no mês, você pode dar baixa nela ou registrar um lançamento à parte. Em subcategorias que aceitam apenas 1 lançamento por mês, a opção extra fica desabilitada para evitar duplicidade.",
    impact:
      "Dar baixa mantém o Previsto original intacto. Um lançamento complementar comum soma tanto em Previsto quanto em Realizado; já ao marcar Lançamento extra não previsto (ex.: lanche fora do orçamento ou reembolso inesperado), o Previsto fica R$ 0,00 e o valor soma apenas no Realizado e no saldo da conta.",
  },
  "entry.subcategoryMonthlyUniqueness": {
    id: "entry.subcategoryMonthlyUniqueness",
    section: "entries",
    screen: "Lançamento Rápido & Recorrências",
    title: "Subcategoria única vs. Vários lançamentos no mês",
    whatIs:
      "Por padrão, cada subcategoria aceita apenas 1 lançamento ativo por mês no mesmo perfil financeiro (protegendo contas como Aluguel, Internet ou Mesada). Subcategorias marcadas com 'Permitir vários lançamentos no mesmo mês' (como Farmácias, Postos e Supermercados) liberam múltiplos lançamentos no mês e recorrências diárias, semanais ou quinzenais.",
    impact:
      "Em subcategorias únicas, eventuais pagamentos parciais entram sobre o mesmo lançamento para evitar duplicidade. Para registrar vários gastos no mês na mesma rubrica, ative 'Permitir vários lançamentos no mesmo mês' na subcategoria ou lance na categoria principal (Geral).",
  },
  "entry.autofillAndDateRule": {
    id: "entry.autofillAndDateRule",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Auto-preenchimento e data ao dar baixa",
    whatIs:
      "Ao escolher uma categoria ou subcategoria com previsão aberta, recorrência ativa ou histórico anterior, conta bancária, forma de pagamento e centro de custo são sugeridos na hora (e também o valor em contas únicas ou baixas). Em 'Sim, já paguei', a data fica em Hoje com botão rápido para usar o vencimento.",
    impact:
      "Em subcategorias com vários lançamentos no mês, quando você cria um novo lançamento complementar sem dar baixa em uma previsão, o campo Valor fica limpo para evitar repetir o valor da compra anterior. Qualquer ajuste manual feito no valor é preservado.",
  },
  "entry.ignoreForecast": {
    id: "entry.ignoreForecast",
    section: "entries",
    screen: "Painel do Perfil, Lançamentos & Recorrências",
    title: "Ignorar previsão que não ocorreu",
    whatIs:
      "Marca uma previsão de despesa ou receita sem pagamento/recebimento como não ocorrida neste mês, sem apagá-la do histórico e sem exigir justificativa obrigatória.",
    impact:
      "A previsão sai das pendências, do Saldo Comprometido, dos alertas e do Previsto do mês (liberando também a subcategoria no mês). Em recorrências, ignora apenas aquele mês sem cancelar os próximos. Você pode restaurar quando quiser.",
  },
};

export const HELP_ENTRIES_LIST: readonly HelpEntry[] = Object.values(HELP_CATALOG);

export function getHelpEntry(topicId: HelpTopicId): HelpEntry {
  return HELP_CATALOG[topicId];
}
