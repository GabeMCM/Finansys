import type {
  ConsolidatedReportDto,
  DreReportDto,
  FinancialEntryDto,
  ProjectedCashFlowDto,
  RealizedCashFlowDto,
  YearOverYearComparisonDto,
} from "@finance/contracts";
import { buildPtBrCsvDocument, formatMinorToPtBrCsv } from "./csv-formatter.ts";

type CsvCell = { kind: "text" | "raw"; value: string };

function textCell(value: string | null | undefined): CsvCell {
  return { kind: "text", value: value ?? "" };
}

function moneyCell(amountMinor: number, currencyCode: string): CsvCell {
  return {
    kind: "raw",
    value: formatMinorToPtBrCsv(BigInt(amountMinor), currencyCode, true),
  };
}

function bpsPercentCell(bps: number | null): CsvCell {
  if (bps === null) return textCell("—");
  const isNeg = bps < 0;
  const abs = Math.abs(bps);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return textCell(`${isNeg ? "-" : ""}${whole},${frac}%`);
}

export function serializeDreToCsv(params: {
  organizationName: string;
  contextNames: readonly string[];
  generatedAtIso: string;
  dre: DreReportDto;
}): string {
  const { dre } = params;
  const showMonths = dre.granularity === "MONTHLY" && dre.months.length > 0;
  const headers = [
    "Linha / Categoria",
    "Tipo",
    ...(showMonths ? dre.months : []),
    "Total do Período",
    "Orçado",
    "Diferença (Realizado vs. Orçado)",
  ];

  const rows: CsvCell[][] = [];
  for (const line of dre.lines) {
    rows.push([
      textCell(line.label),
      textCell(line.isSubtotal ? "Subtotal" : "Grupo"),
      ...(showMonths
        ? dre.months.map((m) =>
          moneyCell(line.monthlyAmountsMinor[m] ?? 0, dre.currencyCode)
        )
        : []),
      moneyCell(line.totalMinor, dre.currencyCode),
      moneyCell(line.budgetTotalMinor, dre.currencyCode),
      moneyCell(line.varianceMinor, dre.currencyCode),
    ]);

    for (const cat of line.categories) {
      rows.push([
        textCell(`  ${cat.categoryName}`),
        textCell("Categoria"),
        ...(showMonths
          ? dre.months.map((m) =>
            moneyCell(cat.monthlyAmountsMinor[m] ?? 0, dre.currencyCode)
          )
          : []),
        moneyCell(cat.totalMinor, dre.currencyCode),
        moneyCell(cat.budgetTotalMinor, dre.currencyCode),
        moneyCell(cat.varianceMinor, dre.currencyCode),
      ]);
    }
  }

  rows.push([
    textCell("Margem Operacional Líquida (%)"),
    textCell("Indicador"),
    ...(showMonths
      ? dre.months.map((m) => bpsPercentCell(dre.monthlyMarginsBps[m] ?? null))
      : []),
    bpsPercentCell(dre.netMarginBps),
    textCell("—"),
    textCell("—"),
  ]);

  return buildPtBrCsvDocument({
    metadataRows: [
      ["Demonstrativo", "Resultado do Período (Lucro e Gastos — DRE)"],
      [
        "Considerar no cálculo",
        dre.mode === "SETTLED_ONLY"
          ? "Somente o que já foi pago/recebido"
          : "Contas do mês (pagas + a pagar)",
      ],
      ["Organização", params.organizationName],
      ["Perfis financeiros", params.contextNames.join(", ")],
      ["Período", `${dre.fromYearMonth} a ${dre.toYearMonth}`],
      ["Moeda", dre.currencyCode],
      ["Gerado em (UTC)", params.generatedAtIso],
    ],
    headers,
    rows,
  });
}

export function serializeRealizedCashFlowToCsv(params: {
  organizationName: string;
  contextNames: readonly string[];
  generatedAtIso: string;
  cashFlow: RealizedCashFlowDto;
}): string {
  const { cashFlow } = params;
  const headers = [
    "Período",
    "Início",
    "Fim",
    "Saldo Inicial",
    "Entradas",
    "Saídas",
    "Geração Líquida",
    "Saldo Final",
  ];

  const rows: CsvCell[][] = cashFlow.periods.map((p) => [
    textCell(p.label),
    textCell(p.startDate),
    textCell(p.endDate),
    moneyCell(p.openingBalanceMinor, cashFlow.currencyCode),
    moneyCell(p.inflowsMinor, cashFlow.currencyCode),
    moneyCell(p.outflowsMinor, cashFlow.currencyCode),
    moneyCell(p.netCashMinor, cashFlow.currencyCode),
    moneyCell(p.closingBalanceMinor, cashFlow.currencyCode),
  ]);

  rows.push([
    textCell("TOTAL / CONSOLIDADO"),
    textCell(cashFlow.from),
    textCell(cashFlow.to),
    moneyCell(cashFlow.openingBalanceMinor, cashFlow.currencyCode),
    moneyCell(cashFlow.totalInflowsMinor, cashFlow.currencyCode),
    moneyCell(cashFlow.totalOutflowsMinor, cashFlow.currencyCode),
    moneyCell(cashFlow.netCashGenerationMinor, cashFlow.currencyCode),
    moneyCell(cashFlow.closingBalanceMinor, cashFlow.currencyCode),
  ]);

  return buildPtBrCsvDocument({
    metadataRows: [
      [
        "Demonstrativo",
        "Fluxo de Caixa Realizado (Entradas e Saídas Bancárias)",
      ],
      ["Organização", params.organizationName],
      ["Perfis financeiros", params.contextNames.join(", ")],
      ["Período", `${cashFlow.from} a ${cashFlow.to}`],
      ["Moeda", cashFlow.currencyCode],
      [
        "Transferências internas eliminadas",
        formatMinorToPtBrCsv(
          BigInt(cashFlow.eliminatedTransfersMinor),
          cashFlow.currencyCode,
        ),
      ],
      ["Gerado em (UTC)", params.generatedAtIso],
    ],
    headers,
    rows,
  });
}

export function serializeProjectedCashFlowToCsv(params: {
  organizationName: string;
  contextNames: readonly string[];
  generatedAtIso: string;
  projected: ProjectedCashFlowDto;
}): string {
  const { projected } = params;
  const headers = [
    "Data",
    "Dia",
    "Entradas Previstas",
    "Saídas Previstas",
    "Resultado do Dia",
    "Saldo Bancário Projetado",
    "Saldo Reservado Projetado",
    "Saldo Livre Projetado",
    "Risco Saldo Negativo",
    "Eventos do Dia",
  ];

  const rows: CsvCell[][] = projected.days.map((d) => [
    textCell(d.date),
    textCell(String(d.dayOffset)),
    moneyCell(d.inflowsMinor, projected.currencyCode),
    moneyCell(d.outflowsMinor, projected.currencyCode),
    moneyCell(d.netDayMinor, projected.currencyCode),
    moneyCell(d.projectedBankBalanceMinor, projected.currencyCode),
    moneyCell(d.projectedReservedBalanceMinor, projected.currencyCode),
    moneyCell(d.projectedFreeBalanceMinor, projected.currencyCode),
    textCell(d.isNegativeBankBalance ? "Sim" : "Não"),
    textCell(d.events.map((e) => e.title).join(" | ")),
  ]);

  return buildPtBrCsvDocument({
    metadataRows: [
      [
        "Demonstrativo",
        `Fluxo de Caixa Projetado (${projected.horizonDays} dias)`,
      ],
      ["Organização", params.organizationName],
      ["Perfis financeiros", params.contextNames.join(", ")],
      ["Período", `${projected.asOfDate} a ${projected.endDate}`],
      ["Moeda", projected.currencyCode],
      [
        "Ponto de Equilíbrio (Entradas Necessárias)",
        formatMinorToPtBrCsv(
          BigInt(projected.breakEvenInflowsRequiredMinor),
          projected.currencyCode,
        ),
      ],
      ["Gerado em (UTC)", params.generatedAtIso],
    ],
    headers,
    rows,
  });
}

export function serializeYoyToCsv(params: {
  organizationName: string;
  contextNames: readonly string[];
  generatedAtIso: string;
  yoy: YearOverYearComparisonDto;
}): string {
  const { yoy } = params;
  const headers = [
    "Mês",
    ...yoy.years.flatMap((y) => [
      `Receita Líquida ${y}`,
      `Despesas Totais ${y}`,
      `Resultado Líquido ${y}`,
      `Margem ${y}`,
    ]),
    "Variação Resultado",
    "Variação Receita (%)",
  ];

  const rows: CsvCell[][] = yoy.months.map((m) => [
    textCell(m.monthLabel),
    ...yoy.years.flatMap((y) => {
      const cell = m.byYear[String(y)];
      return [
        moneyCell(cell?.netRevenueMinor ?? 0, yoy.currencyCode),
        moneyCell(cell?.totalExpensesMinor ?? 0, yoy.currencyCode),
        moneyCell(cell?.netResultMinor ?? 0, yoy.currencyCode),
        bpsPercentCell(cell?.netMarginBps ?? null),
      ];
    }),
    m.primaryDeltaResultMinor !== null
      ? moneyCell(m.primaryDeltaResultMinor, yoy.currencyCode)
      : textCell("—"),
    bpsPercentCell(m.primaryDeltaRevenuePercentBps),
  ]);

  return buildPtBrCsvDocument({
    metadataRows: [
      ["Demonstrativo", "Comparativo Anual (YoY)"],
      ["Organização", params.organizationName],
      ["Perfis financeiros", params.contextNames.join(", ")],
      ["Anos", yoy.years.join(" vs ")],
      ["Moeda", yoy.currencyCode],
      ["Gerado em (UTC)", params.generatedAtIso],
    ],
    headers,
    rows,
  });
}

export function serializeConsolidatedToCsv(params: {
  organizationName: string;
  generatedAtIso: string;
  consolidated: ConsolidatedReportDto;
}): string {
  const { consolidated } = params;
  const headers = [
    "Perfil financeiro",
    "Moeda Original",
    "Saldo Bancário (Original)",
    `Saldo Bancário (${consolidated.targetCurrencyCode})`,
    `Saldo Reservado (${consolidated.targetCurrencyCode})`,
    `Saldo Comprometido (${consolidated.targetCurrencyCode})`,
    `Saldo Livre (${consolidated.targetCurrencyCode})`,
    `Receita Líquida (${consolidated.targetCurrencyCode})`,
    `Despesas Totais (${consolidated.targetCurrencyCode})`,
    `Resultado Líquido (${consolidated.targetCurrencyCode})`,
  ];

  const rows: CsvCell[][] = consolidated.contexts.map((c) => [
    textCell(c.contextName),
    textCell(c.originalCurrencyCode),
    moneyCell(c.bankBalanceOriginalMinor, c.originalCurrencyCode),
    moneyCell(c.bankBalanceConvertedMinor, consolidated.targetCurrencyCode),
    moneyCell(c.reservedBalanceConvertedMinor, consolidated.targetCurrencyCode),
    moneyCell(
      c.committedBalanceConvertedMinor,
      consolidated.targetCurrencyCode,
    ),
    moneyCell(c.freeBalanceConvertedMinor, consolidated.targetCurrencyCode),
    moneyCell(c.netRevenueConvertedMinor, consolidated.targetCurrencyCode),
    moneyCell(c.totalExpensesConvertedMinor, consolidated.targetCurrencyCode),
    moneyCell(c.netResultConvertedMinor, consolidated.targetCurrencyCode),
  ]);

  rows.push([
    textCell("TOTAL CONSOLIDADO"),
    textCell(consolidated.targetCurrencyCode),
    textCell("—"),
    moneyCell(
      consolidated.totalBankBalanceMinor,
      consolidated.targetCurrencyCode,
    ),
    moneyCell(
      consolidated.totalReservedBalanceMinor,
      consolidated.targetCurrencyCode,
    ),
    moneyCell(
      consolidated.totalCommittedBalanceMinor,
      consolidated.targetCurrencyCode,
    ),
    moneyCell(
      consolidated.totalFreeBalanceMinor,
      consolidated.targetCurrencyCode,
    ),
    moneyCell(
      consolidated.totalNetRevenueMinor,
      consolidated.targetCurrencyCode,
    ),
    moneyCell(consolidated.totalExpensesMinor, consolidated.targetCurrencyCode),
    moneyCell(
      consolidated.totalNetResultMinor,
      consolidated.targetCurrencyCode,
    ),
  ]);

  return buildPtBrCsvDocument({
    metadataRows: [
      ["Demonstrativo", "Visão Consolidada (Todos os Perfis)"],
      ["Organização", params.organizationName],
      [
        "Período",
        `${consolidated.fromYearMonth} a ${consolidated.toYearMonth}`,
      ],
      ["Moeda Consolidada", consolidated.targetCurrencyCode],
      [
        "Transferências internas eliminadas",
        formatMinorToPtBrCsv(
          BigInt(consolidated.eliminatedInternalTransfersMinor),
          consolidated.targetCurrencyCode,
        ),
      ],
      ["Gerado em (UTC)", params.generatedAtIso],
    ],
    headers,
    rows,
  });
}

const ENTRY_STATUS_LABELS: Record<
  FinancialEntryDto["effectiveStatus"],
  string
> = {
  PLANNED: "Previsto",
  PENDING: "Pendente",
  PARTIALLY_SETTLED: "Parcialmente realizado",
  SETTLED: "Realizado",
  OVERDUE: "Atrasado",
  CANCELLED: "Cancelado",
  IGNORED: "Ignorada (não ocorreu)",
};

export function serializeEntriesToCsv(params: {
  organizationName: string;
  contextName: string;
  generatedAtIso: string;
  entries: readonly (FinancialEntryDto & { accountName?: string | null })[];
}): string {
  const headers = [
    "Data_Vencimento",
    "Mês_de_Referência",
    "Tipo",
    "Categoria",
    "Subcategoria",
    "Descrição_Observação",
    "Conta_Banco",
    "Forma_de_Pagamento",
    "Moeda",
    "Valor_Planejado",
    "Valor_Realizado",
    "Status",
  ];

  const rows: CsvCell[][] = params.entries.map((entry) => [
    textCell(entry.dueDate),
    textCell(entry.competenceDate.slice(0, 7)),
    textCell(entry.entryKind === "INCOME" ? "Receita" : "Despesa"),
    textCell(entry.categoryName ?? ""),
    textCell(entry.subcategoryName ?? ""),
    textCell(entry.description),
    textCell(entry.accountName ?? ""),
    textCell(entry.paymentMethodName ?? ""),
    textCell(entry.currencyCode),
    moneyCell(entry.plannedAmountMinor, entry.currencyCode),
    moneyCell(entry.settledAmountMinor, entry.currencyCode),
    textCell(
      ENTRY_STATUS_LABELS[entry.effectiveStatus] ?? entry.effectiveStatus,
    ),
  ]);

  return buildPtBrCsvDocument({
    metadataRows: [
      ["Demonstrativo", "Lançamentos Financeiros"],
      ["Organização", params.organizationName],
      ["Perfil financeiro", params.contextName],
      ["Gerado em (UTC)", params.generatedAtIso],
    ],
    headers,
    rows,
  });
}
