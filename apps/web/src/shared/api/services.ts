import type {
  AcceptInvitationRequest,
  AcceptInvitationResponse,
  AccountBalanceDto,
  AccountStatementDto,
  AccountStatementQuery,
  AddSimulationAdjustmentRequest,
  AmountMode,
  AnnualBudgetItemDto,
  AnnualCycleDetailDto,
  AnnualCycleDto,
  AnnualCycleReviewDto,
  AnticipatableInstallmentsResponse,
  AnticipateCardInstallmentsRequest,
  AnticipateInstallmentsRequest,
  AnticipateInstallmentsResponse,
  ApplyDeviationSuggestionRequest,
  ArchiveAccountRequest,
  ArchiveFinancialContextRequest,
  AuditLogDto,
  AuditLogQuery,
  AuthMeResponse,
  AuthSessionResponse,
  BalancesSummaryQuery,
  BankReconciliationDto,
  CancelCardPurchaseRequest,
  CancelCommitmentRequest,
  CancelEntryRequest,
  CancelReserveRequest,
  CategoryDto,
  CategoryNature,
  ChangePasswordRequest,
  CloseInvoiceRequest,
  CloseInvoiceResponse,
  CommitmentDetailDto,
  CommitmentDirection,
  CommitmentType,
  CompleteFirstAccessPasswordRequest,
  CompleteReserveRequest,
  ConfirmCloseCycleRequest,
  ConfirmCloseCycleResponse,
  ConfirmReconciliationRequest,
  ConfirmReconciliationResponse,
  ConfirmRolloverRequest,
  ConfirmRolloverResponse,
  ConfirmScheduledContributionRequest,
  ConsolidatedBalancesSummaryQuery,
  ConsolidatedFourBalancesSummaryDto,
  ConsolidatedReportDto,
  ConsolidatedReportQuery,
  ContextFourBalancesSummaryDto,
  ContributeToReserveRequest,
  ContributeToReserveResponse,
  ConvertCurrencyRequest,
  ConvertCurrencyResponse,
  CostCenterDto,
  CreateAccountRequest,
  CreateAnnualCycleRequest,
  CreateCardPurchaseRequest,
  CreateCardPurchaseResponse,
  CreateCategoryRequest,
  CreateCommitmentRequest,
  CreateComplementFromDivergenceRequest,
  CreateComplementFromDivergenceResponse,
  CreateCostCenterRequest,
  CreateCreditCardRequest,
  CreateCustomExchangeRateRequest,
  CreateEntryRequest,
  CreateFinancialContextRequest,
  CreateInvitationRequest,
  CreateInvitationResponse,
  CreateInvoiceCreditRequest,
  CreateManualBudgetItemRequest,
  CreateRecurrenceRequest,
  CreateReserveRequest,
  CreateSimulationRequest,
  CreateTransferRequest,
  CreditCardDetailDto,
  CreditCardDto,
  CreditCardInvoiceDetailDto,
  CreditCardInvoiceItemDto,
  CreditCardInvoiceSummaryDto,
  CreditCardPurchaseDto,
  CurrencyDto,
  DashboardQuery,
  DirectCreateMemberRequest,
  DirectCreateMemberResponse,
  DismissDeviationRequest,
  DismissIndexedDivergenceRequest,
  DreClassification,
  DreDrillDownDto,
  DreDrillDownQuery,
  DreQuery,
  DreReportDto,
  EarlyPayoffCommitmentRequest,
  EditOccurrenceInScopeRequest,
  EditOccurrenceInScopeResponse,
  EndRecurrenceRequest,
  EntryAttachmentDto,
  EntryKind,
  ExchangeRateDto,
  ExecutiveDashboardDto,
  ExpenseIndexationDto,
  ExportCsvRequest,
  ExportPdfSnapshotRequest,
  FirstAccessChallengeResponse,
  FirstAccessCompleteResponse,
  IgnoredEntriesSummaryDto,
  IgnoredEntriesSummaryQuery,
  IgnoreEntryRequest,
  ImmediateSettlementInput,
  IndexedExpenseDivergenceDto,
  IssueMemberResetLinkResponse,
  ListCostCentersQuery,
  ListIndexedDivergencesQuery,
  PreviewIndexedExpenseRequest,
  PreviewIndexedExpenseResponse,
  PrintReportSnapshotDto,
  ProjectedCashFlowDto,
  ProjectedCashFlowQuery,
  RealizedCashFlowDto,
  RealizedCashFlowQuery,
  RestoreEntryRequest,
  ExchangeRateQuery,
  FinancialAccountDto,
  FinancialCommitmentDto,
  FinancialContextDto,
  FinancialEntryDto,
  FxReconciliationRequest,
  GenerateOccurrencesRequest,
  GenerateOccurrencesResponse,
  InvoiceAllocationPolicy,
  LedgerMovementDto,
  ListAccountsQuery,
  ListCardInvoicesQuery,
  ListCardPurchasesQuery,
  ListCategoriesQuery,
  ListContextsQuery,
  ListCreditCardsQuery,
  ListEntriesQuery,
  ListRecurrencesQuery,
  ListReserveMovementsQuery,
  ListReservesQuery,
  LoginRequest,
  OrganizationDto,
  OrganizationInvitationDto,
  OrganizationMemberDto,
  PaginationMeta,
  PauseRecurrenceRequest,
  PayInvoiceRequest,
  PayInvoiceResponse,
  PlannedVsActualQuery,
  PlannedVsActualRowDto,
  PlanningProjectionsDto,
  PrefillMonthActivitySummaryDto,
  PrepareClosureRequest,
  ProjectionsQuery,
  PromoteSimulationPreviewDto,
  PromoteWindowRequest,
  ReconcileRecurrencesResponse,
  ReconciliationPreviewRequest,
  ReconciliationPreviewResponse,
  RecurrenceDetailDto,
  RecurrenceEntryKind,
  RecurrenceFrequency,
  RecurrenceRuleDto,
  RedeemRecoveryCodeRequest,
  RedeemToFreeRequest,
  RedeemToFreeResponse,
  RefreshResponse,
  RefundCardPurchaseRequest,
  RefundCardPurchaseResponse,
  RecoveryCodesBatchDto,
  RecoveryCodesStatusDto,
  RegenerateRecoveryCodesRequest,
  RegisterRequest,
  RegisterResponse,
  RemainingBalanceAction,
  RenegotiateCommitmentRequest,
  ReopenInvoiceRequest,
  ReserveContributionMode,
  ReserveDto,
  ReserveMovementDto,
  ReserveScheduleDto,
  ResetPasswordRequest,
  ResolveTargetInvoiceResponse,
  ReverseCardPaymentRequest,
  ReverseCardPaymentResponse,
  ReverseEntryRequest,
  ReverseReserveMovementRequest,
  ReverseReserveMovementResponse,
  ReverseTransferRequest,
  RolloverPreviewDto,
  RolloverPreviewRequest,
  SchedulePlannedVsActualDto,
  SchedulePlannedVsActualQuery,
  ScheduledContributionItemDto,
  ScheduledContributionsQuery,
  SettleEntryRequest,
  SettleEntryResponse,
  ShortMonthPolicy,
  SimulationComparisonDto,
  SkipScheduledOccurrenceRequest,
  SwitchOrganizationRequest,
  TransferDto,
  UpdateAccountRequest,
  UpdateBudgetItemRequest,
  UpdateCategoryRequest,
  UpdateCostCenterRequest,
  UpdateCreditCardRequest,
  UpdateCreditCardStatusRequest,
  UpdateEntryRequest,
  UpdateFinancialContextRequest,
  UpdateMemberPermissionsRequest,
  UpdateMemberStatusRequest,
  UpdateOrganizationRequest,
  UpdateRecurrenceRequest,
  UpdateRecurrenceResponse,
  UpdateReserveRequest,
  UpdateReserveScheduleStatusRequest,
  UpsertReserveScheduleRequest,
  UtilizeReserveForExpenseRequest,
  UtilizeReserveForExpenseResponse,
  WeekendPolicy,
  WhatIfAdjustmentDto,
  WhatIfSimulationDto,
  YearOverYearComparisonDto,
  YoyComparisonQuery,
} from "@finance/contracts";
import type { PaymentMethodKind } from "@/shared/paymentMethods/paymentMethodPresets.ts";
import {
  apiDownloadBlob,
  apiPaginatedRequest,
  apiRequest,
  apiRequestTextDownload,
  generateIdempotencyKey,
} from "./httpClient.ts";

export const authApi = {
  register: (payload: RegisterRequest) =>
    apiRequest<RegisterResponse>("/auth/register", {
      method: "POST",
      body: payload,
      skipAuthRefresh: true,
    }),

  login: (payload: LoginRequest) =>
    apiRequest<AuthSessionResponse | FirstAccessChallengeResponse>(
      "/auth/login",
      {
        method: "POST",
        body: payload,
        skipAuthRefresh: true,
      },
    ),

  completeFirstAccessPassword: (payload: CompleteFirstAccessPasswordRequest) =>
    apiRequest<FirstAccessCompleteResponse>(
      "/auth/first-access/change-password",
      {
        method: "POST",
        body: payload,
        skipAuthRefresh: true,
      },
    ),

  refresh: () =>
    apiRequest<RefreshResponse>("/auth/refresh", {
      method: "POST",
      skipAuthRefresh: true,
    }),

  logout: (allSessions = false) =>
    apiRequest<void>("/auth/logout", {
      method: "POST",
      body: { allSessions },
      skipAuthRefresh: true,
    }),

  switchOrganization: (payload: SwitchOrganizationRequest) =>
    apiRequest<RefreshResponse>("/auth/switch-organization", {
      method: "POST",
      body: payload,
    }),

  me: () => apiRequest<AuthMeResponse>("/auth/me"),

  changePassword: (payload: ChangePasswordRequest) =>
    apiRequest<void>("/auth/password/change", {
      method: "POST",
      body: payload,
    }),

  getRecoveryCodesStatus: () =>
    apiRequest<RecoveryCodesStatusDto>("/auth/recovery-codes/status"),

  regenerateRecoveryCodes: (payload: RegenerateRecoveryCodesRequest) =>
    apiRequest<RecoveryCodesBatchDto>("/auth/recovery-codes/regenerate", {
      method: "POST",
      body: payload,
    }),

  redeemRecoveryCode: (payload: RedeemRecoveryCodeRequest) =>
    apiRequest<void>("/auth/recovery-codes/redeem", {
      method: "POST",
      body: payload,
      skipAuthRefresh: true,
    }),

  resetPassword: (payload: ResetPasswordRequest) =>
    apiRequest<void>("/auth/password/reset", {
      method: "POST",
      body: payload,
      skipAuthRefresh: true,
    }),

  acceptInvitation: (token: string, payload: AcceptInvitationRequest) =>
    apiRequest<AcceptInvitationResponse>(
      `/invitations/${encodeURIComponent(token)}/accept`,
      {
        method: "POST",
        body: payload,
        skipAuthRefresh: true,
      },
    ),
};

export const orgApi = {
  getCurrent: () => apiRequest<OrganizationDto>("/organizations/current"),

  updateCurrent: (payload: UpdateOrganizationRequest) =>
    apiRequest<OrganizationDto>("/organizations/current", {
      method: "PATCH",
      body: payload,
    }),

  listMembers: () =>
    apiRequest<OrganizationMemberDto[]>("/organizations/current/members"),

  listInvitations: () =>
    apiRequest<OrganizationInvitationDto[]>(
      "/organizations/current/invitations",
    ),

  createInvitation: (payload: CreateInvitationRequest) =>
    apiRequest<CreateInvitationResponse>(
      "/organizations/current/invitations",
      {
        method: "POST",
        body: payload,
      },
    ),

  directCreateMember: (payload: DirectCreateMemberRequest) =>
    apiRequest<DirectCreateMemberResponse>(
      "/organizations/current/members/direct",
      {
        method: "POST",
        body: payload,
      },
    ),

  issueMemberResetLink: (membershipId: string) =>
    apiRequest<IssueMemberResetLinkResponse>(
      `/organizations/current/members/${encodeURIComponent(membershipId)}/password-reset-link`,
      {
        method: "POST",
      },
    ),

  revokeInvitation: (invitationId: string) =>
    apiRequest<void>(
      `/organizations/current/invitations/${encodeURIComponent(invitationId)}`,
      { method: "DELETE" },
    ),

  updateMemberPermissions: (
    membershipId: string,
    payload: UpdateMemberPermissionsRequest,
  ) =>
    apiRequest<{ updated: boolean }>(
      `/organizations/current/members/${encodeURIComponent(membershipId)}/permissions`,
      {
        method: "PUT",
        body: payload,
      },
    ),

  updateMemberStatus: (
    membershipId: string,
    payload: UpdateMemberStatusRequest,
  ) =>
    apiRequest<{ updated: boolean }>(
      `/organizations/current/members/${encodeURIComponent(membershipId)}/status`,
      {
        method: "PATCH",
        body: payload,
      },
    ),
};

export type CategoryColorToken =
  | "slate"
  | "cobalt"
  | "teal"
  | "emerald"
  | "olive"
  | "amber"
  | "terracotta"
  | "rose"
  | "plum"
  | "graphite";

export type CategoryIconName =
  | "home"
  | "utensils"
  | "car"
  | "heart-pulse"
  | "graduation-cap"
  | "zap"
  | "gamepad-2"
  | "briefcase"
  | "shopping-bag"
  | "wallet"
  | "landmark"
  | "piggy-bank"
  | "plane"
  | "paw-print"
  | "wrench"
  | "repeat"
  | "receipt"
  | "tag"
  | "percent"
  | "shield-check";

export interface CategoryUsageBreakdownDto {
  directLinksCount: number;
  totalLinksCount: number;
  childrenCount: number;
  activeChildrenCount: number;
  closedCycleLinksCount: number;
  entriesCount: number;
  recurrencesCount: number;
  commitmentsCount: number;
  cardPurchasesCount: number;
  cardInvoiceItemsCount: number;
  budgetsCount: number;
  simulationsCount: number;
  indexedReferencesCount: number;
}

export type CategoryViewDto = CategoryDto & {
  colorToken?: CategoryColorToken | null;
  iconName?: CategoryIconName | null;
  sortOrder?: number;
  usageCounts?: CategoryUsageBreakdownDto;
  usage?: CategoryUsageBreakdownDto;
};

export function resolveCategoryUsage(
  cat: CategoryViewDto | null | undefined,
): CategoryUsageBreakdownDto | undefined {
  if (!cat) return undefined;
  return cat.usageCounts ?? cat.usage;
}

export type ListCategoriesExtendedQuery = Partial<ListCategoriesQuery> & {
  includeUsageCounts?: boolean;
  search?: string;
  dreClassification?: DreClassification;
};

export interface CreateCategoryExtendedPayload
  extends Omit<CreateCategoryRequest, "allowMultipleMonthlyEntries"> {
  colorToken?: CategoryColorToken | null;
  iconName?: CategoryIconName | null;
  sortOrder?: number;
  allowMultipleMonthlyEntries?: boolean;
}

export interface UpdateCategoryExtendedPayload extends UpdateCategoryRequest {
  nature?: CategoryNature;
  colorToken?: CategoryColorToken | null;
  iconName?: CategoryIconName | null;
  sortOrder?: number;
  allowMultipleMonthlyEntries?: boolean;
  cascadeInactive?: boolean;
  reactivateParent?: boolean;
  propagateDreToChildren?: boolean;
}

// =============================================================================
// ETAPA 10 (TASK-011): Formas de Pagamento por Conta, Autonomia Segura & Sem Descrição
// =============================================================================

export interface AccountPaymentMethodDto {
  id: string;
  organizationId: string;
  contextId: string;
  accountId: string;
  code?: string;
  name: string;
  methodKind: PaymentMethodKind;
  kind?: PaymentMethodKind;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  usageCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAccountPaymentMethodInput {
  name: string;
  methodKind: PaymentMethodKind;
  code?: string;
  isDefault?: boolean;
  sortOrder?: number;
}

export interface CreateAccountPaymentMethodRequest {
  name: string;
  methodKind: PaymentMethodKind;
  code?: string;
  isDefault?: boolean;
  sortOrder?: number;
}

export interface UpdateAccountPaymentMethodRequest {
  name?: string;
  methodKind?: PaymentMethodKind;
  isDefault?: boolean;
  isActive?: boolean;
  sortOrder?: number;
}

export type CreateAccountPayload = CreateAccountRequest & {
  paymentMethods?: CreateAccountPaymentMethodInput[];
};

export type UpdateAccountPayload = UpdateAccountRequest & {
  currencyCode?: string;
};

export type FinancialEntryViewDto = FinancialEntryDto & {
  isDescriptionAutoDerived?: boolean;
  expectedPaymentMethodId?: string | null;
  expectedPaymentMethodName?: string | null;
  lastSettledPaymentMethodId?: string | null;
  lastSettledPaymentMethodName?: string | null;
  settledPaymentMethodIds?: string[];
  categoryName?: string | null;
  subcategoryName?: string | null;
};

export type LedgerMovementViewDto = LedgerMovementDto & {
  paymentMethodId?: string | null;
  paymentMethodName?: string | null;
};

export type TransferViewDto = TransferDto & {
  sourcePaymentMethodId?: string | null;
  sourcePaymentMethodName?: string | null;
  destinationPaymentMethodId?: string | null;
  destinationPaymentMethodName?: string | null;
};

export type ImmediateSettlementExtendedInput = ImmediateSettlementInput & {
  paymentMethodId?: string | null;
};

export type CreateEntryPayload = Omit<
  CreateEntryRequest,
  "description" | "immediateSettlement"
> & {
  description?: string | null;
  expectedPaymentMethodId?: string | null;
  immediateSettlement?: ImmediateSettlementExtendedInput;
};

export type UpdateEntryPayload = Omit<UpdateEntryRequest, "description"> & {
  description?: string | null;
  entryKind?: EntryKind;
  currencyCode?: string;
  expectedPaymentMethodId?: string | null;
  autoDeriveDescription?: boolean;
};

export type ListEntriesExtendedQuery = Omit<
  Partial<ListEntriesQuery>,
  "status"
> & {
  status?: string;
  subcategoryId?: string;
  paymentMethodId?: string;
  includeIgnored?: boolean;
};

export type ClassificationPrefillState =
  | "SUBCATEGORY_OCCUPIED"
  | "OPEN_FORECAST"
  | "RECURRENCE_SUGGESTION"
  | "HISTORY_SUGGESTION"
  | "NONE";

export type PrefillEntrySnapshotDto = FinancialEntryViewDto;

export interface PrefillSuggestionDto {
  source: "RECURRENCE_RULE" | "LAST_ENTRY";
  sourceLabel: string;
  referenceYearMonth: string | null;
  suggestedAmountMinor: number;
  currencyCode: string;
  dueDate: string | null;
  expectedAccountId: string | null;
  expectedAccountName: string | null;
  expectedPaymentMethodId: string | null;
  expectedPaymentMethodName: string | null;
  costCenterId: string | null;
  notes: string | null;
  amountMode: AmountMode;
  indexation: ExpenseIndexationDto | null;
  recurrenceRuleId: string | null;
}

export interface ClassificationPrefillQuery {
  entryKind: EntryKind;
  categoryId: string;
  subcategoryId?: string | null;
  competenceMonth: string;
}

export type { PrefillMonthActivitySummaryDto };

export interface ClassificationPrefillResponse {
  state: ClassificationPrefillState;
  competenceMonth: string;
  allowMultipleMonthlyEntries?: boolean;
  monthActivitySummary?: PrefillMonthActivitySummaryDto | null;
  openPendingEntry: PrefillEntrySnapshotDto | null;
  openPendingCandidates: PrefillEntrySnapshotDto[];
  existingActiveEntry: PrefillEntrySnapshotDto | null;
  suggestion: PrefillSuggestionDto | null;
}

export type AccountStatementExtendedQuery = Partial<AccountStatementQuery> & {
  paymentMethodId?: string;
};

export type SettleEntryPayload = SettleEntryRequest & {
  paymentMethodId?: string | null;
};

export type CreateTransferPayload = CreateTransferRequest & {
  sourcePaymentMethodId?: string | null;
  destinationPaymentMethodId?: string | null;
};

export type CostCenterViewDto = CostCenterDto & {
  usageCount?: number;
};

export type UpdateCreditCardPayload = UpdateCreditCardRequest & {
  currencyCode?: string;
};

export interface UpdateCardPurchaseRequest {
  description?: string;
  originalAmountMinor?: number;
  originalCurrencyCode?: string;
  customExchangeRate?: string;
  convertedTotalAmountMinor?: number;
  installmentsCount?: number;
  customInstallmentsMinor?: number[];
  purchaseDate?: string;
  categoryId?: string;
  subcategoryId?: string | null;
  costCenterId?: string | null;
  notes?: string | null;
}

export type PayInvoicePayload = PayInvoiceRequest & {
  paymentMethodId?: string | null;
};

export type ConfirmRolloverPayload = ConfirmRolloverInput & {
  paymentMethodId?: string | null;
};

export type UpdateReservePayload = UpdateReserveRequest & {
  currencyCode?: string;
};

export type ContributeToReservePayload = ContributeToReserveInput & {
  paymentMethodId?: string | null;
  sourcePaymentMethodId?: string | null;
  destinationPaymentMethodId?: string | null;
};

export type RedeemToFreePayload = Omit<
  RedeemToFreeInput,
  "optionalTransfer"
> & {
  optionalTransfer?: NonNullable<RedeemToFreeInput["optionalTransfer"]> & {
    sourcePaymentMethodId?: string | null;
    destinationPaymentMethodId?: string | null;
  };
};

export type UtilizeReserveForExpensePayload =
  Omit<UtilizeReserveForExpenseInput, "newExpense"> & {
    paymentMethodId?: string | null;
    newExpense?: Omit<
      NonNullable<UtilizeReserveForExpenseInput["newExpense"]>,
      "description"
    > & {
      description?: string | null;
    };
  };

export type CreateRecurrencePayload = Omit<
  CreateRecurrenceRequest,
  "description"
> & {
  description?: string | null;
  expectedPaymentMethodId?: string | null;
};

export type UpdateRecurrencePayload = Omit<
  UpdateRecurrenceRequest,
  "description"
> & {
  description?: string | null;
  autoDeriveDescription?: boolean;
  entryKind?: RecurrenceEntryKind;
  currencyCode?: string;
  frequency?: RecurrenceFrequency;
  customIntervalUnit?: "DAY" | "WEEK" | "MONTH" | null;
  customIntervalValue?: number | null;
  nominalDay?: number | null;
  semiMonthlySecondDay?: number | null;
  weekday?: number | null;
  startDate?: string;
  expectedPaymentMethodId?: string | null;
};

export type EditOccurrenceScopePayload = Omit<
  EditOccurrenceInScopeRequest,
  "description"
> & {
  description?: string | null;
};

export type CreateCommitmentPayload = CreateCommitmentRequest & {
  expectedPaymentMethodId?: string | null;
};

export type FinancialCommitmentViewDto = FinancialCommitmentDto & {
  expectedPaymentMethodId?: string | null;
  expectedPaymentMethodName?: string | null;
};

export interface UpdateCommitmentRequest {
  name?: string;
  commitmentType?: CommitmentType;
  direction?: CommitmentDirection;
  currencyCode?: string;
  totalAmountMinor?: number;
  installmentsCount?: number;
  frequency?:
    | "MONTHLY"
    | "BIWEEKLY_14D"
    | "SEMI_MONTHLY"
    | "BIMONTHLY"
    | "QUARTERLY"
    | "SEMIANNUAL"
    | "ANNUAL"
    | "CUSTOM";
  customIntervalUnit?: "DAY" | "WEEK" | "MONTH" | null;
  customIntervalValue?: number | null;
  nominalDay?: number;
  shortMonthPolicy?: ShortMonthPolicy;
  weekendPolicy?: WeekendPolicy;
  startDate?: string;
  expectedAccountId?: string | null;
  expectedPaymentMethodId?: string | null;
  categoryId?: string;
  subcategoryId?: string | null;
  costCenterId?: string | null;
  customInstallmentsMinor?: number[];
  notes?: string | null;
}

export type EarlyPayoffCommitmentPayload = EarlyPayoffCommitmentRequest & {
  paymentMethodId?: string | null;
};

export interface ReorderCategoriesRequest {
  items: { categoryId: string; sortOrder: number }[];
}

export interface ReorderCategoriesResponse {
  updatedCount: number;
}

export interface ReparentCategoryRequest {
  targetParentId: string | null;
}

export interface ReparentCategoryResponse {
  category: CategoryViewDto;
  migratedCounts: Record<string, number>;
  closedCycleLinksUpdatedCount: number;
}

export interface MergeCategoryRequest {
  targetCategoryId: string;
  afterMergeAction: "ARCHIVE" | "DELETE";
  closedCyclesPolicy?:
    | "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE"
    | "MIGRATE_ALL_WITH_OVERRIDE";
  closedCycleOverrideReason?: string;
  childSubcategoriesPolicy?: "MOVE_TO_TARGET_PARENT";
}

export interface MergeCategoryResponse {
  mergedIntoCategoryId: string;
  sourceOutcome: "ARCHIVED" | "DELETED";
  preservedClosedCycleLinksCount: number;
  migratedCounts: Record<string, number>;
}

export const contextsApi = {
  list: (query?: Partial<ListContextsQuery>) =>
    apiRequest<FinancialContextDto[]>("/contexts", { query }),

  create: (payload: CreateFinancialContextRequest) =>
    apiRequest<FinancialContextDto>("/contexts", {
      method: "POST",
      body: payload,
    }),

  update: (contextId: string, payload: UpdateFinancialContextRequest) =>
    apiRequest<FinancialContextDto>(
      `/contexts/${encodeURIComponent(contextId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  archive: (contextId: string, payload: ArchiveFinancialContextRequest) =>
    apiRequest<FinancialContextDto>(
      `/contexts/${encodeURIComponent(contextId)}/archive`,
      {
        method: "POST",
        body: payload,
      },
    ),

  delete: (contextId: string) =>
    apiRequest<void>(`/contexts/${encodeURIComponent(contextId)}`, {
      method: "DELETE",
    }),

  listCategories: (
    contextId: string,
    query?: ListCategoriesExtendedQuery,
  ) =>
    apiRequest<CategoryViewDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/categories`,
      { query },
    ),

  createCategory: (contextId: string, payload: CreateCategoryExtendedPayload) =>
    apiRequest<CategoryViewDto>(
      `/contexts/${encodeURIComponent(contextId)}/categories`,
      {
        method: "POST",
        body: payload,
      },
    ),

  updateCategory: (
    contextId: string,
    categoryId: string,
    payload: UpdateCategoryExtendedPayload,
  ) =>
    apiRequest<CategoryViewDto>(
      `/contexts/${encodeURIComponent(contextId)}/categories/${encodeURIComponent(categoryId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  reorderCategories: (
    contextId: string,
    payload: ReorderCategoriesRequest,
  ) =>
    apiRequest<ReorderCategoriesResponse>(
      `/contexts/${encodeURIComponent(contextId)}/categories/reorder`,
      {
        method: "PUT",
        body: payload,
      },
    ),

  reparentCategory: (
    contextId: string,
    categoryId: string,
    payload: ReparentCategoryRequest,
  ) =>
    apiRequest<ReparentCategoryResponse>(
      `/contexts/${encodeURIComponent(contextId)}/categories/${encodeURIComponent(categoryId)}/reparent`,
      {
        method: "POST",
        body: payload,
      },
    ),

  mergeCategory: (
    contextId: string,
    categoryId: string,
    payload: MergeCategoryRequest,
  ) =>
    apiRequest<MergeCategoryResponse>(
      `/contexts/${encodeURIComponent(contextId)}/categories/${encodeURIComponent(categoryId)}/merge`,
      {
        method: "POST",
        body: payload,
      },
    ),

  deleteCategory: (contextId: string, categoryId: string) =>
    apiRequest<void>(
      `/contexts/${encodeURIComponent(contextId)}/categories/${encodeURIComponent(categoryId)}`,
      {
        method: "DELETE",
      },
    ),
};

export const paymentMethodsApi = {
  list: (accountId: string, query?: { includeInactive?: boolean }) =>
    apiRequest<AccountPaymentMethodDto[]>(
      `/accounts/${encodeURIComponent(accountId)}/payment-methods`,
      { query },
    ),

  create: (accountId: string, payload: CreateAccountPaymentMethodRequest) =>
    apiRequest<AccountPaymentMethodDto>(
      `/accounts/${encodeURIComponent(accountId)}/payment-methods`,
      {
        method: "POST",
        body: payload,
      },
    ),

  applyDefaults: async (accountId: string) => {
    const res = await apiRequest<
      | { createdCount?: number; items: AccountPaymentMethodDto[] }
      | AccountPaymentMethodDto[]
    >(`/accounts/${encodeURIComponent(accountId)}/payment-methods/apply-defaults`, {
      method: "POST",
    });
    const normalized = Array.isArray(res.data)
      ? res.data
      : res.data?.items ?? [];
    return { ...res, data: normalized };
  },

  update: (
    paymentMethodId: string,
    payload: UpdateAccountPaymentMethodRequest,
  ) =>
    apiRequest<AccountPaymentMethodDto>(
      `/payment-methods/${encodeURIComponent(paymentMethodId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  delete: (paymentMethodId: string) =>
    apiRequest<void>(`/payment-methods/${encodeURIComponent(paymentMethodId)}`, {
      method: "DELETE",
    }),
};

export const ledgerApi = {
  listAccounts: (contextId: string, query?: Partial<ListAccountsQuery>) =>
    apiRequest<FinancialAccountDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/accounts`,
      { query },
    ),

  createAccount: (contextId: string, payload: CreateAccountPayload) =>
    apiRequest<FinancialAccountDto>(
      `/contexts/${encodeURIComponent(contextId)}/accounts`,
      {
        method: "POST",
        body: payload,
      },
    ),

  getAccount: (accountId: string) =>
    apiRequest<FinancialAccountDto>(
      `/accounts/${encodeURIComponent(accountId)}`,
    ),

  updateAccount: (accountId: string, payload: UpdateAccountPayload) =>
    apiRequest<FinancialAccountDto>(
      `/accounts/${encodeURIComponent(accountId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  archiveAccount: (accountId: string, payload: ArchiveAccountRequest) =>
    apiRequest<FinancialAccountDto>(
      `/accounts/${encodeURIComponent(accountId)}/archive`,
      {
        method: "POST",
        body: payload,
      },
    ),

  deleteAccount: (accountId: string) =>
    apiRequest<void>(`/accounts/${encodeURIComponent(accountId)}`, {
      method: "DELETE",
    }),

  getAccountBalance: (accountId: string, asOfDate?: string) =>
    apiRequest<AccountBalanceDto>(
      `/accounts/${encodeURIComponent(accountId)}/balance`,
      { query: { asOfDate } },
    ),

  getAccountStatement: (
    accountId: string,
    query?: AccountStatementExtendedQuery,
  ) =>
    apiRequest<AccountStatementDto & { pagination?: PaginationMeta }>(
      `/accounts/${encodeURIComponent(accountId)}/statement`,
      { query },
    ),

  listEntries: (contextId: string, query?: ListEntriesExtendedQuery) =>
    apiPaginatedRequest<FinancialEntryViewDto>(
      `/contexts/${encodeURIComponent(contextId)}/entries`,
      { query },
    ),

  getClassificationPrefill: (
    contextId: string,
    query: ClassificationPrefillQuery,
  ) =>
    apiRequest<ClassificationPrefillResponse>(
      `/contexts/${encodeURIComponent(contextId)}/entries/classification-prefill`,
      { query: { ...query } },
    ),

  createEntry: (contextId: string, payload: CreateEntryPayload) =>
    apiRequest<FinancialEntryViewDto>(
      `/contexts/${encodeURIComponent(contextId)}/entries`,
      {
        method: "POST",
        body: payload,
      },
    ),

  updateEntry: (entryId: string, payload: UpdateEntryPayload) =>
    apiRequest<FinancialEntryViewDto>(
      `/entries/${encodeURIComponent(entryId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  deleteEntry: (entryId: string, closedCycleOverrideReason?: string) =>
    apiRequest<void>(`/entries/${encodeURIComponent(entryId)}`, {
      method: "DELETE",
      query: closedCycleOverrideReason
        ? { closedCycleOverrideReason }
        : undefined,
    }),

  settleEntry: (entryId: string, payload: SettleEntryPayload) =>
    apiRequest<SettleEntryResponse>(
      `/entries/${encodeURIComponent(entryId)}/settle`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  reverseEntry: (
    entryId: string,
    payload: ReverseEntryRequest,
    idempotencyKey?: string,
  ) =>
    apiRequest<{
      entry: FinancialEntryDto;
      reversalMovement: LedgerMovementDto;
    }>(
      `/entries/${encodeURIComponent(entryId)}/reverse`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: idempotencyKey ?? generateIdempotencyKey(),
      },
    ),

  cancelEntry: (entryId: string, payload: CancelEntryRequest) =>
    apiRequest<FinancialEntryDto>(
      `/entries/${encodeURIComponent(entryId)}/cancel`,
      {
        method: "POST",
        body: payload,
      },
    ),

  ignoreEntry: (
    entryId: string,
    payload: IgnoreEntryRequest = {},
    idempotencyKey?: string,
  ) =>
    apiRequest<FinancialEntryViewDto>(
      `/entries/${encodeURIComponent(entryId)}/ignore`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: idempotencyKey ?? generateIdempotencyKey(),
      },
    ),

  restoreEntry: (
    entryId: string,
    payload: RestoreEntryRequest = {},
    idempotencyKey?: string,
  ) =>
    apiRequest<FinancialEntryViewDto>(
      `/entries/${encodeURIComponent(entryId)}/restore`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: idempotencyKey ?? generateIdempotencyKey(),
      },
    ),

  getIgnoredSummary: (
    contextId: string,
    query?: Partial<IgnoredEntriesSummaryQuery>,
  ) =>
    apiRequest<IgnoredEntriesSummaryDto>(
      `/contexts/${encodeURIComponent(contextId)}/entries/ignored-summary`,
      { query },
    ),

  listAttachments: (entryId: string) =>
    apiRequest<EntryAttachmentDto[]>(
      `/entries/${encodeURIComponent(entryId)}/attachments`,
    ),

  uploadAttachment: (entryId: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiRequest<EntryAttachmentDto>(
      `/entries/${encodeURIComponent(entryId)}/attachments`,
      {
        method: "POST",
        body: form,
        isMultipart: true,
      },
    );
  },

  downloadAttachment: (attachmentId: string) =>
    apiDownloadBlob(`/attachments/${encodeURIComponent(attachmentId)}`),

  getPlannedVsActual: (contextId: string, query: PlannedVsActualQuery) =>
    apiRequest<PlannedVsActualRowDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/reports/planned-vs-actual`,
      { query },
    ),

  createTransfer: (payload: CreateTransferPayload) =>
    apiRequest<{ transfer: TransferViewDto; movements: LedgerMovementViewDto[] }>(
      "/transfers",
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  reverseTransfer: (transferId: string, payload: ReverseTransferRequest) =>
    apiRequest<{
      transfer: TransferDto;
      reversalMovements: LedgerMovementDto[];
    }>(
      `/transfers/${encodeURIComponent(transferId)}/reverse`,
      {
        method: "POST",
        body: payload,
      },
    ),

  previewReconciliation: (
    accountId: string,
    payload: ReconciliationPreviewRequest,
  ) =>
    apiRequest<ReconciliationPreviewResponse>(
      `/accounts/${encodeURIComponent(accountId)}/reconciliations/preview`,
      {
        method: "POST",
        body: payload,
      },
    ),

  confirmReconciliation: (
    accountId: string,
    payload: ConfirmReconciliationRequest,
  ) =>
    apiRequest<ConfirmReconciliationResponse>(
      `/accounts/${encodeURIComponent(accountId)}/reconciliations`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  listReconciliations: (
    accountId: string,
    query?: { page?: number; pageSize?: number },
  ) =>
    apiPaginatedRequest<BankReconciliationDto>(
      `/accounts/${encodeURIComponent(accountId)}/reconciliations`,
      { query },
    ),
};

export async function fetchAllEntriesPages(
  contextId: string,
  query: Omit<ListEntriesExtendedQuery, "page" | "pageSize"> = {},
): Promise<FinancialEntryViewDto[]> {
  const pageSize = 100;
  const first = await ledgerApi.listEntries(contextId, {
    ...query,
    page: 1,
    pageSize,
  });
  const items = Array.isArray(first?.data) ? [...first.data] : [];
  const totalPages = Math.max(1, first?.pagination?.totalPages ?? 1);
  for (let p = 2; p <= totalPages; p++) {
    const next = await ledgerApi.listEntries(contextId, {
      ...query,
      page: p,
      pageSize,
    });
    if (Array.isArray(next?.data)) {
      items.push(...next.data);
    }
  }
  return items;
}

export const currencyApi = {
  listCurrencies: () => apiRequest<CurrencyDto[]>("/currencies"),

  getExchangeRate: (query: ExchangeRateQuery) =>
    apiRequest<ExchangeRateDto>("/exchange-rates", { query }),

  createCustomRate: (payload: CreateCustomExchangeRateRequest) =>
    apiRequest<ExchangeRateDto>("/exchange-rates/custom", {
      method: "POST",
      body: payload,
    }),

  convert: (payload: ConvertCurrencyRequest) =>
    apiRequest<ConvertCurrencyResponse>("/currencies/convert", {
      method: "POST",
      body: payload,
    }),

  syncRates: () =>
    apiRequest<{ syncedCount: number; targetDate: string }>(
      "/exchange-rates/sync",
      {
        method: "POST",
      },
    ),
};

export const auditApi = {
  list: (query?: Partial<AuditLogQuery>) =>
    apiPaginatedRequest<AuditLogDto>("/audit-logs", { query }),
};

export const planningApi = {
  // Recorrências e ocorrências
  listRecurrences: (
    contextId: string,
    query?: Partial<ListRecurrencesQuery>,
  ) =>
    apiRequest<RecurrenceRuleDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/recurrences`,
      { query },
    ),

  createRecurrence: (contextId: string, payload: CreateRecurrencePayload) =>
    apiRequest<RecurrenceRuleDto>(
      `/contexts/${encodeURIComponent(contextId)}/recurrences`,
      {
        method: "POST",
        body: payload,
      },
    ),

  getRecurrenceDetail: (ruleId: string) =>
    apiRequest<RecurrenceDetailDto>(
      `/recurrences/${encodeURIComponent(ruleId)}`,
    ),

  updateRecurrence: (ruleId: string, payload: UpdateRecurrencePayload) =>
    apiRequest<UpdateRecurrenceResponse>(
      `/recurrences/${encodeURIComponent(ruleId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  reconcileRecurrences: (contextId: string) =>
    apiRequest<ReconcileRecurrencesResponse>(
      `/contexts/${encodeURIComponent(contextId)}/recurrences/reconcile`,
      {
        method: "POST",
      },
    ),

  deleteRecurrence: (ruleId: string, closedCycleOverrideReason?: string) =>
    apiRequest<{
      deletedRecurrenceId?: string;
      deletedOpenEntriesCount?: number;
    } | void>(`/recurrences/${encodeURIComponent(ruleId)}`, {
      method: "DELETE",
      query: closedCycleOverrideReason
        ? { closedCycleOverrideReason }
        : undefined,
    }),

  pauseRecurrence: (
    ruleId: string,
    payload: Partial<PauseRecurrenceRequest> = {},
  ) =>
    apiRequest<RecurrenceRuleDto>(
      `/recurrences/${encodeURIComponent(ruleId)}/pause`,
      {
        method: "POST",
        body: payload,
      },
    ),

  resumeRecurrence: (ruleId: string) =>
    apiRequest<RecurrenceRuleDto>(
      `/recurrences/${encodeURIComponent(ruleId)}/resume`,
      {
        method: "POST",
      },
    ),

  endRecurrence: (ruleId: string, payload: EndRecurrenceRequest) =>
    apiRequest<RecurrenceRuleDto>(
      `/recurrences/${encodeURIComponent(ruleId)}/end`,
      {
        method: "POST",
        body: payload,
      },
    ),

  generateOccurrences: (
    ruleId: string,
    payload: GenerateOccurrencesRequest = {},
  ) =>
    apiRequest<GenerateOccurrencesResponse>(
      `/recurrences/${encodeURIComponent(ruleId)}/generate`,
      {
        method: "POST",
        body: payload,
      },
    ),

  editOccurrenceInScope: (
    entryId: string,
    payload: EditOccurrenceScopePayload,
  ) =>
    apiRequest<EditOccurrenceInScopeResponse>(
      `/recurrences/occurrences/${encodeURIComponent(entryId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  applyDeviationSuggestion: (
    ruleId: string,
    payload: ApplyDeviationSuggestionRequest,
  ) =>
    apiRequest<{
      rule: RecurrenceRuleDto;
      updatedCount: number;
      skippedManualOverridesCount: number;
    }>(`/recurrences/${encodeURIComponent(ruleId)}/apply-deviation-suggestion`, {
      method: "POST",
      body: payload,
    }),

  dismissDeviation: (ruleId: string, payload: DismissDeviationRequest) =>
    apiRequest<RecurrenceRuleDto>(
      `/recurrences/${encodeURIComponent(ruleId)}/dismiss-deviation`,
      {
        method: "POST",
        body: payload,
      },
    ),

  promoteOperationalWindow: (
    contextId: string,
    payload: PromoteWindowRequest = {},
  ) =>
    apiRequest<{ promotedCount: number; windowEnd: string }>(
      `/contexts/${encodeURIComponent(contextId)}/planning/promote-window`,
      {
        method: "POST",
        body: payload,
      },
    ),

  confirmOccurrencePending: (entryId: string) =>
    apiRequest<{ entryId: string; status: "PENDING" }>(
      `/planning/occurrences/${encodeURIComponent(entryId)}/confirm-pending`,
      {
        method: "POST",
      },
    ),

  // Ciclos anuais e fechamento guiado
  listAnnualCycles: (contextId: string) =>
    apiRequest<AnnualCycleDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/annual-cycles`,
    ),

  createAnnualCycle: (
    contextId: string,
    payload: CreateAnnualCycleRequest,
  ) =>
    apiRequest<AnnualCycleDto>(
      `/contexts/${encodeURIComponent(contextId)}/annual-cycles`,
      {
        method: "POST",
        body: payload,
      },
    ),

  getAnnualCycleDetail: (contextId: string, year: number) =>
    apiRequest<AnnualCycleDetailDto>(
      `/contexts/${encodeURIComponent(contextId)}/annual-cycles/${year}`,
    ),

  prepareClosure: (
    contextId: string,
    year: number,
    payload: Partial<PrepareClosureRequest> = {},
  ) =>
    apiRequest<AnnualCycleReviewDto>(
      `/contexts/${encodeURIComponent(contextId)}/annual-cycles/${year}/prepare-closure`,
      {
        method: "POST",
        body: payload,
      },
    ),

  getClosureReview: (contextId: string, year: number) =>
    apiRequest<AnnualCycleReviewDto>(
      `/contexts/${encodeURIComponent(contextId)}/annual-cycles/${year}/closure-review`,
    ),

  updateBudgetItem: (
    contextId: string,
    year: number,
    itemId: string,
    payload: UpdateBudgetItemRequest,
  ) =>
    apiRequest<AnnualBudgetItemDto>(
      `/contexts/${encodeURIComponent(contextId)}/annual-cycles/${year}/closure-review/items/${encodeURIComponent(itemId)}`,
      {
        method: "PUT",
        body: payload,
      },
    ),

  acceptAllBudgetItems: (contextId: string, year: number) =>
    apiRequest<{ acceptedCount: number }>(
      `/contexts/${encodeURIComponent(contextId)}/annual-cycles/${year}/closure-review/accept-all`,
      {
        method: "POST",
      },
    ),

  createManualBudgetItem: (
    contextId: string,
    year: number,
    payload: CreateManualBudgetItemRequest,
  ) =>
    apiRequest<AnnualBudgetItemDto>(
      `/contexts/${encodeURIComponent(contextId)}/annual-cycles/${year}/closure-review/items`,
      {
        method: "POST",
        body: payload,
      },
    ),

  deleteBudgetItem: (contextId: string, year: number, itemId: string) =>
    apiRequest<void>(
      `/contexts/${encodeURIComponent(contextId)}/annual-cycles/${year}/closure-review/items/${encodeURIComponent(itemId)}`,
      {
        method: "DELETE",
      },
    ),

  confirmCloseCycle: (
    contextId: string,
    year: number,
    payload: ConfirmCloseCycleRequest = { openObligationsPolicy: "KEEP_OPEN" },
  ) =>
    apiRequest<ConfirmCloseCycleResponse>(
      `/contexts/${encodeURIComponent(contextId)}/annual-cycles/${year}/confirm-close`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  // Compromissos limitados
  listCommitments: (contextId: string, status?: string) =>
    apiRequest<FinancialCommitmentViewDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/commitments`,
      { query: { status } },
    ),

  createCommitment: (contextId: string, payload: CreateCommitmentPayload) =>
    apiRequest<CommitmentDetailDto>(
      `/contexts/${encodeURIComponent(contextId)}/commitments`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  getCommitmentDetail: (commitmentId: string) =>
    apiRequest<CommitmentDetailDto>(
      `/commitments/${encodeURIComponent(commitmentId)}`,
    ),

  updateCommitment: (
    commitmentId: string,
    payload: UpdateCommitmentRequest,
  ) =>
    apiRequest<CommitmentDetailDto>(
      `/commitments/${encodeURIComponent(commitmentId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  deleteCommitment: (
    commitmentId: string,
    closedCycleOverrideReason?: string,
  ) =>
    apiRequest<void>(`/commitments/${encodeURIComponent(commitmentId)}`, {
      method: "DELETE",
      query: closedCycleOverrideReason
        ? { closedCycleOverrideReason }
        : undefined,
    }),

  anticipateInstallments: (
    commitmentId: string,
    payload: AnticipateInstallmentsRequest,
  ) =>
    apiRequest<CommitmentDetailDto>(
      `/commitments/${encodeURIComponent(commitmentId)}/anticipate-installments`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  earlyPayoffCommitment: (
    commitmentId: string,
    payload: EarlyPayoffCommitmentPayload,
  ) =>
    apiRequest<CommitmentDetailDto>(
      `/commitments/${encodeURIComponent(commitmentId)}/early-payoff`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  renegotiateCommitment: (
    commitmentId: string,
    payload: RenegotiateCommitmentRequest,
  ) =>
    apiRequest<CommitmentDetailDto>(
      `/commitments/${encodeURIComponent(commitmentId)}/renegotiate`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  cancelCommitment: (
    commitmentId: string,
    payload: CancelCommitmentRequest,
  ) =>
    apiRequest<CommitmentDetailDto>(
      `/commitments/${encodeURIComponent(commitmentId)}/cancel`,
      {
        method: "POST",
        body: payload,
      },
    ),

  // Projeções e simulador What-If
  getProjections: (contextId: string, query: ProjectionsQuery) =>
    apiRequest<PlanningProjectionsDto>(
      `/contexts/${encodeURIComponent(contextId)}/planning/projections`,
      { query },
    ),

  listSimulations: (contextId: string) =>
    apiRequest<WhatIfSimulationDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/simulations`,
    ),

  createSimulation: (contextId: string, payload: CreateSimulationRequest) =>
    apiRequest<WhatIfSimulationDto>(
      `/contexts/${encodeURIComponent(contextId)}/simulations`,
      {
        method: "POST",
        body: payload,
      },
    ),

  getSimulationComparison: (
    simulationId: string,
    query?: Partial<ProjectionsQuery>,
  ) =>
    apiRequest<SimulationComparisonDto>(
      `/simulations/${encodeURIComponent(simulationId)}`,
      { query },
    ),

  addSimulationAdjustment: (
    simulationId: string,
    payload: AddSimulationAdjustmentRequest,
  ) =>
    apiRequest<WhatIfAdjustmentDto>(
      `/simulations/${encodeURIComponent(simulationId)}/adjustments`,
      {
        method: "POST",
        body: payload,
      },
    ),

  deleteSimulationAdjustment: (simulationId: string, adjustmentId: string) =>
    apiRequest<void>(
      `/simulations/${encodeURIComponent(simulationId)}/adjustments/${encodeURIComponent(adjustmentId)}`,
      {
        method: "DELETE",
      },
    ),

  previewPromoteSimulation: (simulationId: string) =>
    apiRequest<PromoteSimulationPreviewDto>(
      `/simulations/${encodeURIComponent(simulationId)}/promote-preview`,
      {
        method: "POST",
      },
    ),

  promoteSimulation: (simulationId: string) =>
    apiRequest<WhatIfSimulationDto>(
      `/simulations/${encodeURIComponent(simulationId)}/promote`,
      {
        method: "POST",
        body: { confirm: true },
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  deleteSimulation: (simulationId: string) =>
    apiRequest<void>(`/simulations/${encodeURIComponent(simulationId)}`, {
      method: "DELETE",
    }),
};

// =============================================================================
// ETAPA 4: Reservas Financeiras, Saldo Livre & Resumo de Quatro Saldos
// =============================================================================

export type CreateReserveInput = Omit<
  CreateReserveRequest,
  "initialContribution"
> & {
  initialContribution?: Omit<
    NonNullable<CreateReserveRequest["initialContribution"]>,
    "isCustomRate"
  > & { isCustomRate?: boolean };
};

export type CompleteReserveInput = Omit<
  CompleteReserveRequest,
  "remainingBalanceAction"
> & {
  remainingBalanceAction?: RemainingBalanceAction;
};

export type CancelReserveInput = Omit<
  CancelReserveRequest,
  "remainingBalanceAction"
> & {
  remainingBalanceAction?: RemainingBalanceAction;
};

export type ContributeToReserveInput = Omit<
  ContributeToReserveRequest,
  "isCustomRate"
> & {
  isCustomRate?: boolean;
};

export type RedeemToFreeInput = Omit<
  RedeemToFreeRequest,
  "optionalTransfer"
> & {
  optionalTransfer?: Omit<
    NonNullable<RedeemToFreeRequest["optionalTransfer"]>,
    "isCustomRate"
  > & { isCustomRate?: boolean };
};

export type UtilizeReserveForExpenseInput = Omit<
  UtilizeReserveForExpenseRequest,
  "mode"
> & {
  mode?: "FINAL" | "PARTIAL";
};

export type ReverseReserveMovementInput = Omit<
  ReverseReserveMovementRequest,
  "alsoReverseLinkedEntry" | "alsoReverseTransfer"
> & {
  alsoReverseLinkedEntry?: boolean;
  alsoReverseTransfer?: boolean;
};

export type UpsertReserveScheduleInput = Omit<
  UpsertReserveScheduleRequest,
  "shortMonthPolicy" | "weekendPolicy" | "defaultContributionMode"
> & {
  shortMonthPolicy?: ShortMonthPolicy;
  weekendPolicy?: WeekendPolicy;
  defaultContributionMode?: ReserveContributionMode;
};

export const balancesSummaryApi = {
  getContextSummary: (
    contextId: string,
    query?: Partial<BalancesSummaryQuery>,
  ) =>
    apiRequest<ContextFourBalancesSummaryDto>(
      `/contexts/${encodeURIComponent(contextId)}/balances-summary`,
      { query },
    ),

  getConsolidatedSummary: (query?: Partial<ConsolidatedBalancesSummaryQuery>) =>
    apiRequest<ConsolidatedFourBalancesSummaryDto>(
      "/contexts/consolidated/balances-summary",
      { query },
    ),
};

export const reservesApi = {
  list: (contextId: string, query?: Partial<ListReservesQuery>) =>
    apiRequest<ReserveDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/reserves`,
      { query },
    ),

  getById: (reserveId: string) =>
    apiRequest<ReserveDto>(`/reserves/${encodeURIComponent(reserveId)}`),

  create: (contextId: string, payload: CreateReserveInput) =>
    apiRequest<ReserveDto>(
      `/contexts/${encodeURIComponent(contextId)}/reserves`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  update: (reserveId: string, payload: UpdateReservePayload) =>
    apiRequest<ReserveDto>(`/reserves/${encodeURIComponent(reserveId)}`, {
      method: "PATCH",
      body: payload,
    }),

  deleteReserve: (reserveId: string) =>
    apiRequest<void>(`/reserves/${encodeURIComponent(reserveId)}`, {
      method: "DELETE",
    }),

  deleteSchedule: (reserveId: string) =>
    apiRequest<void>(`/reserves/${encodeURIComponent(reserveId)}/schedule`, {
      method: "DELETE",
    }),

  complete: (reserveId: string, payload: CompleteReserveInput) =>
    apiRequest<ReserveDto>(
      `/reserves/${encodeURIComponent(reserveId)}/complete`,
      {
        method: "POST",
        body: payload,
      },
    ),

  cancel: (reserveId: string, payload: CancelReserveInput) =>
    apiRequest<ReserveDto>(
      `/reserves/${encodeURIComponent(reserveId)}/cancel`,
      {
        method: "POST",
        body: payload,
      },
    ),

  listMovements: (
    reserveId: string,
    query?: Partial<ListReserveMovementsQuery>,
  ) =>
    apiPaginatedRequest<ReserveMovementDto>(
      `/reserves/${encodeURIComponent(reserveId)}/movements`,
      { query },
    ),

  contribute: (reserveId: string, payload: ContributeToReservePayload) =>
    apiRequest<ContributeToReserveResponse>(
      `/reserves/${encodeURIComponent(reserveId)}/contribute`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  redeemToFree: (reserveId: string, payload: RedeemToFreePayload) =>
    apiRequest<RedeemToFreeResponse>(
      `/reserves/${encodeURIComponent(reserveId)}/redeem`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  utilizeForExpense: (
    reserveId: string,
    payload: UtilizeReserveForExpensePayload,
  ) =>
    apiRequest<UtilizeReserveForExpenseResponse>(
      `/reserves/${encodeURIComponent(reserveId)}/utilize-expense`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  reverseMovement: (
    reserveId: string,
    movementId: string,
    payload: ReverseReserveMovementInput,
  ) =>
    apiRequest<ReverseReserveMovementResponse>(
      `/reserves/${encodeURIComponent(reserveId)}/movements/${encodeURIComponent(movementId)}/reverse`,
      {
        method: "POST",
        body: payload,
      },
    ),

  upsertSchedule: (reserveId: string, payload: UpsertReserveScheduleInput) =>
    apiRequest<ReserveScheduleDto>(
      `/reserves/${encodeURIComponent(reserveId)}/schedule`,
      {
        method: "PUT",
        body: payload,
      },
    ),

  updateScheduleStatus: (
    reserveId: string,
    payload: UpdateReserveScheduleStatusRequest,
  ) =>
    apiRequest<ReserveScheduleDto>(
      `/reserves/${encodeURIComponent(reserveId)}/schedule/status`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  listScheduledContributions: (
    contextId: string,
    query?: Partial<ScheduledContributionsQuery>,
  ) =>
    apiRequest<ScheduledContributionItemDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/reserves/scheduled-contributions`,
      { query },
    ),

  confirmScheduledContribution: (
    reserveId: string,
    payload: ConfirmScheduledContributionRequest,
  ) =>
    apiRequest<ContributeToReserveResponse>(
      `/reserves/${encodeURIComponent(reserveId)}/schedule/confirm`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  skipScheduledOccurrence: (
    reserveId: string,
    payload: SkipScheduledOccurrenceRequest,
  ) =>
    apiRequest<ReserveScheduleDto>(
      `/reserves/${encodeURIComponent(reserveId)}/schedule/skip`,
      {
        method: "POST",
        body: payload,
      },
    ),

  getPlannedVsActual: (
    reserveId: string,
    query?: Partial<SchedulePlannedVsActualQuery>,
  ) =>
    apiRequest<SchedulePlannedVsActualDto>(
      `/reserves/${encodeURIComponent(reserveId)}/schedule/planned-vs-actual`,
      { query },
    ),
};

// =============================================================================
// ETAPA 5: Cartões de Crédito, Faturas, Parcelamentos, Rolagem & Câmbio
// =============================================================================

export type CreateCreditCardInput = Omit<
  CreateCreditCardRequest,
  | "defaultMonthlyInterestRate"
  | "defaultFineRate"
  | "defaultIofDailyRate"
  | "defaultIofAdditionalRate"
> & {
  defaultMonthlyInterestRate?: string;
  defaultFineRate?: string;
  defaultIofDailyRate?: string;
  defaultIofAdditionalRate?: string;
};

export type CreateCardPurchaseInput = Omit<
  CreateCardPurchaseRequest,
  "installmentsCount" | "allocationPolicy"
> & {
  installmentsCount?: number;
  allocationPolicy?: InvoiceAllocationPolicy;
};

export type AnticipateCardInstallmentsInput = Omit<
  AnticipateCardInstallmentsRequest,
  "discountMinor"
> & {
  discountMinor?: number;
};

export type RolloverPreviewInput = Partial<RolloverPreviewRequest>;

export type ConfirmRolloverInput = Omit<
  ConfirmRolloverRequest,
  | "paidAmountMinor"
  | "fineMinor"
  | "interestMinor"
  | "iofAdditionalMinor"
  | "iofDailyMinor"
> & {
  paidAmountMinor?: number;
  fineMinor?: number;
  interestMinor?: number;
  iofAdditionalMinor?: number;
  iofDailyMinor?: number;
};

export const cardsApi = {
  list: (contextId: string, query?: Partial<ListCreditCardsQuery>) =>
    apiRequest<CreditCardDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/credit-cards`,
      { query },
    ),

  create: (contextId: string, payload: CreateCreditCardInput) =>
    apiRequest<CreditCardDto>(
      `/contexts/${encodeURIComponent(contextId)}/credit-cards`,
      {
        method: "POST",
        body: payload,
      },
    ),

  getDetail: (cardId: string) =>
    apiRequest<CreditCardDetailDto>(
      `/credit-cards/${encodeURIComponent(cardId)}`,
    ),

  update: (cardId: string, payload: UpdateCreditCardPayload) =>
    apiRequest<CreditCardDto>(
      `/credit-cards/${encodeURIComponent(cardId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  deleteCard: (cardId: string) =>
    apiRequest<void>(`/credit-cards/${encodeURIComponent(cardId)}`, {
      method: "DELETE",
    }),

  updateStatus: (cardId: string, payload: UpdateCreditCardStatusRequest) =>
    apiRequest<CreditCardDto>(
      `/credit-cards/${encodeURIComponent(cardId)}/status`,
      {
        method: "POST",
        body: payload,
      },
    ),

  resolveTargetInvoice: (cardId: string, purchaseDate: string) =>
    apiRequest<ResolveTargetInvoiceResponse>(
      `/credit-cards/${encodeURIComponent(cardId)}/resolve-target-invoice`,
      { query: { purchaseDate } },
    ),

  listPurchases: (cardId: string, query?: Partial<ListCardPurchasesQuery>) =>
    apiPaginatedRequest<CreditCardPurchaseDto>(
      `/credit-cards/${encodeURIComponent(cardId)}/purchases`,
      { query },
    ),

  createPurchase: (cardId: string, payload: CreateCardPurchaseInput) =>
    apiRequest<CreateCardPurchaseResponse>(
      `/credit-cards/${encodeURIComponent(cardId)}/purchases`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  updatePurchase: (purchaseId: string, payload: UpdateCardPurchaseRequest) =>
    apiRequest<CreateCardPurchaseResponse>(
      `/credit-card-purchases/${encodeURIComponent(purchaseId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  deletePurchase: (purchaseId: string) =>
    apiRequest<void>(
      `/credit-card-purchases/${encodeURIComponent(purchaseId)}`,
      {
        method: "DELETE",
      },
    ),

  cancelPurchase: (purchaseId: string, payload: CancelCardPurchaseRequest) =>
    apiRequest<{ purchase: CreditCardPurchaseDto; card: CreditCardDto }>(
      `/credit-card-purchases/${encodeURIComponent(purchaseId)}/cancel`,
      {
        method: "POST",
        body: payload,
      },
    ),

  refundPurchase: (purchaseId: string, payload: RefundCardPurchaseRequest) =>
    apiRequest<RefundCardPurchaseResponse>(
      `/credit-card-purchases/${encodeURIComponent(purchaseId)}/refund`,
      {
        method: "POST",
        body: payload,
      },
    ),

  getAnticipatableInstallments: (purchaseId: string) =>
    apiRequest<AnticipatableInstallmentsResponse>(
      `/credit-card-purchases/${encodeURIComponent(purchaseId)}/anticipatable-installments`,
    ),

  anticipateInstallments: (
    purchaseId: string,
    payload: AnticipateCardInstallmentsInput,
  ) =>
    apiRequest<AnticipateInstallmentsResponse>(
      `/credit-card-purchases/${encodeURIComponent(purchaseId)}/anticipate`,
      {
        method: "POST",
        body: payload,
      },
    ),

  listInvoices: (cardId: string, query?: Partial<ListCardInvoicesQuery>) =>
    apiRequest<CreditCardInvoiceSummaryDto[]>(
      `/credit-cards/${encodeURIComponent(cardId)}/invoices`,
      { query },
    ),

  getInvoiceDetail: (invoiceId: string) =>
    apiRequest<CreditCardInvoiceDetailDto>(
      `/credit-card-invoices/${encodeURIComponent(invoiceId)}`,
    ),

  closeInvoice: (invoiceId: string, payload: CloseInvoiceRequest = {}) =>
    apiRequest<CloseInvoiceResponse>(
      `/credit-card-invoices/${encodeURIComponent(invoiceId)}/close`,
      {
        method: "POST",
        body: payload,
      },
    ),

  reopenInvoice: (invoiceId: string, payload: ReopenInvoiceRequest = {}) =>
    apiRequest<CreditCardInvoiceSummaryDto>(
      `/credit-card-invoices/${encodeURIComponent(invoiceId)}/reopen`,
      {
        method: "POST",
        body: payload,
      },
    ),

  reconcileFx: (invoiceId: string, payload: FxReconciliationRequest) =>
    apiRequest<CreditCardInvoiceDetailDto>(
      `/credit-card-invoices/${encodeURIComponent(invoiceId)}/fx-reconciliation`,
      {
        method: "POST",
        body: payload,
      },
    ),

  createInvoiceCredit: (
    invoiceId: string,
    payload: CreateInvoiceCreditRequest,
  ) =>
    apiRequest<{
      item: CreditCardInvoiceItemDto;
      invoice: CreditCardInvoiceSummaryDto;
    }>(
      `/credit-card-invoices/${encodeURIComponent(invoiceId)}/credits`,
      {
        method: "POST",
        body: payload,
      },
    ),

  payInvoice: (invoiceId: string, payload: PayInvoicePayload) =>
    apiRequest<PayInvoiceResponse>(
      `/credit-card-invoices/${encodeURIComponent(invoiceId)}/pay`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  rolloverPreview: (invoiceId: string, payload: RolloverPreviewInput = {}) =>
    apiRequest<RolloverPreviewDto>(
      `/credit-card-invoices/${encodeURIComponent(invoiceId)}/rollover-preview`,
      {
        method: "POST",
        body: payload,
      },
    ),

  confirmRollover: (invoiceId: string, payload: ConfirmRolloverPayload) =>
    apiRequest<ConfirmRolloverResponse>(
      `/credit-card-invoices/${encodeURIComponent(invoiceId)}/rollover`,
      {
        method: "POST",
        body: payload,
        idempotencyKey: generateIdempotencyKey(),
      },
    ),

  reversePayment: (paymentId: string, payload: ReverseCardPaymentRequest) =>
    apiRequest<ReverseCardPaymentResponse>(
      `/credit-card-payments/${encodeURIComponent(paymentId)}/reverse`,
      {
        method: "POST",
        body: payload,
      },
    ),
};

export const costCentersApi = {
  listCostCenters: (
    contextId: string,
    query?: Partial<ListCostCentersQuery>,
  ) =>
    apiRequest<CostCenterViewDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/cost-centers`,
      { query },
    ),

  createCostCenter: (
    contextId: string,
    payload: CreateCostCenterRequest,
  ) =>
    apiRequest<CostCenterViewDto>(
      `/contexts/${encodeURIComponent(contextId)}/cost-centers`,
      {
        method: "POST",
        body: payload,
      },
    ),

  updateCostCenter: (
    costCenterId: string,
    payload: UpdateCostCenterRequest,
  ) =>
    apiRequest<CostCenterViewDto>(
      `/cost-centers/${encodeURIComponent(costCenterId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  deleteCostCenter: (costCenterId: string) =>
    apiRequest<void>(`/cost-centers/${encodeURIComponent(costCenterId)}`, {
      method: "DELETE",
    }),
};

export const reportingApi = {
  getDashboard: (query?: Partial<DashboardQuery>) =>
    apiRequest<ExecutiveDashboardDto>("/reporting/dashboard", { query }),

  getDre: (
    query: Pick<DreQuery, "fromYearMonth" | "toYearMonth"> & Partial<DreQuery>,
  ) => apiRequest<DreReportDto>("/reporting/dre", { query }),

  getDreDrillDown: (query?: Partial<DreDrillDownQuery>) =>
    apiRequest<DreDrillDownDto>("/reporting/dre/drill-down", { query }),

  getRealizedCashFlow: (
    query: Pick<RealizedCashFlowQuery, "from" | "to"> &
      Partial<RealizedCashFlowQuery>,
  ) =>
    apiRequest<RealizedCashFlowDto>("/reporting/cash-flow/realized", { query }),

  getProjectedCashFlow: (query?: Partial<ProjectedCashFlowQuery>) =>
    apiRequest<ProjectedCashFlowDto>("/reporting/cash-flow/projected", {
      query,
    }),

  getYoy: (
    query: Pick<YoyComparisonQuery, "years"> & Partial<YoyComparisonQuery>,
  ) => apiRequest<YearOverYearComparisonDto>("/reporting/yoy", { query }),

  getConsolidated: (
    query: Pick<ConsolidatedReportQuery, "fromYearMonth" | "toYearMonth"> &
      Partial<ConsolidatedReportQuery>,
  ) => apiRequest<ConsolidatedReportDto>("/reporting/consolidated", { query }),

  exportCsv: (payload: ExportCsvRequest) =>
    apiRequestTextDownload("/reporting/export/csv", {
      method: "POST",
      body: payload,
    }),

  createPdfSnapshot: (payload: ExportPdfSnapshotRequest) =>
    apiRequest<PrintReportSnapshotDto>("/reporting/export/pdf-snapshot", {
      method: "POST",
      body: payload,
    }),
};

export const indexedExpensesApi = {
  preview: (contextId: string, payload: PreviewIndexedExpenseRequest) =>
    apiRequest<PreviewIndexedExpenseResponse>(
      `/contexts/${encodeURIComponent(contextId)}/indexed-expenses/preview`,
      {
        method: "POST",
        body: payload,
      },
    ),

  listDivergences: (
    contextId: string,
    query?: Partial<ListIndexedDivergencesQuery>,
  ) =>
    apiRequest<IndexedExpenseDivergenceDto[]>(
      `/contexts/${encodeURIComponent(contextId)}/indexed-expenses/divergences`,
      { query },
    ),

  createComplement: (
    divergenceId: string,
    payload: CreateComplementFromDivergenceRequest = {},
  ) =>
    apiRequest<CreateComplementFromDivergenceResponse>(
      `/indexed-expenses/divergences/${encodeURIComponent(divergenceId)}/create-complement`,
      {
        method: "POST",
        body: payload,
      },
    ),

  dismissDivergence: (
    divergenceId: string,
    payload: DismissIndexedDivergenceRequest = {},
  ) =>
    apiRequest<IndexedExpenseDivergenceDto>(
      `/indexed-expenses/divergences/${encodeURIComponent(divergenceId)}/dismiss`,
      {
        method: "POST",
        body: payload,
      },
    ),
};
