import type {
  ApiErrorResponse,
  FinancialWarning,
} from "@finance/contracts";
import { formatMinor } from "@/shared/money/moneyFormatters.ts";

export interface HumanizedError {
  code?: string;
  message: string;
  fieldErrors: Record<string, string>;
}

const ERROR_MESSAGES: Record<string, string> = {
  VALIDATION_ERROR:
    "Revise os campos destacados antes de continuar.",
  UNAUTHORIZED:
    "Suas credenciais não conferem ou sua sessão foi encerrada. Entre novamente.",
  TOKEN_EXPIRED:
    "Sua sessão expirou por segurança. Entre novamente para continuar.",
  FORBIDDEN:
    "Você não possui permissão para realizar esta ação neste perfil financeiro.",
  NOT_FOUND:
    "O registro solicitado não está disponível neste ambiente ou não foi encontrado.",
  CONFLICT:
    "Já existe um cadastro com estas informações. Verifique os dados e tente novamente.",
  CONFLICTING_STATE:
    "Esta movimentação mudou de estado recentemente. Atualize os dados e tente novamente.",
  BUSINESS_RULE_VIOLATION:
    "Não foi possível concluir a operação pelas regras financeiras deste perfil.",
  INTERCONTEXT_DESCRIPTION_REQUIRED:
    "Transferências entre perfis diferentes exigem descrição ou motivo para manter o rastreamento.",
  ACCOUNT_ARCHIVED:
    "Esta conta está arquivada e não aceita novos lançamentos. Selecione uma conta ativa.",
  CONTEXT_ARCHIVED:
    "Este perfil financeiro está arquivado. Reative-o nas configurações ou escolha outro perfil.",
  IMMUTABLE_SETTLED_ENTRY:
    "Lançamentos já pagos ou recebidos não podem ser excluídos ou alterados diretamente. Utilize Desfazer pagamento (Estorno) ou Conferir saldo com o banco.",
  NEGATIVE_OR_ZERO_AMOUNT:
    "Informe um valor maior que zero para concluir esta operação.",
  CURRENCY_MISMATCH:
    "A moeda selecionada não corresponde à moeda da conta. Ajuste a moeda ou informe a conversão.",
  EXCHANGE_RATE_NOT_FOUND:
    "Não encontramos cotação automática para esta data. Informe manualmente a taxa negociada para continuar.",
  SYSTEM_CATEGORY_IMMUTABLE:
    "Esta é uma categoria padrão do sistema e não pode ser removida ou desativada.",
  OWNER_ROLE_IMMUTABLE:
    "O perfil do proprietário principal da organização não pode ser rebaixado.",
  CLOSED_CYCLE_MODIFICATION_DENIED:
    "O planejamento anual deste mês de referência já foi encerrado. Para preservar o histórico, alterações exigem permissão administrativa elevada.",
  CLOSED_CYCLE_JUSTIFICATION_REQUIRED:
    "Este mês de referência pertence a um ano já encerrado. Informe o motivo da intervenção excepcional (mínimo de 5 caracteres) para registrar na auditoria.",
  ANNUAL_CYCLE_ALREADY_EXISTS:
    "Já existe um planejamento anual cadastrado para este ano neste perfil financeiro.",
  ANNUAL_CYCLE_NOT_CLOSABLE:
    "Este planejamento anual ainda não pode ser encerrado ou já foi fechado anteriormente. Atualize os dados e tente novamente.",
  RECURRENCE_IMMUTABLE_HISTORY:
    "Ocorrências já pagas, recebidas ou canceladas não podem ser alteradas por edição em série. Edite apenas as próximas ou faça um estorno nos lançamentos.",
  COMMITMENT_ALREADY_SETTLED:
    "Este financiamento/parcelamento já foi quitado ou encerrado e não aceita novas alterações ou renegociações.",
  SIMULATION_ALREADY_PROMOTED:
    "Esta simulação já foi efetivada no planejamento oficial. Crie um novo cenário caso deseje testar outras hipóteses.",
  RESERVE_INSUFFICIENT_BALANCE:
    "Saldo insuficiente nesta reserva financeira para completar a retirada ou utilização solicitada.",
  RESERVE_NON_ZERO_BALANCE:
    "Esta reserva ainda possui saldo acumulado. Devolva o saldo restante ao Saldo Livre antes de concluí-la ou cancelá-la.",
  RESERVE_IMMUTABLE_STATE:
    "Esta reserva já foi concluída ou cancelada e não aceita novas movimentações ou alterações.",
  RESERVE_ACCOUNT_CURRENCY_MISMATCH:
    "A moeda da reserva vinculada deve ser exatamente a mesma da conta bancária selecionada.",
  RESERVE_CONTEXT_MISMATCH:
    "A conta ou lançamento selecionado não pertence ao mesmo perfil financeiro desta reserva.",
  ACCOUNT_HAS_ACTIVE_RESERVES:
    "Não é possível arquivar esta conta enquanto houver reservas financeiras ativas vinculadas a ela. Reatribua ou encerre as reservas primeiro.",
  CREDIT_CARD_BLOCKED_OR_CANCELLED:
    "Este cartão está bloqueado ou cancelado e não aceita novas compras. Desbloqueie o cartão ou selecione outro cartão ativo; faturas já existentes continuam liberadas para pagamento.",
  INVOICE_IMMUTABLE_STATE:
    "Esta fatura já foi fechada, paga ou jogada para o próximo mês e não permite alterações diretas. Para compras retroativas, reabra a fatura fechada ainda não paga ou utilize Estorno / Crédito na fatura aberta atual.",
  INVOICE_PAYMENT_EXCEEDS_DUE:
    "O valor informado para pagamento é maior do que o saldo pendente desta fatura. Ajuste o valor antes de confirmar.",
  INVOICE_ALREADY_ROLLED_OVER:
    "O saldo restante desta fatura já foi jogado para a fatura seguinte.",
  INVOICE_CANNOT_REOPEN:
    "Não é possível reabrir uma fatura que já recebeu pagamentos ou rolagem. Caso precise ajustar valores, desfaça o pagamento primeiro ou lance o ajuste na fatura aberta atual.",
  INSTALLMENT_NOT_ANTICIPATABLE:
    "Apenas parcelas futuras pertencentes a faturas ainda abertas podem ser antecipadas.",
  INDEXED_TARGET_MUST_BE_INCOME:
    "A despesa percentual só pode ser vinculada a uma receita pertencente ao mesmo perfil financeiro.",
  INDEXED_CYCLE_FORBIDDEN:
    "Não é permitido vincular uma despesa percentual a outra despesa ou formar dependência circular.",
  INDEXED_DIVERGENCE_ALREADY_RESOLVED:
    "Esta divergência pós-pagamento já foi tratada ou dispensada anteriormente.",
  CATEGORY_HAS_LINKS:
    "Esta categoria possui vínculos ativos ou históricos (ou subcategorias) e não pode ser excluída definitivamente. Você pode arquivá-la ou mesclar para outra categoria.",
  CATEGORY_MAX_DEPTH_EXCEEDED:
    "O sistema organiza categorias em no máximo 2 níveis (Categoria Principal e Subcategoria). Escolha uma categoria principal.",
  CATEGORY_NATURE_MISMATCH:
    "Categorias e subcategorias de Despesa só podem se vincular ou mesclar com itens de Despesa (e Receita com Receita).",
  CATEGORY_INACTIVE_PARENT:
    "A categoria principal está arquivada ou possui subcategorias filhas ativas que exigem confirmação em conjunto.",
  RESOURCE_HAS_LINKS:
    "Este cadastro possui movimentações ou vínculos financeiros que impedem a exclusão definitiva. Utilize a opção segura de arquivar, inativar ou estornar primeiro.",
  RESOURCE_HAS_MOVEMENTS:
    "Este cadastro possui movimentações ou vínculos financeiros que impedem esta alteração ou exclusão definitiva. Utilize a opção segura de arquivar, inativar ou estornar primeiro.",
  PAYMENT_METHOD_ACCOUNT_MISMATCH:
    "A forma de pagamento selecionada não pertence à conta bancária escolhida.",
  PAYMENT_METHOD_INACTIVE:
    "Esta forma de pagamento está inativa nesta conta e não pode ser usada em novos lançamentos.",
  PAYMENT_METHOD_IN_USE:
    "Esta forma de pagamento já foi utilizada em lançamentos ou transferências e não pode ser excluída definitivamente. Você pode inativá-la para ocultar dos próximos registros.",
  INVOICE_NOT_OPEN_FOR_EDIT:
    "Esta compra possui parcelas em fatura já fechada, paga ou com pagamento antecipado registrado e não pode ser alterada ou excluída diretamente.",
  SUBCATEGORY_MONTHLY_ENTRY_EXISTS:
    "Esta subcategoria permite apenas 1 lançamento por mês e já está ocupada neste período. Dê baixa na previsão existente, edite o lançamento do mês, ative 'Permitir vários lançamentos no mesmo mês' na subcategoria ou registre na categoria raiz Geral.",
  SUBCATEGORY_RECURRENCE_CONFLICT:
    "Já existe outra regra recorrente ativa usando esta subcategoria no mesmo período ou a frequência escolhida gera vários lançamentos no mês. Ative 'Permitir vários lançamentos no mesmo mês' na subcategoria, use a categoria raiz Geral ou escolha frequência mensal.",
  PARTIAL_REVERSAL_CANNOT_CANCEL:
    "Este lançamento ainda terá valor pago ou recebido após este estorno. Escolha 'Estornar e manter em aberto' ou estorne os demais antes.",
  PAYLOAD_TOO_LARGE:
    "O conteúdo ou arquivo enviado ultrapassa o limite máximo permitido.",
  PASSWORD_CHANGE_REQUIRED:
    "Por segurança, defina sua senha definitiva de primeiro acesso antes de continuar.",
  INVALID_RECOVERY_CODE:
    "Código pessoal de recuperação inválido, já utilizado ou incorreto. Verifique os caracteres e tente novamente.",
  RATE_LIMITED:
    "Muitas tentativas em sequência. Aguarde alguns instantes antes de tentar novamente.",
  INTERNAL_ERROR:
    "Não foi possível completar sua solicitação agora. Tente novamente em instantes.",
};

const FIELD_REASON_PT: Record<string, string> = {
  required: "Preenchimento obrigatório.",
  invalid_type: "Formato inválido neste campo.",
  too_small: "O valor informado é menor que o permitido.",
  too_big: "O valor informado ultrapassa o limite permitido.",
  invalid_string: "Verifique o texto informado neste campo.",
  invalid_date: "Informe uma data válida.",
};

const TECHNICAL_PATTERN =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:4\d{2}|5\d{2})\b|ERR_[A-Z0-9_]+|ECONNREFUSED|ENOTFOUND|TypeError|SyntaxError|ReferenceError|ZodError|stacktrace|Failed to fetch|NetworkError|JSON\.parse|UNPROCESSABLE|INTERNAL_SERVER|SQLSTATE|\b(?:PARTIALLY_SETTLED|IGNORED|BIWEEKLY_14D|SEMI_MONTHLY|CONTINUOUS_VARIABLE|FIXED_CONTRACT|ANNUAL_PERIODIC|PLANNED_RESERVE|ONLY_THIS|THIS_AND_FUTURE|ENTIRE_RULE|LIMITED_COMMITMENT|COMMITMENT_CARRYOVER|LAST_CALENDAR_DAY|LAST_BUSINESS_DAY|PREVIOUS_FRIDAY|NEXT_MONDAY|RETURN_TO_FREE|EXPENSE_UTILIZATION|INVOICE_UTILIZATION|INVOICE_PAYMENT|UNCOVERED_RESERVE_ACCOUNT|UNCOVERED_RESERVE_CONTEXT|RESERVE_REVERSAL_LINKED_ENTRY|ENTRY_REVERSAL_LINKED_RESERVE|PARTIAL_REVERSAL_CANNOT_CANCEL|RESERVE_INSUFFICIENT_BALANCE|RESERVE_NON_ZERO_BALANCE|RESERVE_IMMUTABLE_STATE|RESERVE_ACCOUNT_CURRENCY_MISMATCH|RESERVE_CONTEXT_MISMATCH|ACCOUNT_HAS_ACTIVE_RESERVES|RETURN_TO_FREE_BEFORE_CLOSE|CREDIT_CARD_BLOCKED_OR_CANCELLED|INVOICE_IMMUTABLE_STATE|INVOICE_PAYMENT_EXCEEDS_DUE|INVOICE_ALREADY_ROLLED_OVER|INVOICE_CANNOT_REOPEN|INSTALLMENT_NOT_ANTICIPATABLE|CREDIT_CARD_LIMIT_EXCEEDED|PARTIALLY_PAID|ROLLED_OVER|PURCHASE_INSTALLMENT|FX_ADJUSTMENT|ROLLOVER_PRINCIPAL|ROLLOVER_CHARGE|ANTICIPATION_DISCOUNT|CREDIT_CARRYOVER|CREDIT_CARRYOVER_TRANSFER|NEXT_OPEN|EXACT_OR_ERROR|GROSS_REVENUE|REVENUE_DEDUCTION|FINANCIAL_INCOME|OPERATIONAL_FIXED|OPERATIONAL_VARIABLE|FINANCIAL_EXPENSE|EFFECTIVE_COMPETENCE|SETTLED_ONLY|HISTORICAL_PERIOD|CONSTANT_AS_OF|BUDGET_WARNING_85|BUDGET_EXCEEDED_100|NEGATIVE_CASH_RISK|CASH_FLOW_REALIZED|CASH_FLOW_PROJECTED|REPORT_EXPORTED|COST_CENTER_CREATED|COST_CENTER_UPDATED|COST_CENTER_DELETED|PAYLOAD_TOO_LARGE|PASSWORD_CHANGE_REQUIRED|INVALID_RECOVERY_CODE|FX_RATE_MISSING|FIRST_ACCESS_PASSWORD_CHANGE|INVITATION_LINK_REQUIRED|DIRECT_CREATED|ADMIN_LINK|LOCAL_CLI|MEMBER_DIRECT_CREATED|FIRST_ACCESS_PASSWORD_COMPLETED|RECOVERY_CODES_GENERATED|RECOVERY_CODES_REGENERATED|PASSWORD_RESET_BY_RECOVERY_CODE|MEMBER_PASSWORD_RESET_LINK_ISSUED|EMERGENCY_LOCAL_RESET_LINK_ISSUED|REFRESH_TOKEN_REUSE_DETECTED|PERCENTAGE_OF_REVENUE|RECURRENCE_RULE|REVENUE_INDEXED_FORMULA|INDEXED_TARGET_MUST_BE_INCOME|INDEXED_CYCLE_FORBIDDEN|INDEXED_DIVERGENCE_ALREADY_RESOLVED|INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE|INDEXED_EXPENSE_DIVERGENCE|INDEXED_EXPENSE_ZERO_BASE|INDEXED_RECURRENCE_UPDATED|INDEXED_EXPENSE_DIVERGENCE_DETECTED|INDEXED_EXPENSE_COMPLEMENT_CREATED|INDEXED_EXPENSE_DIVERGENCE_DISMISSED|COMPLEMENT_CREATED|AUTO_RESOLVED|CATEGORY_HAS_LINKS|CATEGORY_MAX_DEPTH_EXCEEDED|CATEGORY_NATURE_MISMATCH|CATEGORY_INACTIVE_PARENT|CATEGORY_REPARENTED|CATEGORY_MERGED|CATEGORY_DELETED|CATEGORIES_REORDERED|CATEGORY_REORDERED|PRESERVE_CLOSED_AND_ARCHIVE_SOURCE|MIGRATE_ALL_WITH_OVERRIDE|MOVE_TO_TARGET_PARENT|RESOURCE_HAS_LINKS|RESOURCE_HAS_MOVEMENTS|SUBCATEGORY_MONTHLY_ENTRY_EXISTS|SUBCATEGORY_RECURRENCE_CONFLICT|RECURRENCE_ACTIVE_RECONCILED|PAYMENT_METHOD_ACCOUNT_MISMATCH|PAYMENT_METHOD_INACTIVE|PAYMENT_METHOD_IN_USE|INVOICE_NOT_OPEN_FOR_EDIT|PAYMENT_METHOD_CREATED|PAYMENT_METHOD_UPDATED|PAYMENT_METHOD_DELETED|PAYMENT_METHOD_DEFAULTS_APPLIED|ACCOUNT_DELETED|CONTEXT_DELETED|ENTRY_DELETED|ENTRY_IGNORED|ENTRY_RESTORED|RECURRENCE_RULE_DELETED|COMMITMENT_UPDATED|COMMITMENT_DELETED|CREDIT_CARD_DELETED|CREDIT_CARD_PURCHASE_UPDATED|CREDIT_CARD_PURCHASE_DELETED|RESERVE_DELETED|RESERVE_SCHEDULE_DELETED|DEBIT_CARD|BANK_TRANSFER|AUTO_DEBIT|WALLET_BALANCE)\b)/i;

/**
 * Garante que nenhum código técnico, status HTTP, stacktrace ou UUID bruto chegue ao usuário final.
 */
export function sanitizeUserMessage(
  candidate: string | undefined | null,
  fallback: string,
): string {
  if (!candidate) return fallback;
  const trimmed = candidate.trim();
  if (!trimmed || TECHNICAL_PATTERN.test(trimmed)) {
    return fallback;
  }
  // Evita mensagens totalmente em inglês vindas de validações genéricas
  if (
    /^(Invalid|Expected|Required|String must|Number must|Cannot )/i.test(
      trimmed,
    )
  ) {
    return fallback;
  }
  return trimmed;
}

export function mapFieldReason(reason: string): string {
  const normalized = reason.trim().toLowerCase();
  if (FIELD_REASON_PT[normalized]) {
    return FIELD_REASON_PT[normalized];
  }
  return sanitizeUserMessage(reason, "Verifique o valor informado neste campo.");
}

export function humanizeApiError(payload: unknown): HumanizedError {
  if (
    payload &&
    typeof payload === "object" &&
    "error" in payload &&
    payload.error &&
    typeof payload.error === "object"
  ) {
    const err = (payload as ApiErrorResponse).error;
    const errCode = err.code as string | undefined;
    const baseMessage = errCode && errCode in ERROR_MESSAGES
      ? ERROR_MESSAGES[errCode]
      : ERROR_MESSAGES.INTERNAL_ERROR;

    const fieldErrors: Record<string, string> = {};
    if (Array.isArray(err.details)) {
      for (const detail of err.details) {
        if (detail.field) {
          fieldErrors[detail.field] = mapFieldReason(detail.reason);
        }
      }
    }

    // Para códigos de regra de negócio específicos, preferimos nossa mensagem curada em PT-BR
    // (preservando contagens humanas específicas quando enviadas pelo backend)
    const allowMessageWithCounts = errCode === "VALIDATION_ERROR" ||
      errCode === "BUSINESS_RULE_VIOLATION" ||
      errCode === "CONFLICTING_STATE" ||
      errCode === "CATEGORY_HAS_LINKS" ||
      errCode === "CATEGORY_INACTIVE_PARENT" ||
      errCode === "RESOURCE_HAS_LINKS" ||
      errCode === "RESOURCE_HAS_MOVEMENTS" ||
      errCode === "SUBCATEGORY_MONTHLY_ENTRY_EXISTS" ||
      errCode === "SUBCATEGORY_RECURRENCE_CONFLICT" ||
      errCode === "PAYMENT_METHOD_IN_USE" ||
      errCode === "INVOICE_NOT_OPEN_FOR_EDIT" ||
      errCode === "IMMUTABLE_SETTLED_ENTRY" ||
      errCode === "INVOICE_IMMUTABLE_STATE" ||
      errCode === "RESERVE_NON_ZERO_BALANCE" ||
      errCode === "ACCOUNT_HAS_ACTIVE_RESERVES" ||
      errCode === "CONFLICT";
    const resolvedMessage = allowMessageWithCounts
      ? sanitizeUserMessage(err.message, baseMessage)
      : baseMessage;

    return {
      code: errCode,
      message: resolvedMessage,
      fieldErrors,
    };
  }

  return {
    message:
      "Não foi possível conectar ao serviço financeiro neste momento. Verifique sua conexão e tente novamente.",
    fieldErrors: {},
  };
}

export function humanizeUnknownError(error: unknown): HumanizedError {
  if (error instanceof AppUiError) {
    return {
      code: error.code,
      message: error.message,
      fieldErrors: error.fieldErrors,
    };
  }
  return {
    message:
      "Não foi possível concluir esta ação agora. Verifique sua conexão e tente novamente.",
    fieldErrors: {},
  };
}

export class AppUiError extends Error {
  readonly code?: string;
  readonly fieldErrors: Record<string, string>;
  readonly isAuthRequired: boolean;
  readonly isForbidden: boolean;

  constructor(
    message: string,
    options?: {
      code?: string;
      fieldErrors?: Record<string, string>;
      isAuthRequired?: boolean;
      isForbidden?: boolean;
    },
  ) {
    super(message);
    this.name = "AppUiError";
    this.code = options?.code;
    this.fieldErrors = options?.fieldErrors ?? {};
    this.isAuthRequired = options?.isAuthRequired ?? false;
    this.isForbidden = options?.isForbidden ?? false;
  }
}

export function humanizeWarningText(
  warning: FinancialWarning,
  contextName?: string,
  accountName?: string,
  formattedDeficit?: string,
): string {
  switch (warning.code) {
    case "UNCOVERED_RESERVE_ACCOUNT": {
      const target = accountName ? `da conta "${accountName}"` : "da conta vinculada";
      const deficitText = formattedDeficit ? ` (déficit de ${formattedDeficit})` : "";
      return `O saldo real ${target} ficou abaixo das reservas vinculadas${deficitText}. Os lançamentos reais continuam liberados.`;
    }
    case "UNCOVERED_RESERVE_CONTEXT": {
      const target = contextName ? `no perfil "${contextName}"` : "neste perfil";
      const deficitText = formattedDeficit ? ` de ${formattedDeficit}` : "";
      return `O saldo disponível na hora ${target} está abaixo do total acumulado em reservas (déficit${deficitText}).`;
    }
    case "FX_FALLBACK_HOLIDAY":
      return "Data sem pregão bancário — utilizando a última cotação útil disponível.";
    case "FX_RATE_MISSING": {
      const from = typeof warning.metadata?.fromCurrencyCode === "string"
        ? warning.metadata.fromCurrencyCode
        : warning.currencyCode;
      const to = typeof warning.metadata?.toCurrencyCode === "string"
        ? warning.metadata.toCurrencyCode
        : undefined;
      const refDate = typeof warning.metadata?.referenceDate === "string"
        ? warning.metadata.referenceDate
        : undefined;
      const origMinor = typeof warning.metadata?.originalAmountMinor === "number" &&
          from
        ? formatMinor(warning.metadata.originalAmountMinor, from)
        : undefined;
      if (from && to) {
        const dateSuffix = refDate
          ? ` em ${refDate.split("-").reverse().join("/")}`
          : "";
        const valText = origMinor ? ` O valor original de ${origMinor} não foi somado ao total em ${to}.` : "";
        return `Sem cotação de ${from} para ${to}${dateSuffix}.${valText} Cadastre a taxa em Moedas e Cotações.`;
      }
      return "Falta cotação cambial para converter parte dos saldos. Os valores originais foram preservados sem conversão 1:1; cadastre a taxa em Moedas e Cotações.";
    }
    case "VARIANCE_EXEDS_THRESHOLD" as FinancialWarning["code"]:
    case "VARIANCE_EXCEEDS_THRESHOLD":
      return "O valor realizado apresentou variação relevante em relação ao valor planejado original.";
    case "RECURRENCE_DEVIATION_DETECTED":
      return "Detectamos variação recorrente de pelo menos 10% nas últimas ocorrências pagas/recebidas. Revise a regra na tela de Recorrências para atualizar os próximos meses.";
    case "RESERVE_REVERSAL_LINKED_ENTRY":
      return "Movimentação da reserva desfeita (estornada). Caso queira desfazer o pagamento no extrato real, acesse o lançamento vinculado e realize o estorno por lá.";
    case "ENTRY_REVERSAL_LINKED_RESERVE":
      return sanitizeUserMessage(
        warning.message,
        "O estorno alterou apenas a conta bancária. A utilização de reserva financeira vinculada não foi desfeita automaticamente — revise-a na tela de Reservas.",
      );
    case "CREDIT_CARD_LIMIT_EXCEEDED": {
      const cardNameRaw = typeof warning.metadata?.cardName === "string"
        ? warning.metadata.cardName.trim()
        : "";
      const cardLabel = cardNameRaw ? ` "${cardNameRaw}"` : "";
      const computedDeficit = formattedDeficit ??
        (warning.deficitMinor !== undefined && warning.currencyCode
          ? formatMinor(Math.abs(warning.deficitMinor), warning.currencyCode)
          : undefined);
      const deficitText = computedDeficit ? ` em ${computedDeficit}` : "";
      return `Limite do cartão${cardLabel} excedido${deficitText}. A compra foi registrada normalmente sem bloqueio.`;
    }
    case "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE":
      return sanitizeUserMessage(
        warning.message,
        "A receita base foi alterada após o pagamento de uma despesa percentual. Confira a diferença nos alertas para lançar ajuste complementar se necessário.",
      );
    case "INDEXED_EXPENSE_ZERO_BASE":
      return sanitizeUserMessage(
        warning.message,
        "Ainda não há receita base elegível no mês de referência; a despesa percentual foi registrada com R$ 0,00 aguardando receita.",
      );
    case "INDEXED_RECURRENCE_UPDATED":
      return sanitizeUserMessage(
        warning.message,
        "As ocorrências em aberto da despesa percentual vinculada foram recalculadas automaticamente.",
      );
    default:
      return sanitizeUserMessage(
        warning.message,
        "Atenção: revise os saldos e condições desta operação.",
      );
  }
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  ORGANIZATION_REGISTERED: "Organização e ambiente inicial criados",
  USER_REGISTERED: "Cadastro de organização e conta inicial",
  USER_LOGGED_IN: "Acesso realizado na plataforma",
  LOGIN_SUCCESS: "Acesso à plataforma",
  LOGIN_FAILED: "Tentativa de acesso com credenciais inválidas",
  PASSWORD_CHANGED: "Senha de acesso alterada",
  ORGANIZATION_SWITCHED: "Alternância de organização",
  ORGANIZATION_SETTINGS_UPDATED: "Configurações da organização atualizadas",
  ORGANIZATION_UPDATED: "Configurações da organização atualizadas",
  INVITATION_CREATED: "Convite enviado a membro",
  INVITATION_ACCEPTED: "Convite aceito por membro",
  INVITATION_REVOKED: "Convite cancelado",
  MEMBER_PERMISSIONS_UPDATED: "Permissões de membro atualizadas",
  MEMBER_STATUS_UPDATED: "Situação de acesso do membro alterada",
  CONTEXT_CREATED: "Perfil financeiro criado",
  CONTEXT_UPDATED: "Perfil financeiro atualizado",
  CONTEXT_ARCHIVED: "Perfil financeiro arquivado",
  CONTEXT_RESTORED: "Perfil financeiro reativado",
  CATEGORY_CREATED: "Categoria criada",
  CATEGORY_UPDATED: "Categoria atualizada",
  CATEGORY_REPARENTED: "Hierarquia de categoria reorganizada",
  CATEGORY_MERGED: "Mesclagem e substituição de categoria concluída",
  CATEGORY_DELETED: "Categoria excluída definitivamente",
  CATEGORIES_REORDERED: "Ordem de exibição das categorias atualizada",
  CATEGORY_REORDERED: "Ordem de exibição das categorias atualizada",
  CATEGORY_ARCHIVED: "Categoria arquivada",
  CATEGORY_RESTORED: "Categoria reativada",
  ACCOUNT_CREATED: "Conta bancária cadastrada",
  ACCOUNT_UPDATED: "Dados da conta atualizados",
  ACCOUNT_ARCHIVED: "Conta bancária arquivada",
  ACCOUNT_RESTORED: "Conta bancária reativada",
  ACCOUNT_DELETED: "Conta bancária excluída definitivamente",
  PAYMENT_METHOD_CREATED: "Forma de pagamento cadastrada na conta",
  PAYMENT_METHOD_UPDATED: "Forma de pagamento da conta atualizada",
  PAYMENT_METHOD_DELETED: "Forma de pagamento excluída definitivamente",
  PAYMENT_METHOD_DEFAULTS_APPLIED:
    "Formas de pagamento padrão aplicadas à conta",
  CONTEXT_DELETED: "Perfil financeiro excluído definitivamente",
  ENTRY_CREATED: "Lançamento registrado",
  ENTRY_UPDATED: "Lançamento atualizado",
  ENTRY_SETTLED: "Pagamento ou recebimento registrado",
  ENTRY_REVERSED: "Pagamento desfeito (Estorno registrado)",
  ENTRY_CANCELLED: "Lançamento cancelado",
  ENTRY_IGNORED: "Previsão ignorada (não ocorreu)",
  ENTRY_RESTORED: "Previsão restaurada",
  ENTRY_DELETED: "Lançamento excluído definitivamente",
  ENTRY_ATTACHMENT_UPLOADED: "Comprovante anexado ao lançamento",
  TRANSFER_CREATED: "Transferência registrada",
  TRANSFER_REVERSED: "Transferência desfeita (Estorno)",
  RECONCILIATION_CONFIRMED: "Conferência de saldo com o banco confirmada",
  CUSTOM_EXCHANGE_RATE_UPSERTED: "Cotação personalizada registrada",
  EXCHANGE_RATE_CUSTOM_SAVED: "Cotação personalizada registrada",
  EXCHANGE_RATES_SYNCED: "Cotações diárias sincronizadas",
  RECURRENCE_RULE_CREATED: "Regra de recorrência criada",
  RECURRENCE_RULE_UPDATED: "Regra de recorrência atualizada",
  RECURRENCE_RULE_PAUSED: "Regra de recorrência pausada",
  RECURRENCE_RULE_RESUMED: "Regra de recorrência retomada",
  RECURRENCE_RULE_ENDED: "Regra de recorrência encerrada",
  RECURRENCE_RULE_DELETED: "Regra de recorrência excluída definitivamente",
  RECURRENCE_ACTIVE_RECONCILED:
    "Ocorrências faltantes de recorrências ativas sincronizadas",
  OCCURRENCE_EDITED_IN_SCOPE: "Ocorrência recorrente ajustada",
  OCCURRENCE_CONFIRMED_PENDING: "Ocorrência confirmada como pendente",
  RECURRENCE_DEVIATION_APPLIED: "Ajuste por diferença na recorrência aplicado",
  OPERATIONAL_WINDOW_PROMOTED: "Ocorrências promovidas ao horizonte operacional",
  ANNUAL_CYCLE_CREATED: "Planejamento anual criado",
  ANNUAL_CYCLE_CLOSED: "Fechamento do planejamento anual concluído",
  ANNUAL_CYCLE_ACTIVATED: "Novo planejamento anual ativado",
  CLOSED_CYCLE_INTERVENTION: "Alteração registrada em ano já encerrado",
  COMMITMENT_CREATED: "Financiamento ou parcelamento cadastrado",
  COMMITMENT_INSTALLMENTS_ANTICIPATED:
    "Parcelas do financiamento antecipadas",
  COMMITMENT_EARLY_PAYOFF: "Quitação antecipada do parcelamento registrada",
  COMMITMENT_RENEGOTIATED: "Financiamento / parcelamento renegociado",
  COMMITMENT_CANCELLED: "Financiamento / parcelamento cancelado",
  COMMITMENT_UPDATED: "Financiamento / parcelamento atualizado",
  COMMITMENT_DELETED: "Financiamento / parcelamento excluído definitivamente",
  SIMULATION_PROMOTED: "Simulação efetivada no planejamento oficial",
  RESERVE_CREATED: "Reserva financeira criada",
  RESERVE_UPDATED: "Reserva financeira atualizada",
  RESERVE_COMPLETED: "Reserva financeira concluída",
  RESERVE_CANCELLED: "Reserva financeira cancelada",
  RESERVE_DELETED: "Reserva financeira excluída definitivamente",
  RESERVE_SCHEDULE_DELETED: "Cronograma de reserva excluído definitivamente",
  RESERVE_CONTRIBUTION_CREATED: "Valor guardado na reserva (Aporte)",
  RESERVE_REDEEMED: "Valor retirado da reserva para o Saldo Livre (Resgate)",
  RESERVE_EXPENSE_UTILIZED: "Reserva utilizada para pagar despesa",
  RESERVE_MOVEMENT_REVERSED: "Movimento de reserva desfeito (Estorno)",
  RESERVE_SCHEDULE_CREATED: "Cronograma recorrente de reserva criado",
  RESERVE_SCHEDULE_UPDATED: "Cronograma recorrente de reserva atualizado",
  RESERVE_SCHEDULE_STATUS_UPDATED:
    "Situação do cronograma de reserva alterada",
  RESERVE_SCHEDULE_CONFIRMED: "Depósito programado na reserva confirmado",
  RESERVE_SCHEDULE_SKIPPED: "Depósito programado do mês pulado",
  CREDIT_CARD_CREATED: "Cartão de crédito cadastrado",
  CREDIT_CARD_UPDATED: "Cartão de crédito atualizado",
  CREDIT_CARD_STATUS_CHANGED: "Situação do cartão alterada",
  CREDIT_CARD_DELETED: "Cartão de crédito excluído definitivamente",
  CREDIT_CARD_PURCHASE_CREATED: "Compra no cartão registrada",
  CREDIT_CARD_PURCHASE_UPDATED: "Compra no cartão atualizada",
  CREDIT_CARD_PURCHASE_CANCELLED: "Compra no cartão cancelada",
  CREDIT_CARD_PURCHASE_DELETED: "Compra no cartão excluída definitivamente",
  CREDIT_CARD_PURCHASE_REFUNDED: "Estorno de compra no cartão registrado",
  CREDIT_CARD_INSTALLMENTS_ANTICIPATED: "Parcelas do cartão antecipadas",
  CREDIT_CARD_INVOICE_CLOSED: "Fatura de cartão fechada",
  CREDIT_CARD_INVOICE_REOPENED: "Fatura de cartão reaberta",
  CREDIT_CARD_FX_RECONCILED: "Acerto cambial da fatura aplicado",
  CREDIT_CARD_INVOICE_CREDIT_CREATED: "Crédito ou reembolso lançado na fatura",
  CREDIT_CARD_INVOICE_PAID: "Pagamento de fatura registrado",
  CREDIT_CARD_INVOICE_ROLLED_OVER: "Saldo restante jogado para a próxima fatura",
  CREDIT_CARD_PAYMENT_REVERSED: "Pagamento de fatura desfeito (Estorno)",
  INVOICE_CLOSED: "Fatura de cartão fechada",
  INVOICE_REOPENED: "Fatura de cartão reaberta",
  INVOICE_PAID: "Pagamento de fatura registrado",
  INVOICE_ROLLED_OVER: "Saldo restante jogado para a próxima fatura",
  INSTALLMENTS_ANTICIPATED: "Parcelas do cartão antecipadas",
  PURCHASE_REFUNDED: "Estorno de compra no cartão registrado",
  INVOICE_FX_RECONCILED: "Acerto cambial da fatura aplicado",
  INVOICE_PAYMENT_REVERSED: "Pagamento de fatura desfeito (Estorno)",
  COST_CENTER_CREATED: "Centro de custo cadastrado",
  COST_CENTER_UPDATED: "Centro de custo atualizado",
  COST_CENTER_DELETED: "Centro de custo excluído definitivamente",
  REPORT_EXPORTED: "Exportação de relatório executivo",
  MEMBER_DIRECT_CREATED: "Acesso direto de membro criado com senha temporária",
  FIRST_ACCESS_PASSWORD_COMPLETED:
    "Troca obrigatória de senha de 1º acesso concluída",
  RECOVERY_CODES_GENERATED: "Códigos pessoais de recuperação emitidos",
  RECOVERY_CODES_REGENERATED: "Novo lote de 6 códigos pessoais gerado",
  PASSWORD_RESET_BY_RECOVERY_CODE:
    "Senha redefinida via código pessoal de recuperação",
  MEMBER_PASSWORD_RESET_LINK_ISSUED:
    "Link temporário de redefinição emitido para membro",
  EMERGENCY_LOCAL_RESET_LINK_ISSUED:
    "Link de emergência emitido localmente no servidor",
  REFRESH_TOKEN_REUSE_DETECTED:
    "Tentativa anômala de reutilização de sessão bloqueada",
  CROSS_TENANT_ACCESS_ATTEMPT:
    "Tentativa de acesso fora da organização bloqueada",
  ANOMALOUS_RESOURCE_ACCESS:
    "Solicitação de recurso indisponível registrada",
  INDEXED_EXPENSE_DIVERGENCE_DETECTED:
    "Divergência pós-pagamento detectada em despesa percentual",
  INDEXED_EXPENSE_COMPLEMENT_CREATED:
    "Despesa complementar criada após variação na receita base",
  INDEXED_EXPENSE_DIVERGENCE_DISMISSED:
    "Alerta de divergência pós-pagamento dispensado",
};

const AUDIT_ENTITY_LABELS: Record<string, string> = {
  organization: "Organização",
  user: "Usuário",
  user_recovery_code: "Código Pessoal de Recuperação",
  indexed_expense_divergence: "Divergência de Despesa Percentual",
  organization_membership: "Membro e Permissões",
  membership: "Membro e Permissões",
  organization_invitation: "Convite",
  invitation: "Convite",
  financial_context: "Perfil Financeiro",
  category: "Categoria",
  cost_center: "Centro de Custo",
  financial_account: "Conta / Banco",
  account_payment_method: "Forma de Pagamento da Conta",
  financial_entry: "Lançamento",
  entry_attachment: "Comprovante",
  ledger_movement: "Movimentação Bancária",
  transfer: "Transferência",
  bank_reconciliation: "Conferência de Saldo",
  exchange_rate: "Cotação Cambial",
  recurrence_rule: "Regra de Recorrência",
  annual_cycle: "Planejamento Anual",
  financial_commitment: "Financiamento / Parcelamento",
  what_if_simulation: "Simulação (E se...?)",
  financial_reserve: "Reserva Financeira",
  reserve_movement: "Movimento de Reserva",
  reserve_schedule: "Cronograma de Reserva",
  credit_card: "Cartão de Crédito",
  credit_card_purchase: "Compra no Cartão",
  credit_card_invoice: "Fatura de Cartão",
  credit_card_invoice_item: "Item de Fatura",
  credit_card_payment: "Pagamento de Fatura",
  financial_report: "Relatório Financeiro",
  security_event: "Segurança",
};

export function humanizeAuditAction(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? "Operação registrada";
}

export function humanizeAuditEntity(entityType: string): string {
  return AUDIT_ENTITY_LABELS[entityType] ?? "Registro financeiro";
}
