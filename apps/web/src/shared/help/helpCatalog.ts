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
    title: "Lançamentos, Liquidação & Conciliação",
    description:
      "Competência vs. caixa, estágios Previsto e Pendente, estornos e conferência bancária.",
  },
  {
    id: "cards",
    title: "Cartões de Crédito, Faturas & Rolagem",
    description:
      "Compras parceladas ou internacionais, vencimento no DRE, pagamento parcial, rolagem e antecipação.",
  },
  {
    id: "planning",
    title: "Recorrências, Compromissos & Ciclos Anuais",
    description:
      "Natureza orçamentária, edições em série, parcelamentos longos e planejamento anual.",
  },
  {
    id: "reserves",
    title: "Reservas Financeiras",
    description:
      "Separação de metas sem dupla contagem no DRE nem redução duplicada do Saldo Livre.",
  },
  {
    id: "categories",
    title: "Contextos, Categorias & Centros de Custo",
    description:
      "Isolamento patrimonial, árvore de 2 níveis no DRE, mesclagem segura e tetos por área.",
  },
  {
    id: "governance",
    title: "Equipe, Perfil, Segurança & Moedas",
    description:
      "Acesso sem envio de e-mails, códigos pessoais de recuperação, fuso, horizonte e câmbio.",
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
  // A2 - EntryActionModals (4)
  | "entryAction.settlementMode"
  | "entryAction.account"
  | "entryAction.settlementDate"
  | "entryAction.auditReason"
  // A3 - Contas & Conciliação (6)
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
  // B1 - Contextos Financeiros (2)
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
  // B6 - Perfil e Segurança (4)
  | "profile.timezone"
  | "profile.committedHorizon"
  | "profile.singleKeyShortcuts"
  | "profile.recoveryCodes"
  // B7 - Moedas e Cotações (2)
  | "currency.pairAndDate"
  | "currency.customRate";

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
      "Define se o registro é um gasto (Despesa), uma entrada de dinheiro (Receita) ou uma movimentação entre contas suas (Transferência).",
    impact:
      "Receitas e despesas entram no resultado do DRE; transferências são sempre neutras e não contam como gasto nem ganho.",
  },
  "entry.consolidatedTargetContext": {
    id: "entry.consolidatedTargetContext",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Contexto financeiro destino",
    whatIs:
      "Quando você inicia uma Receita ou Despesa na Visão Consolidada (ou tem mais de um contexto), escolhe em qual contexto/empresa o lançamento será registrado.",
    impact:
      "Define quais contas, categorias e orçamento mensal receberão este lançamento e em qual DRE contextual ele aparecerá.",
  },
  "entry.transferTargetContext": {
    id: "entry.transferTargetContext",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Contexto financeiro destino (Transferência)",
    whatIs:
      "Permite enviar dinheiro para uma conta de outro contexto seu (ex.: da Empresa para Pessoal).",
    impact:
      "Exige descrição obrigatória para rastreabilidade e continua neutro na Visão Consolidada da organização.",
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
      "Se já estiver marcado como liquidado, este valor altera imediatamente o saldo real da conta no extrato bancário.",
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
    title: "Já liquidado agora?",
    whatIs:
      "Marque quando o dinheiro já entrou ou saiu efetivamente da sua conta hoje ou em data passada.",
    impact:
      "Se marcado, movimenta o saldo bancário real na hora; se desmarcado, fica apenas como conta a pagar ou receber em aberto.",
  },
  "entry.initialStatus": {
    id: "entry.initialStatus",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Estágio (Pendente ou Previsto)",
    whatIs:
      "Pendente é uma conta confirmada; Previsto é apenas uma estimativa futura no planejamento.",
    impact:
      "Contas Pendentes dentro do seu horizonte já comprometem seu Saldo Livre de curto prazo; Previstas ainda não travam o Saldo Livre de hoje.",
  },
  "entry.account": {
    id: "entry.account",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Conta prevista / Conta movimentada",
    whatIs:
      "Conta financeira onde a entrada ou saída ocorreu (ou deverá ocorrer no futuro).",
    impact:
      "Enquanto o lançamento não for liquidado, a Conta prevista serve apenas de planejamento e não altera o saldo bancário real.",
  },
  "entry.useReserve": {
    id: "entry.useReserve",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Pagar utilizando uma reserva financeira",
    whatIs:
      "Vincula o pagamento desta despesa ao dinheiro que você já havia separado em uma reserva (ex.: reserva de IPTU ou Viagem).",
    impact:
      "Baixa a reserva junto com a conta bancária para que o gasto entre no DRE uma única vez e não reduza seu Saldo Livre em dobro.",
  },
  "entry.distinctPlannedAmount": {
    id: "entry.distinctPlannedAmount",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Valor planejado original",
    whatIs:
      "Mantém registrado o quanto você havia previsto gastar antes do pagamento efetivo (ex.: previu R$ 200 e pagou R$ 240).",
    impact:
      "Preserva o comparativo fiel de Planejado vs. Realizado sem apagar o orçamento original.",
  },
  "entry.competenceDate": {
    id: "entry.competenceDate",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Data de competência",
    whatIs:
      "Mês ou data a que essa receita ou despesa pertence economicamente (ex.: energia consumida em outubro, mesmo paga em novembro).",
    impact:
      "Define em qual mês o valor aparece no DRE Gerencial e nos Ciclos Anuais.",
  },
  "entry.dueDateOrSettlementDate": {
    id: "entry.dueDateOrSettlementDate",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Data de vencimento / Data da liquidação",
    whatIs:
      "Quando em aberto, é o dia limite para pagar/receber; quando já pago, é o dia exato em que o dinheiro mexeu no banco.",
    impact:
      "Rege o Fluxo de Caixa e o Saldo Comprometido, além de marcar a conta como Atrasada se passar do vencimento sem quitação.",
  },
  "entry.categorySubcategory": {
    id: "entry.categorySubcategory",
    section: "entries",
    screen: "Formulários de Lançamento",
    title: "Categoria / Subcategoria",
    whatIs:
      "Agrupamento do gasto ou ganho (ex.: Moradia > Energia Elétrica). Você pode criar uma nova na hora clicando em + Nova.",
    impact:
      "Organiza os gráficos do Dashboard, o orçamento anual e a posição nas linhas do DRE Gerencial.",
  },
  "entry.costCenter": {
    id: "entry.costCenter",
    section: "entries",
    screen: "Lançamento Rápido",
    title: "Centro de custo (opcional)",
    whatIs:
      "Classificação extra para separar projetos, departamentos ou dependentes dentro do mesmo contexto (ex.: Obra Centro, Comercial).",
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
      "Fica armazenado com segurança para conferência rápida no detalhe do lançamento e auditoria futura.",
  },
  "entry.closedCycleOverrideReason": {
    id: "entry.closedCycleOverrideReason",
    section: "entries",
    screen: "Lançamentos e Conciliação",
    title: "Justificativa da intervenção em ciclo fechado",
    whatIs:
      "Motivo obrigatório ao alterar ou lançar movimentação pertencente a um ano cujo Ciclo Anual já foi encerrado.",
    impact:
      "Preserva a transparência na trilha de auditoria e sinaliza o ajuste posterior sem apagar o retrato original de fechamento.",
  },

  // =========================================================================
  // A2. Liquidação, Estorno e Cancelamento (EntryActionModals)
  // =========================================================================
  "entryAction.settlementMode": {
    id: "entryAction.settlementMode",
    section: "entries",
    screen: "Quitar / Liquidar",
    title: "Modo de liquidação",
    whatIs:
      "Quitação final encerra toda a obrigação mesmo que tenha pago com desconto ou acréscimo; Liquidação parcial abate apenas o valor pago agora.",
    impact:
      "Na quitação parcial, a diferença restante continua em aberto para você quitar em outra data.",
  },
  "entryAction.account": {
    id: "entryAction.account",
    section: "entries",
    screen: "Quitar / Liquidar",
    title: "Conta financeira",
    whatIs:
      "Conta bancária ou carteira de onde o dinheiro efetivamente saiu ou onde entrou nesta operação.",
    impact:
      "Gera o lançamento real no extrato bancário e atualiza o saldo derivado na data informada.",
  },
  "entryAction.settlementDate": {
    id: "entryAction.settlementDate",
    section: "entries",
    screen: "Quitar / Liquidar",
    title: "Data da liquidação",
    whatIs:
      "Data real em que o pagamento ou recebimento aconteceu no banco.",
    impact:
      "Determina o dia exato no extrato da conta e no Fluxo de Caixa Realizado.",
  },
  "entryAction.auditReason": {
    id: "entryAction.auditReason",
    section: "entries",
    screen: "Estorno e Cancelamento",
    title: "Justificativa auditável",
    whatIs:
      "Explicação obrigatória do motivo do estorno ou cancelamento da movimentação.",
    impact:
      "Como registros financeiros reais nunca são apagados silenciosamente, cria um estorno inverso rastreável no extrato e na auditoria.",
  },

  // =========================================================================
  // A3. Contas Bancárias e Conciliação (AccountsPage & ReconciliationPage)
  // =========================================================================
  "account.type": {
    id: "account.type",
    section: "entries",
    screen: "Contas Bancárias",
    title: "Tipo de conta",
    whatIs:
      "Classifica onde o dinheiro está guardado (Conta corrente, Poupança, Carteira digital, Dinheiro físico ou Investimentos).",
    impact:
      "Ajuda a organizar seus saldos por finalidade e sugere o comportamento padrão de liquidez.",
  },
  "account.initialBalanceAndDate": {
    id: "account.initialBalanceAndDate",
    section: "entries",
    screen: "Contas Bancárias",
    title: "Saldo inicial e Data do saldo inicial",
    whatIs:
      "Quanto existia na conta no dia em que você começou a controlá-la neste sistema.",
    impact:
      "Todo o saldo atual derivado da conta é calculado somando e subtraindo movimentações confirmadas a partir deste marco.",
  },
  "account.isLiquid": {
    id: "account.isLiquid",
    section: "entries",
    screen: "Contas Bancárias",
    title: "Conta de liquidez imediata",
    whatIs:
      "Indica se o dinheiro dessa conta pode ser resgatado e usado a qualquer momento (como conta corrente/poupança) ou possui carência/bloqueio.",
    impact:
      "Compõe o cálculo do Saldo Livre e a verificação automática de cobertura das reservas (alerta de Reserva Descoberta).",
  },
  "reconciliation.referenceDate": {
    id: "reconciliation.referenceDate",
    section: "entries",
    screen: "Conciliação Bancária",
    title: "Data de referência da conferência",
    whatIs:
      "Dia do extrato bancário real que você está conferindo.",
    impact:
      "O sistema compara o saldo calculado exatamente até essa data com o saldo real informado do banco.",
  },
  "reconciliation.impactMode": {
    id: "reconciliation.impactMode",
    section: "entries",
    screen: "Conciliação Bancária",
    title: "Modo de impacto do ajuste",
    whatIs:
      "Define como eventual diferença entre o banco e o sistema será classificada contabilmente.",
    impact:
      "Movimentação Operacional lança a diferença no DRE do mês (ideal para tarifas, IOF ou rendimentos esquecidos); Ajuste Patrimonial Neutro acerta apenas o saldo bancário sem distorcer receitas ou despesas.",
  },
  "reconciliation.justification": {
    id: "reconciliation.justification",
    section: "entries",
    screen: "Conciliação Bancária",
    title: "Justificativa para auditoria",
    whatIs:
      "Registro obrigatório explicando o motivo da diferença encontrada entre o sistema e o banco (ex.: Tarifa bancária não lançada).",
    impact:
      "Garante histórico transparente de todo acerto de saldo na trilha imutável de auditoria.",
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
      "O sistema compara com o dia de fechamento do cartão para sugerir automaticamente em qual fatura a compra entra.",
  },
  "cardPurchase.internationalFx": {
    id: "cardPurchase.internationalFx",
    section: "cards",
    screen: "Compra no Cartão",
    title: "Moeda original & Taxa aplicada",
    whatIs:
      "Para compras internacionais, informe o valor na moeda estrangeira (ex.: USD ou EUR).",
    impact:
      "Converte pela cotação oficial do dia como estimativa inicial; depois você pode conciliar pelo valor exato em reais cobrado na fatura.",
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
    title: "Fatura alvo",
    whatIs:
      "Fatura mensal sugerida pelo fechamento do cartão (editável caso o banco tenha lançado no mês anterior ou seguinte).",
    impact:
      "Define o mês de vencimento da fatura — e é exatamente no mês do vencimento que a compra entra no seu DRE Gerencial.",
  },
  "payInvoice.account": {
    id: "payInvoice.account",
    section: "cards",
    screen: "Pagar / Rolar Fatura",
    title: "Conta bancária debitada",
    whatIs: "Conta financeira de onde sairá o pagamento da fatura.",
    impact:
      "Reduz o saldo bancário da conta e recompõe o limite do cartão, sem lançar uma segunda despesa no DRE.",
  },
  "payInvoice.useReserve": {
    id: "payInvoice.useReserve",
    section: "cards",
    screen: "Pagar / Rolar Fatura",
    title: "Quitar utilizando uma Reserva",
    whatIs:
      "Permite usar dinheiro separado em uma reserva para abater ou quitar esta fatura.",
    impact:
      "Baixa a reserva e a conta bancária em conjunto sem penalizar duplamente seu Saldo Livre nem duplicar despesa no DRE.",
  },
  "payInvoice.partialVsRollover": {
    id: "payInvoice.partialVsRollover",
    section: "cards",
    screen: "Pagar / Rolar Fatura",
    title: "Deixar Parcialmente Paga vs. Rolar Saldo",
    whatIs:
      "Parcialmente Paga mantém o restante em aberto ainda neste ciclo; Rolar saldo transfere o restante não pago para a fatura do mês seguinte.",
    impact:
      "A rolagem transfere o saldo sem duplicar as compras originais no DRE e sugere os encargos financeiros editáveis na próxima fatura.",
  },
  "payInvoice.rolloverCharges": {
    id: "payInvoice.rolloverCharges",
    section: "cards",
    screen: "Pagar / Rolar Fatura",
    title: "Encargos da rolagem (Juros, Multa, IOF)",
    whatIs:
      "Sugestão calculada com as taxas do cartão sobre o saldo rolado — você pode editar livremente cada campo para bater com a fatura real.",
    impact:
      "Apenas estes novos encargos entram como despesa financeira no DRE da fatura seguinte.",
  },
  "fxReconcile.finalAmount": {
    id: "fxReconcile.finalAmount",
    section: "cards",
    screen: "Conferência Cambial da Fatura",
    title: "Valor final cobrado na fatura",
    whatIs:
      "Valor exato em reais (já incluindo dólar do fechamento, spread e IOF) cobrado pelo seu banco nas compras internacionais.",
    impact:
      "Gera um ajuste cambial transparente na fatura mantendo preservado o registro original na moeda estrangeira.",
  },
  "anticipate.targetAndDiscount": {
    id: "anticipate.targetAndDiscount",
    section: "cards",
    screen: "Antecipar Parcelas",
    title: "Fatura alvo & Desconto por antecipação",
    whatIs:
      "Move parcelas futuras selecionadas para uma fatura aberta próxima aplicando eventual desconto negociado com o emissor.",
    impact:
      "Reduz o valor final a pagar, libera imediatamente o valor economizado no limite e ajusta o DRE líquido para o vencimento da fatura escolhida.",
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
    title: "Categoria redutora no DRE",
    whatIs:
      "Categoria de despesa onde esse reembolso, estorno avulso ou cashback será abatido.",
    impact:
      "Reduz o gasto apurado nessa categoria no DRE referente ao mês de vencimento da fatura.",
  },

  // =========================================================================
  // A5. Planejamento: Recorrências, Escopos, Compromissos e Ciclos Anuais
  // =========================================================================
  "recurrence.entryKind": {
    id: "recurrence.entryKind",
    section: "planning",
    screen: "Regra de Recorrência",
    title: "Tipo da recorrência",
    whatIs:
      "Define se a regra automática gera despesas, receitas ou aportes programados em reservas.",
    impact:
      "Receitas e despesas alimentam os demonstrativos operacionais; aportes programados planejam poupança sem contar como despesa no DRE.",
  },
  "recurrence.accountNature": {
    id: "recurrence.accountNature",
    section: "planning",
    screen: "Regra de Recorrência",
    title: "Natureza orçamentária",
    whatIs:
      "Informa o padrão de comportamento da conta ao longo do ano (Variável Contínua, Fixa Contratual, Anual/Periódica ou Sazonal).",
    impact:
      "Orienta como o sistema sugere o orçamento do ano seguinte no fechamento anual: média realizada, último valor vigente, mês exato anual (ex.: IPTU) ou meses sazonais (ex.: 13º).",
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
    title: "Conta prevista (opcional)",
    whatIs: "Conta financeira padrão sugerida nas ocorrências geradas.",
    impact:
      "Facilita a organização futura sem debitar o banco antes da liquidação real de cada mês.",
  },
  "recurrence.nominalDayShortMonth": {
    id: "recurrence.nominalDayShortMonth",
    section: "planning",
    screen: "Regra de Recorrência",
    title: "Dia nominal & Meses curtos (29/30/31)",
    whatIs:
      "Dia de referência do vencimento. Para dias 29, 30 ou 31 em meses curtos como fevereiro ou abril, escolha Último dia corrido ou Último dia útil.",
    impact:
      "O ajuste vale só para o mês curto e retorna automaticamente ao dia original (ex.: dia 31) nos meses seguintes.",
  },
  "recurrence.weekendPolicy": {
    id: "recurrence.weekendPolicy",
    section: "planning",
    screen: "Regra de Recorrência",
    title: "Se cair em sábado ou domingo",
    whatIs:
      "Define se vencimentos em fim de semana mantêm o dia original, antecipam para sexta-feira ou postergam para segunda-feira.",
    impact:
      "Alinha as datas projetadas no Fluxo de Caixa ao comportamento real de pagamento ou recebimento bancário.",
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
    screen: "Edição em Escopo de Ocorrência",
    title: "Escopo da alteração",
    whatIs:
      "Escolha entre alterar Apenas esta ocorrência, Esta e as próximas em aberto ou Toda a regra.",
    impact:
      "Lançamentos já pagos ou realizados nunca são alterados silenciosamente por edições em série.",
  },
  "scopeEdit.overwriteOverrides": {
    id: "scopeEdit.overwriteOverrides",
    section: "planning",
    screen: "Edição em Escopo de Ocorrência",
    title: "Sobrescrever ajustes manuais futuros",
    whatIs:
      "Indica se a alteração em lote deve substituir também meses futuros que você já havia editado pontualmente antes.",
    impact:
      "Fica desmarcado por padrão para proteger suas exceções manuais já planejadas.",
  },
  "commitment.typeAndDirection": {
    id: "commitment.typeAndDirection",
    section: "planning",
    screen: "Compromisso Limitado",
    title: "Modalidade & Direção",
    whatIs:
      "Classifica parcelamentos fora do cartão (Financiamento, Empréstimo, Consórcio, Contrato ou Seguro) como A pagar ou A receber.",
    impact:
      "Compromissos limitados atravessam viradas de ano preservando todas as parcelas restantes sem recriação por média.",
  },
  "annualCycle.yearAndStatus": {
    id: "annualCycle.yearAndStatus",
    section: "planning",
    screen: "Ciclos Anuais",
    title: "Ano civil & Situação inicial",
    whatIs:
      "Cria o painel orçamentário de janeiro a dezembro para o ano escolhido no fuso da organização (Ativo ou Em Planejamento).",
    impact:
      "Use Ativo para acompanhar o ano em curso e Em Planejamento para montar orçamentos de anos futuros.",
  },

  // =========================================================================
  // A6. Reservas Financeiras (ReserveDrawer, Aporte e Resgate)
  // =========================================================================
  "reserve.scopeAndAccount": {
    id: "reserve.scopeAndAccount",
    section: "reserves",
    screen: "Reservas Financeiras",
    title: "Tipo / Conta bancária vinculada",
    whatIs:
      "Global no contexto usa a liquidez geral das contas líquidas; Vinculada a uma conta associa a reserva a uma conta específica (como Poupança ou CDB) na mesma moeda.",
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
      "Calcula automaticamente o aporte mensal sugerido até o prazo sem travar seu caixa bancário.",
  },
  "reserve.monthlySchedule": {
    id: "reserve.monthlySchedule",
    section: "reserves",
    screen: "Reservas Financeiras",
    title: "Referência mensal / Cronograma de aportes",
    whatIs:
      "Planejamento periódico de quanto pretende separar por mês para este objetivo.",
    impact:
      "Aparece nas projeções de longo prazo como destinação planejada, mas não conta como despesa no DRE nem soma no Saldo Comprometido.",
  },
  "reserveContribution.mode": {
    id: "reserveContribution.mode",
    section: "reserves",
    screen: "Aporte em Reserva",
    title: "Modalidade do aporte",
    whatIs:
      "Aporte virtual apenas separa um dinheiro que já está no banco; Com transferência move primeiro o valor entre duas contas suas e já aloca na reserva.",
    impact:
      "Ambos diminuem o Saldo Livre e aumentam o Saldo Reservado, e nenhum deles gera despesa no DRE.",
  },
  "reserveRedemption.purpose": {
    id: "reserveRedemption.purpose",
    section: "reserves",
    screen: "Resgatar / Utilizar Reserva",
    title: "Finalidade do resgate",
    whatIs:
      "Devolver ao Saldo Livre libera o valor reservado de volta para uso livre; Utilizar em despesa quita uma conta real usando a reserva.",
    impact:
      "Devoluções ao Saldo Livre não geram receita no DRE; ao utilizar em despesa, o gasto entra no DRE uma única vez sem reduzir seu Saldo Livre duas vezes.",
  },
  "reserveRedemption.mixedPayment": {
    id: "reserveRedemption.mixedPayment",
    section: "reserves",
    screen: "Resgatar / Utilizar Reserva",
    title: "Pagamento misto",
    whatIs:
      "Permite usar todo o saldo disponível na reserva e completar a diferença faltante usando o Saldo Livre bancário em um único pagamento.",
    impact:
      "Zera apenas a parcela coberta pela reserva e abate do Saldo Livre somente a parte complementar.",
  },

  // =========================================================================
  // B1. Contextos Financeiros (ContextsCategoriesPage)
  // =========================================================================
  "context.nameAndType": {
    id: "context.nameAndType",
    section: "categories",
    screen: "Contextos Financeiros",
    title: "Nome e Finalidade do contexto",
    whatIs:
      "Define o nome e o perfil do ambiente (Pessoal, Familiar, Empresarial ou Autônomo).",
    impact:
      "Contextos separam completamente contas, categorias, cartões e patrimônio dentro da organização para nunca misturar finanças pessoais com empresariais.",
  },
  "context.defaultCurrency": {
    id: "context.defaultCurrency",
    section: "categories",
    screen: "Contextos Financeiros",
    title: "Moeda padrão do contexto",
    whatIs:
      "Moeda principal usada para exibir saldos, metas, orçamentos e relatórios deste contexto.",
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
    title: "Classificação no DRE",
    whatIs:
      "Define em qual bloco do Demonstrativo de Resultado a categoria entra (Receita Bruta, Deduções, Despesa Fixa, Variável ou Financeira).",
    impact:
      "Já vem sugerida automaticamente; ajuste apenas se desejar separar custos fixos, variáveis ou impostos sobre venda no DRE.",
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
      "Ao alterar a classificação DRE da categoria pai, propaga a mudança às subcategorias filhas.",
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
    title: "Política de ciclos fechados e Ação após migrar",
    whatIs:
      "Define como tratar vínculos antigos em anos já encerrados e o que fazer com a categoria de origem após transferir tudo para o destino.",
    impact:
      "Preservar ciclos fechados mantém demonstrativos encerrados intactos e arquiva a origem; Migrar histórico integral exige permissão e justificativa para liberar exclusão definitiva.",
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
      "O Dashboard emite alerta preventivo âmbar em 85% do teto e alerta crítico vermelho ao ultrapassar 100%, sem nunca bloquear lançamentos.",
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
      "Compras internacionais em outras moedas são convertidas inicialmente para esta moeda e conciliadas ao fechamento.",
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
      "Define tanto o dia da saída prevista no Fluxo de Caixa quanto o mês exato em que as compras compõem o DRE Gerencial.",
  },
  "card.defaultPaymentAccount": {
    id: "card.defaultPaymentAccount",
    section: "cards",
    screen: "Cadastro de Cartão",
    title: "Conta padrão para pagamento",
    whatIs:
      "Conta bancária pré-selecionada como sugestão rápida ao quitar uma fatura deste cartão.",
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
      "Ao rolar um saldo parcial para a próxima fatura, o sistema usa estas taxas apenas como sugestão pré-calculada — você sempre pode editar o valor final na hora.",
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
    title: "Papel / Perfil e Permissões por contexto",
    whatIs:
      "Define quais contextos financeiros (Empresa, Família, Pessoal) o usuário acessa e quais operações pode realizar em cada um.",
    impact:
      "Por exemplo, um Operador pode registrar contas do dia a dia sem poder excluir categorias, fechar ciclos anuais ou visualizar outros contextos não autorizados.",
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
      "Controla viradas de dia, cálculo de atrasos, fechamento de ciclos anuais e sincronização de cotações cambiais sem deslocamento por horário UTC.",
  },
  "profile.committedHorizon": {
    id: "profile.committedHorizon",
    section: "governance",
    screen: "Perfil e Organização",
    title: "Horizonte do Saldo Comprometido",
    whatIs:
      "Define o alcance de curto prazo (Fim do mês corrente ou Próximos 30 dias) considerado no Saldo Comprometido.",
    impact:
      "Determina quais contas Pendentes já abatem seu Saldo Livre de hoje e quando ocorrências Previstas de recorrências são promovidas para Pendentes.",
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
};

export const HELP_ENTRIES_LIST: readonly HelpEntry[] = Object.values(HELP_CATALOG);

export function getHelpEntry(topicId: HelpTopicId): HelpEntry {
  return HELP_CATALOG[topicId];
}
