import { Fragment, useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Lock, ShieldCheck } from "lucide-react";
import type { AuditLogDto } from "@finance/contracts";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { CATEGORY_ICON_OPTIONS } from "@/features/settings/categoryVisuals.tsx";
import { auditApi } from "@/shared/api/services.ts";
import {
  humanizeAuditAction,
  humanizeAuditEntity,
  humanizeUnknownError,
} from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatDateTimeBR,
  formatMinor,
  formatPercentageBpsBR,
  formatRateBR,
} from "@/shared/money/moneyFormatters.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";

const UUID_VALUE_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATE_KEY_LABELS: Record<string, string> = {
  organizationName: "Organização",
  name: "Nome",
  email: "E-mail",
  baseCurrencyCode: "Moeda base",
  quoteCurrencyCode: "Moeda de destino",
  defaultCurrencyCode: "Moeda padrão",
  initialContextName: "Perfil inicial",
  committedHorizonMode: "Prazo das contas a descontar do Saldo Livre",
  contextType: "Finalidade do perfil",
  nature: "Natureza",
  isActive: "Ativa",
  accountType: "Tipo de conta",
  initialBalanceMinor: "Saldo inicial",
  balanceMinor: "Saldo da conta",
  status: "Situação",
  plannedAmountMinor: "Valor previsto",
  settledAmountMinor: "Valor pago / recebido",
  calculatedBalanceMinor: "Saldo calculado",
  reportedBalanceMinor: "Saldo informado no banco",
  divergenceMinor: "Diferença apurada",
  sourceAmountMinor: "Valor enviado",
  targetAmountMinor: "Valor recebido",
  isIntercontext: "Transferência entre perfis",
  entryKind: "Tipo de lançamento",
  justification: "Justificativa",
  reason: "Motivo",
  impactMode: "Efeito do ajuste",
  description: "Descrição",
  role: "Perfil de acesso",
  dueDate: "Data de vencimento",
  isLiquid: "Disponível para uso imediato",
  rate: "Taxa cambial",
  rateDate: "Data da cotação",
  targetDate: "Data de referência",
  syncedCount: "Cotações sincronizadas",
  fileName: "Comprovante",
  mimeType: "Formato do arquivo",
  sizeBytes: "Tamanho do arquivo",
  contextGrants: "Perfis autorizados",
  defaultAmountMinor: "Valor padrão",
  accountNature: "Como estimar no próximo ano",
  frequency: "Frequência",
  shortMonthPolicy: "Quando o mês for menor",
  weekendPolicy: "Se cair em fim de semana",
  startDate: "Data inicial",
  endDate: "Data final",
  effectiveFromDate: "Vigência a partir de",
  year: "Ano do planejamento",
  closedYear: "Ano encerrado",
  activeYear: "Ano ativado",
  generatedEntriesCount: "Ocorrências geradas",
  openObligationsKeptCount: "Contas mantidas em aberto",
  actionSummary: "Resumo da alteração",
  competenceDate: "Mês de referência (DRE)",
  totalAmountMinor: "Valor total contratado",
  nominalRemainingMinor: "Saldo restante",
  payoffAmountMinor: "Valor negociado de quitação",
  discountMinor: "Desconto obtido",
  settlementDate: "Data do pagamento / recebimento",
  installmentsCount: "Quantidade de parcelas",
  scheduleVersion: "Versão do cronograma",
  cancelledFutureCount: "Ocorrências futuras canceladas",
  appliedAdjustmentsCount: "Hipóteses aplicadas",
  scope: "Alcance da alteração",
  updatedCount: "Registros atualizados",
  skippedManualOverridesCount: "Ajustes manuais preservados",
  accumulatedBalanceMinor: "Saldo acumulado da reserva",
  mode: "Modalidade",
  amountMinor: "Valor da movimentação",
  reserveAmountMinor: "Valor utilizado da reserva",
  totalSettlementAmountMinor: "Valor total pago",
  originalType: "Movimentação original",
  occurrenceKey: "Mês de referência do cronograma",
  // Cartões de crédito e faturas (Etapa 5)
  creditLimitMinor: "Limite de crédito",
  closingDay: "Dia de fechamento",
  dueDay: "Dia de vencimento",
  isInternational: "Compra internacional",
  originalAmountMinor: "Valor na moeda original",
  originalCurrencyCode: "Moeda original",
  startYearMonth: "Fatura inicial",
  refundAmountMinor: "Valor estornado",
  cancelledOpenItemsCount: "Parcelas abertas canceladas",
  creditedMinor: "Crédito aplicado em fatura",
  installmentNos: "Parcelas antecipadas",
  carriedCreditMinor: "Saldo credor transportado",
  itemsCount: "Itens conferidos",
  paymentKind: "Modalidade do pagamento",
  newInvoiceStatus: "Nova situação da fatura",
  invoiceStatus: "Situação da fatura",
  rolledPrincipalMinor: "Principal rolado",
  totalChargesMinor: "Encargos de rolagem",
  paidAmountMinor: "Valor pago",
  purchaseDate: "Data da compra",
  closingDate: "Data de fechamento",
  paymentDate: "Data do pagamento",
  defaultMonthlyInterestRate: "Juros rotativo mensal (%)",
  defaultFineRate: "Multa por atraso (%)",
  defaultIofDailyRate: "IOF diário (%)",
  defaultIofAdditionalRate: "IOF adicional (%)",
  // Inteligência Financeira & Centros de Custo (Etapa 6)
  reportType: "Demonstrativo",
  format: "Formato exportado",
  targetCurrencyCode: "Moeda de emissão",
  filtersSummary: "Recorte aplicado",
  code: "Código identificador",
  monthlyBudgetLimitMinor: "Teto orçamentário mensal",
  dreClassification: "Classificação no DRE",
  // Segurança e Fluxo Sem E-mail (Etapa 7)
  remainingCount: "Códigos restantes",
  totalCount: "Total de códigos",
  issueSource: "Origem da emissão",
  expiresAt: "Validade até",
  // Despesas Indexadas a Percentual sobre Receita (Etapa 8)
  amountMode: "Formato do valor",
  percentageBps: "Percentual aplicado",
  indexPercentageBps: "Percentual aplicado",
  targetType: "Tipo de receita base",
  indexTargetType: "Tipo de receita base",
  formulaLabelPT: "Fórmula vinculada",
  computedBaseMinor: "Base de receita apurada",
  lastComputedBaseMinor: "Última base apurada",
  previousPlannedAmountMinor: "Planejado anterior",
  theoreticalAmountMinor: "Novo valor calculado",
  differenceMinor: "Diferença apurada",
  resolutionNotes: "Observação da resolução",
  // Gestão de Categorias e Subcategorias (Etapa 9)
  colorToken: "Cor identificadora",
  iconName: "Ícone",
  sortOrder: "Ordem de exibição",
  cascadeInactive: "Arquivamento em cascata",
  reactivateParent: "Reativação da categoria pai",
  propagateDreToChildren: "Atualização automática nas subcategorias",
  sourceName: "Categoria de origem",
  targetName: "Categoria de destino",
  afterMergeAction: "Ação após transferência",
  sourceOutcome: "Situação final da origem",
  closedCyclesPolicy: "Tratamento de ciclos fechados",
  preservedClosedCycleLinksCount: "Vínculos preservados em ciclos fechados",
  closedCycleLinksUpdatedCount: "Vínculos atualizados em ciclos fechados",
  // Formas de Pagamento por Conta & Autonomia Segura (Etapa 10)
  methodKind: "Modalidade do meio de pagamento",
  kind: "Modalidade do meio de pagamento",
  isDefault: "Forma padrão da conta",
  usageCount: "Vínculos apurados",
  paymentMethodName: "Forma de pagamento",
  expectedPaymentMethodName: "Forma de pagamento prevista",
  sourcePaymentMethodName: "Forma de pagamento na saída",
  destinationPaymentMethodName: "Forma de pagamento na entrada",
  isDescriptionAutoDerived: "Identificação automática pela categoria",
  notes: "Observações",
  accountName: "Conta / Banco",
  direction: "Sentido do lançamento",
  cancelledOpenCount: "Ocorrências em aberto removidas",
  deletedInstallmentsCount: "Parcelas removidas",
  ignoredAt: "Ignorada em",
  ignoredByUserId: "Ignorada por",
  ignoredReason: "Motivo ao ignorar",
  statusBeforeIgnore: "Situação antes de ignorar",
};

const ENUM_VALUE_LABELS: Record<string, string> = {
  // Situação / Status
  PLANNED: "Previsto",
  PENDING: "Pendente",
  PARTIALLY_SETTLED: "Parcialmente realizado",
  SETTLED: "Realizado / Quitado",
  OVERDUE: "Atrasado",
  CANCELLED: "Cancelado",
  IGNORED: "Ignorada (não ocorreu)",
  ACTIVE: "Ativo",
  ARCHIVED: "Arquivado",
  SUSPENDED: "Suspenso",
  REVOKED: "Revogado",
  COMPLETED: "Concluída",
  REVERSED: "Estornada",
  ACCEPTED: "Aceito",
  EXPIRED: "Expirado",
  DISABLED: "Desativado",
  PAUSED: "Pausada",
  ENDED: "Encerrada",
  PLANNING: "Em Planejamento",
  CLOSED: "Fechado",
  RENEGOTIATED: "Renegociado",
  DRAFT: "Rascunho",
  PROMOTED: "Efetivada",
  DISCARDED: "Descartada",
  // Impacto de conciliação
  NO_ADJUSTMENT: "Sem divergência",
  OPERATIONAL: "Contar como receita/despesa no mês (DRE)",
  PATRIMONIAL_NEUTRAL: "Apenas acertar saldo (neutro no resultado)",
  // Natureza de lançamento / categoria
  INCOME: "Receita",
  EXPENSE: "Despesa",
  PLANNED_RESERVE: "Reserva planejada (informativo)",
  // Como estimar no próximo ano e frequências
  CONTINUOUS_VARIABLE: "Pela média dos gastos",
  FIXED_CONTRACT: "Valor fixo do contrato",
  ANNUAL_PERIODIC: "Conta anual em mês fixo",
  SEASONAL: "Meses específicos (Sazonal)",
  NO_HISTORY: "Sem histórico",
  LIMITED_COMMITMENT: "Financiamento / Parcelamento",
  DAILY: "Diária",
  WEEKLY: "Semanal",
  BIWEEKLY_14D: "Quinzenal (a cada 14 dias)",
  SEMI_MONTHLY: "Quinzenal (2x por mês)",
  MONTHLY: "Mensal",
  BIMONTHLY: "Bimestral",
  QUARTERLY: "Trimestral",
  SEMIANNUAL: "Semestral",
  ANNUAL: "Anual",
  LAST_CALENDAR_DAY: "Último dia corrido",
  LAST_BUSINESS_DAY: "Último dia útil",
  KEEP: "Manter data",
  PREVIOUS_FRIDAY: "Antecipar para sexta-feira",
  NEXT_MONDAY: "Postergar para segunda-feira",
  ONLY_THIS: "Apenas esta ocorrência",
  THIS_AND_FUTURE: "Esta e as próximas",
  ENTIRE_RULE: "Toda a regra",
  // Compromissos limitados
  FINANCING: "Financiamento",
  LOAN: "Empréstimo",
  CONSORTIUM: "Consórcio",
  CONTRACT: "Contrato com prazo",
  INSURANCE: "Seguro",
  DIRECT_INSTALLMENT: "Parcelamento direto",
  PAYABLE: "A pagar",
  RECEIVABLE: "A receber",
  // Tipo de conta
  CHECKING: "Conta corrente",
  SAVINGS: "Conta poupança",
  DIGITAL_WALLET: "Carteira digital",
  CASH: "Dinheiro físico",
  INVESTMENT: "Conta de investimentos",
  OTHER: "Outro",
  // Tipo de contexto
  PERSONAL: "Pessoal",
  FAMILY: "Familiar",
  BUSINESS: "Empresarial",
  FREELANCE: "Autônomo",
  // Perfis
  OWNER: "Proprietário",
  MANAGER: "Gestor financeiro",
  OPERATOR: "Operador",
  VIEWER: "Visualizador",
  CUSTOM: "Personalizado",
  // Formas de pagamento
  PIX: "PIX",
  DEBIT_CARD: "Cartão de Débito",
  TED: "TED",
  DOC: "DOC",
  BANK_TRANSFER: "Transferência / TED",
  BOLETO: "Boleto Bancário",
  DIRECT_DEBIT: "Débito Automático",
  AUTO_DEBIT: "Débito Automático",
  VOUCHER: "Vale / Voucher",
  WALLET_BALANCE: "Saldo da Carteira",
  CHECK: "Cheque",
  // Horizonte de compromissos
  END_OF_MONTH: "Até o fim do mês",
  NEXT_30_DAYS: "Próximos 30 dias",
  // Reservas financeiras
  CONTRIBUTION: "Guardar na reserva (Aporte)",
  RETURN_TO_FREE: "Retirar para o Saldo Livre (Resgate)",
  EXPENSE_UTILIZATION: "Pagamento de despesa com reserva",
  INVOICE_UTILIZATION: "Quitação de fatura com reserva",
  REVERSAL: "Pagamento desfeito (Estorno)",
  VIRTUAL: "Separar do Saldo Livre (mesma conta)",
  TRANSFER: "Transferência bancária",
  // Cartões de crédito e faturas (Etapa 5)
  BLOCKED: "Bloqueado para novas compras",
  OPEN: "Aberta",
  PARTIALLY_PAID: "Parcialmente paga",
  ROLLED_OVER: "Saldo jogado para próxima fatura",
  PAID: "Paga",
  FULL: "Integral",
  PARTIAL: "Parcial",
  ADVANCE: "Antecipado",
  INVOICE_PAYMENT: "Pagamento de fatura",
  PURCHASE_INSTALLMENT: "Parcela de compra",
  FX_ADJUSTMENT: "Acerto cambial",
  ROLLOVER_PRINCIPAL: "Saldo jogado da fatura anterior",
  ROLLOVER_CHARGE: "Juros e encargos da rolagem",
  REFUND: "Estorno / Reembolso",
  ANTICIPATION_DISCOUNT: "Desconto por antecipação",
  CREDIT_CARRYOVER: "Saldo credor da fatura anterior",
  CREDIT_CARRYOVER_TRANSFER: "Crédito transferido para próxima fatura",
  // Inteligência Financeira & Centros de Custo (Etapa 6)
  DRE: "Resultado do Período (DRE)",
  CASH_FLOW_REALIZED: "Entradas e Saídas Bancárias (Realizado)",
  CASH_FLOW_PROJECTED: "Entradas e Saídas Bancárias (Projetado)",
  YOY: "Comparativo Anual",
  CONSOLIDATED: "Visão Consolidada (Todos os Perfis)",
  CSV: "Planilha CSV (Padrão Brasileiro)",
  PDF: "PDF Executivo / Impressão",
  GROSS_REVENUE: "Receita Bruta",
  REVENUE_DEDUCTION: "Deduções de Receita",
  FINANCIAL_INCOME: "Receitas Financeiras",
  OPERATIONAL_FIXED: "Despesas Operacionais Fixas",
  OPERATIONAL_VARIABLE: "Despesas Operacionais Variáveis",
  FINANCIAL_EXPENSE: "Despesas Financeiras (Encargos e Juros)",
  ADMIN_LINK: "Link gerado pelo proprietário",
  LOCAL_CLI: "Comando local de emergência no servidor",
  INVITATION_LINK_REQUIRED: "Link único de convite (conta já existente)",
  DIRECT_CREATED: "Acesso direto com senha temporária",
  FIXED: "Valor fixo",
  PERCENTAGE_OF_REVENUE: "% sobre receita",
  ENTRY: "Lançamento específico",
  RECURRENCE_RULE: "Regra recorrente de receita",
  CATEGORY: "Categoria de receita",
  COMPLEMENT_CREATED: "Complemento lançado",
  DISMISSED: "Dispensada",
  AUTO_RESOLVED: "Resolvida automaticamente",
  REVENUE_INDEXED_FORMULA: "Calculado por regra percentual sobre receita",
  // Gestão de Categorias e Subcategorias (Etapa 9)
  ARCHIVE: "Arquivar origem",
  DELETE: "Excluir origem definitivamente",
  DELETED: "Excluída definitivamente",
  PRESERVE_CLOSED_AND_ARCHIVE_SOURCE: "Preservar ciclos fechados intactos",
  MIGRATE_ALL_WITH_OVERRIDE: "Migrar histórico integral (incluindo ciclos fechados)",
  MOVE_TO_TARGET_PARENT: "Mover subcategorias para a categoria de destino",
  slate: "Ardósia",
  cobalt: "Azul Cobalto",
  teal: "Azul Petróleo",
  emerald: "Verde Sálvia",
  olive: "Verde Oliva",
  amber: "Ocre Âmbar",
  terracotta: "Terracota",
  rose: "Vinho Rosé",
  plum: "Ameixa",
  graphite: "Grafite",
  ...Object.fromEntries(
    CATEGORY_ICON_OPTIONS.map((opt) => [opt.value, opt.label]),
  ),
};

function formatAuditValue(
  key: string,
  val: unknown,
  currencyCode: string,
): string | null {
  if (val === undefined) return null;
  if (val === null) return "—";

  if (key.endsWith("Minor") && typeof val === "number") {
    return formatMinor(val, currencyCode);
  }
  if (
    (key === "percentageBps" || key === "indexPercentageBps") &&
    typeof val === "number" &&
    val >= 1 &&
    val <= 10_000
  ) {
    return formatPercentageBpsBR(val);
  }
  if (key === "sizeBytes" && typeof val === "number") {
    return `${Math.max(1, Math.round(val / 1024))} KB`;
  }
  if (key === "rate" && typeof val === "string") {
    return formatRateBR(val, 4);
  }
  if (key.endsWith("Rate") && typeof val === "string") {
    return `${formatRateBR(val, 2)}%`;
  }
  if (
    (key === "rateDate" ||
      key === "dueDate" ||
      key === "targetDate" ||
      key === "startDate" ||
      key === "endDate" ||
      key === "effectiveFromDate" ||
      key === "settlementDate" ||
      key === "competenceDate" ||
      key === "purchaseDate" ||
      key === "closingDate" ||
      key === "paymentDate") &&
    typeof val === "string"
  ) {
    return formatCivilDateBR(val);
  }
  if (key === "startYearMonth" && typeof val === "string") {
    const [y, m] = val.split("-");
    return y && m ? `${m}/${y}` : val;
  }
  if (key === "installmentNos" && Array.isArray(val)) {
    return val.map((n) => `${n}ª`).join(", ");
  }
  if (key === "contextGrants" && Array.isArray(val)) {
    return `${val.length} ${
      val.length === 1 ? "perfil autorizado" : "perfis autorizados"
    }`;
  }
  if (typeof val === "boolean") {
    return val ? "Sim" : "Não";
  }
  if (typeof val === "string") {
    if (UUID_VALUE_REGEX.test(val.trim())) return null;
    if (ENUM_VALUE_LABELS[val]) return ENUM_VALUE_LABELS[val];
    return val;
  }
  if (typeof val === "number") {
    return val.toLocaleString("pt-BR");
  }
  return null;
}

function formatAuditStatePairs(
  state: Record<string, unknown> | null,
  fallbackCurrency: string,
  accountCurrencyResolver?: (accountId: unknown) => string | undefined,
): { label: string; value: string }[] {
  if (!state) return [];
  const rows: { label: string; value: string }[] = [];
  const baseCur = typeof state.currencyCode === "string"
    ? state.currencyCode
    : fallbackCurrency;

  for (const [key, val] of Object.entries(state)) {
    if (
      key.endsWith("Id") ||
      key === "id" ||
      key === "currencyCode" ||
      val === undefined
    ) {
      continue;
    }

    const label = STATE_KEY_LABELS[key];
    // Nunca expõe chaves técnicas desconhecidas em camelCase/inglês ao usuário final
    if (!label) continue;

    let itemCurrency = baseCur;
    if (key === "sourceAmountMinor") {
      itemCurrency = accountCurrencyResolver?.(state.sourceAccountId) ?? baseCur;
    } else if (key === "targetAmountMinor") {
      itemCurrency = accountCurrencyResolver?.(state.targetAccountId) ?? baseCur;
    } else if (
      key === "originalAmountMinor" &&
      typeof state.originalCurrencyCode === "string"
    ) {
      itemCurrency = state.originalCurrencyCode;
    }

    const display = formatAuditValue(key, val, itemCurrency);
    if (display === null) continue;
    rows.push({ label, value: display });
  }
  return rows;
}

export function AuditLogPage() {
  const { contexts, activeContext, allOrgAccounts } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const [logs, setLogs] = useState<AuditLogDto[]>([]);
  const [contextFilter, setContextFilter] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await auditApi.list({
        contextId: contextFilter || undefined,
        entityType: entityFilter || undefined,
        page,
        pageSize: 30,
      });
      setLogs(res.data);
      setTotalPages(Math.max(1, res.pagination.totalPages));
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [contextFilter, entityFilter, page, pushToast]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  function resolveContextName(id: string | null): string {
    if (!id) return "Organização";
    return contexts.find((c) => c.id === id)?.name ?? "Perfil";
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Trilha de Auditoria
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Registro cronológico permanente de operações financeiras críticas e
            alterações de acesso.
          </p>
        </div>

        <ToneBadge tone="neutral">
          <Lock className="w-3 h-3" aria-hidden="true" />
          Registros imutáveis protegidos
        </ToneBadge>
      </div>

      {/* Filtros */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 flex flex-wrap items-end gap-3">
        <div>
          <label
            htmlFor="aud-ctx"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Perfil Financeiro
          </label>
          <select
            id="aud-ctx"
            value={contextFilter}
            onChange={(e) => {
              setContextFilter(e.target.value);
              setPage(1);
            }}
            className="ledger-input h-8 text-[12px]"
          >
            <option value="">Todos os perfis</option>
            {contexts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="aud-ent"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Área registrada
          </label>
          <select
            id="aud-ent"
            value={entityFilter}
            onChange={(e) => {
              setEntityFilter(e.target.value);
              setPage(1);
            }}
            className="ledger-input h-8 text-[12px]"
          >
            <option value="">Todas as áreas</option>
            <option value="financial_entry">Lançamentos</option>
            <option value="indexed_expense_divergence">
              Divergências de despesas percentuais
            </option>
            <option value="recurrence_rule">Regras de recorrência</option>
            <option value="annual_cycle">Planejamento anual</option>
            <option value="financial_commitment">Financiamentos &amp; parcelamentos</option>
            <option value="financial_reserve">Reservas financeiras</option>
            <option value="reserve_movement">Movimentos de reservas</option>
            <option value="reserve_schedule">Cronogramas de reservas</option>
            <option value="credit_card">Cartões de crédito</option>
            <option value="credit_card_purchase">Compras no cartão</option>
            <option value="credit_card_invoice">Faturas de cartão</option>
            <option value="credit_card_invoice_item">Itens de fatura</option>
            <option value="credit_card_payment">Pagamentos de fatura</option>
            <option value="what_if_simulation">Simulações (E se...?)</option>
            <option value="entry_attachment">Comprovantes</option>
            <option value="transfer">Transferências</option>
            <option value="bank_reconciliation">Conferências de saldo</option>
            <option value="financial_account">Contas &amp; bancos</option>
            <option value="account_payment_method">Formas de pagamento da conta</option>
            <option value="financial_context">Perfis financeiros</option>
            <option value="category">Categorias</option>
            <option value="cost_center">Centros de custo</option>
            <option value="financial_report">Relatórios executivos</option>
            <option value="exchange_rate">Cotações cambiais</option>
            <option value="organization">Organização</option>
            <option value="organization_membership">Membros e permissões</option>
            <option value="organization_invitation">Convites</option>
            <option value="user">Usuários e acesso</option>
            <option value="user_recovery_code">Códigos pessoais de recuperação</option>
          </select>
        </div>
      </div>

      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
        {loading ? (
          <div className="p-6 text-center text-[13px] text-[var(--text-muted)]">
            Consultando trilha de auditoria...
          </div>
        ) : logs.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="w-5 h-5" aria-hidden="true" />}
            title="Nenhum evento encontrado para este filtro"
            description="Operações financeiras críticas, conciliações e alterações de permissão aparecem automaticamente aqui."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)]">
                  <th className="py-2 px-4 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Data e hora
                  </th>
                  <th className="py-2 px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Perfil Financeiro
                  </th>
                  <th className="py-2 px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Área
                  </th>
                  <th className="py-2 px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Evento
                  </th>
                  <th className="py-2 px-4 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Detalhes
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                {logs.map((log) => {
                  const isExpanded = expandedId === log.id;
                  const fallbackCurrency =
                    activeContext?.defaultCurrencyCode ?? "BRL";
                  const resolveAccCur = (accountId: unknown) =>
                    typeof accountId === "string"
                      ? allOrgAccounts.find((a) => a.id === accountId)
                        ?.currencyCode
                      : undefined;
                  const beforeRows = formatAuditStatePairs(
                    log.beforeState,
                    fallbackCurrency,
                    resolveAccCur,
                  );
                  const afterRows = [
                    ...formatAuditStatePairs(
                      log.afterState,
                      fallbackCurrency,
                      resolveAccCur,
                    ),
                    ...formatAuditStatePairs(
                      log.metadata,
                      fallbackCurrency,
                      resolveAccCur,
                    ),
                  ];

                  return (
                    <Fragment key={log.id}>
                      <tr className="hover:bg-[var(--bg-surface-subtle)]/50">
                        <td className="py-2.5 px-4 font-mono-ledger text-[12px] text-[var(--text-secondary)] whitespace-nowrap">
                          {formatDateTimeBR(log.occurredAt)}
                        </td>
                        <td className="py-2.5 px-3 text-[12px] text-[var(--text-secondary)]">
                          {resolveContextName(log.contextId)}
                        </td>
                        <td className="py-2.5 px-3">
                          <ToneBadge tone="neutral">
                            {humanizeAuditEntity(log.entityType)}
                          </ToneBadge>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-[var(--text-primary)]">
                          {humanizeAuditAction(log.action)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {(beforeRows.length > 0 || afterRows.length > 0) && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedId(isExpanded ? null : log.id)}
                              className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                            >
                              {isExpanded ? (
                                <>
                                  Ocultar
                                  <ChevronDown
                                    className="w-3.5 h-3.5"
                                    aria-hidden="true"
                                  />
                                </>
                              ) : (
                                <>
                                  Comparar
                                  <ChevronRight
                                    className="w-3.5 h-3.5"
                                    aria-hidden="true"
                                  />
                                </>
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-[var(--bg-surface-subtle)]/60">
                          <td colSpan={5} className="px-4 py-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
                              <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                                <div className="font-semibold text-[var(--text-muted)] uppercase text-[10px] tracking-[0.04em] mb-1.5">
                                  Situação anterior
                                </div>
                                {beforeRows.length === 0 ? (
                                  <span className="text-[var(--text-muted)]">
                                    Novo registro criado nesta operação
                                  </span>
                                ) : (
                                  <dl className="space-y-1">
                                    {beforeRows.map((r, idx) => (
                                      <div
                                        key={`${r.label}-${idx}`}
                                        className="flex justify-between gap-2"
                                      >
                                        <dt className="text-[var(--text-secondary)]">
                                          {r.label}:
                                        </dt>
                                        <dd className="font-medium text-[var(--text-primary)] tabular-nums">
                                          {r.value}
                                        </dd>
                                      </div>
                                    ))}
                                  </dl>
                                )}
                              </div>

                              <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                                <div className="font-semibold text-[var(--text-muted)] uppercase text-[10px] tracking-[0.04em] mb-1.5">
                                  Situação após operação
                                </div>
                                {afterRows.length === 0 ? (
                                  <span className="text-[var(--text-muted)]">
                                    Sem dados posteriores registrados
                                  </span>
                                ) : (
                                  <dl className="space-y-1">
                                    {afterRows.map((r, idx) => (
                                      <div
                                        key={`${r.label}-${idx}`}
                                        className="flex justify-between gap-2"
                                      >
                                        <dt className="text-[var(--text-secondary)]">
                                          {r.label}:
                                        </dt>
                                        <dd className="font-medium text-[var(--text-primary)] tabular-nums">
                                          {r.value}
                                        </dd>
                                      </div>
                                    ))}
                                  </dl>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-[12px]">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Anterior
          </Button>
          <span className="text-[var(--text-secondary)] tabular-nums">
            Página {page} de {totalPages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Próxima
          </Button>
        </div>
      )}
    </div>
  );
}
