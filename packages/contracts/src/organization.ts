import { z } from "zod";
import {
  CommittedHorizonModeSchema,
  OrganizationStatusSchema,
} from "./auth.ts";
import {
  FinancialWarningSchema,
  MissingExchangeRateDtoSchema,
} from "./common/envelope.ts";
import {
  AmountMinorSchema,
  CivilDateSchema,
  CurrencyCodeSchema,
  IsoTimestampSchema,
  NonNegativeAmountMinorSchema,
  UuidSchema,
} from "./common/primitives.ts";
import { ContextPermissionGrantSchema, RoleSchema } from "./permissions.ts";

export const MembershipStatusSchema = z.enum([
  "ACTIVE",
  "SUSPENDED",
  "REVOKED",
]);
export type MembershipStatus = z.infer<typeof MembershipStatusSchema>;

export const InvitationStatusSchema = z.enum([
  "PENDING",
  "ACCEPTED",
  "EXPIRED",
  "REVOKED",
]);
export type InvitationStatus = z.infer<typeof InvitationStatusSchema>;

export const ContextTypeSchema = z.enum([
  "PERSONAL",
  "FAMILY",
  "BUSINESS",
  "FREELANCE",
  "OTHER",
]);
export type ContextType = z.infer<typeof ContextTypeSchema>;

export const ContextStatusSchema = z.enum(["ACTIVE", "ARCHIVED"]);
export type ContextStatus = z.infer<typeof ContextStatusSchema>;

export const CategoryNatureSchema = z.enum(["INCOME", "EXPENSE"]);
export type CategoryNature = z.infer<typeof CategoryNatureSchema>;

export const DreClassificationSchema = z.enum([
  "GROSS_REVENUE",
  "REVENUE_DEDUCTION",
  "FINANCIAL_INCOME",
  "OPERATIONAL_FIXED",
  "OPERATIONAL_VARIABLE",
  "FINANCIAL_EXPENSE",
]);
export type DreClassification = z.infer<typeof DreClassificationSchema>;

// Organizations
export const OrganizationDtoSchema = z.object({
  id: UuidSchema,
  name: z.string(),
  slug: z.string(),
  baseCurrencyCode: CurrencyCodeSchema,
  defaultTimezone: z.string(),
  ownerUserId: UuidSchema,
  committedHorizonMode: CommittedHorizonModeSchema,
  status: OrganizationStatusSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type OrganizationDto = z.infer<typeof OrganizationDtoSchema>;

export const UpdateOrganizationRequestSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  baseCurrencyCode: CurrencyCodeSchema.optional(),
  defaultTimezone: z.string().trim().min(1).max(64).optional(),
  committedHorizonMode: CommittedHorizonModeSchema.optional(),
});
export type UpdateOrganizationRequest = z.infer<
  typeof UpdateOrganizationRequestSchema
>;

// Memberships & Invitations
export const OrganizationMemberDtoSchema = z.object({
  membershipId: UuidSchema,
  organizationId: UuidSchema,
  userId: UuidSchema,
  email: z.string().email(),
  fullName: z.string(),
  role: RoleSchema,
  status: MembershipStatusSchema,
  joinedAt: IsoTimestampSchema,
  contextGrants: z.array(ContextPermissionGrantSchema),
});
export type OrganizationMemberDto = z.infer<typeof OrganizationMemberDtoSchema>;

export const CreateInvitationRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  role: RoleSchema.exclude(["OWNER"]),
  contextGrants: z.array(ContextPermissionGrantSchema).min(1),
});
export type CreateInvitationRequest = z.infer<
  typeof CreateInvitationRequestSchema
>;

export const OrganizationInvitationDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  email: z.string().email(),
  role: RoleSchema,
  contextGrants: z.array(ContextPermissionGrantSchema),
  status: InvitationStatusSchema,
  invitedByUserId: UuidSchema,
  expiresAt: IsoTimestampSchema,
  acceptedAt: IsoTimestampSchema.nullable(),
  createdAt: IsoTimestampSchema,
});
export type OrganizationInvitationDto = z.infer<
  typeof OrganizationInvitationDtoSchema
>;

export const AcceptInvitationRequestSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  password: z.string().min(8).max(128).optional(),
});
export type AcceptInvitationRequest = z.infer<
  typeof AcceptInvitationRequestSchema
>;

export const CreateInvitationResponseSchema = z.object({
  invitation: OrganizationInvitationDtoSchema,
  inviteToken: z.string(),
  invitePath: z.string(),
});
export type CreateInvitationResponse = z.infer<
  typeof CreateInvitationResponseSchema
>;

export const AcceptInvitationResponseSchema = z.object({
  organizationId: UuidSchema,
  membershipId: UuidSchema,
  userId: UuidSchema,
  recoveryCodes: z.array(z.string()).nullable(),
});
export type AcceptInvitationResponse = z.infer<
  typeof AcceptInvitationResponseSchema
>;

export const DirectCreateMemberRequestSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(255),
  role: RoleSchema.exclude(["OWNER"]),
  contextGrants: z.array(ContextPermissionGrantSchema).min(1),
});
export type DirectCreateMemberRequest = z.infer<
  typeof DirectCreateMemberRequestSchema
>;

export const DirectCreateMemberResponseSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("DIRECT_CREATED"),
    member: OrganizationMemberDtoSchema,
    temporaryPassword: z.string(),
    temporaryPasswordExpiresAt: IsoTimestampSchema,
    invitation: z.null(),
    inviteToken: z.null(),
    invitePath: z.null(),
  }),
  z.object({
    mode: z.literal("INVITATION_LINK_REQUIRED"),
    invitation: OrganizationInvitationDtoSchema,
    inviteToken: z.string(),
    invitePath: z.string(),
    member: z.null(),
    temporaryPassword: z.null(),
    temporaryPasswordExpiresAt: z.null(),
  }),
]);
export type DirectCreateMemberResponse = z.infer<
  typeof DirectCreateMemberResponseSchema
>;

export const IssueMemberResetLinkResponseSchema = z.object({
  resetPath: z.string(),
  expiresAt: IsoTimestampSchema,
});
export type IssueMemberResetLinkResponse = z.infer<
  typeof IssueMemberResetLinkResponseSchema
>;

export const UpdateMemberPermissionsRequestSchema = z.object({
  role: RoleSchema.exclude(["OWNER"]),
  contextGrants: z.array(ContextPermissionGrantSchema),
});
export type UpdateMemberPermissionsRequest = z.infer<
  typeof UpdateMemberPermissionsRequestSchema
>;

export const UpdateMemberStatusRequestSchema = z.object({
  status: MembershipStatusSchema,
});
export type UpdateMemberStatusRequest = z.infer<
  typeof UpdateMemberStatusRequestSchema
>;

// Financial Contexts
export const FinancialContextDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  name: z.string(),
  contextType: ContextTypeSchema,
  description: z.string().nullable(),
  defaultCurrencyCode: CurrencyCodeSchema,
  timezone: z.string(),
  status: ContextStatusSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type FinancialContextDto = z.infer<typeof FinancialContextDtoSchema>;

export const ListContextsQuerySchema = z.object({
  includeArchived: z.coerce.boolean().optional().default(false),
});
export type ListContextsQuery = z.infer<typeof ListContextsQuerySchema>;

export const CreateFinancialContextRequestSchema = z.object({
  name: z.string().trim().min(2).max(100),
  contextType: ContextTypeSchema,
  description: z.string().trim().max(500).optional(),
  defaultCurrencyCode: CurrencyCodeSchema,
  timezone: z.string().trim().min(1).max(64).default("America/Sao_Paulo"),
  seedDefaultCategories: z.boolean().optional().default(true),
});
export type CreateFinancialContextRequest = z.infer<
  typeof CreateFinancialContextRequestSchema
>;

export const UpdateFinancialContextRequestSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  contextType: ContextTypeSchema.optional(),
  description: z.string().trim().max(500).nullable().optional(),
  defaultCurrencyCode: CurrencyCodeSchema.optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
});
export type UpdateFinancialContextRequest = z.infer<
  typeof UpdateFinancialContextRequestSchema
>;

export const ArchiveFinancialContextRequestSchema = z.object({
  archived: z.boolean(),
});
export type ArchiveFinancialContextRequest = z.infer<
  typeof ArchiveFinancialContextRequestSchema
>;

export const DeleteFinancialContextResponseSchema = z.object({
  deletedContextId: UuidSchema,
});
export type DeleteFinancialContextResponse = z.infer<
  typeof DeleteFinancialContextResponseSchema
>;

export const ConsolidatedContextsSummaryQuerySchema = z.object({
  contextIds: z.string().optional(),
  targetCurrency: CurrencyCodeSchema.optional(),
  asOfDate: CivilDateSchema.optional(),
});
export type ConsolidatedContextsSummaryQuery = z.infer<
  typeof ConsolidatedContextsSummaryQuerySchema
>;

export const ContextBalanceBreakdownDtoSchema = z.object({
  contextId: UuidSchema,
  contextName: z.string(),
  contextType: ContextTypeSchema,
  originalCurrencyCode: CurrencyCodeSchema,
  bankBalanceMinor: AmountMinorSchema,
  convertedBankBalanceMinor: AmountMinorSchema,
  totalIncomeMinor: AmountMinorSchema,
  totalExpenseMinor: AmountMinorSchema,
  convertedTotalIncomeMinor: AmountMinorSchema,
  convertedTotalExpenseMinor: AmountMinorSchema,
});
export type ContextBalanceBreakdownDto = z.infer<
  typeof ContextBalanceBreakdownDtoSchema
>;

/**
 * @deprecated Substituído pelo Consolidador Multi-Contexto oficial (`GET /api/v1/reporting/consolidated`, Etapa 6/7).
 */
export const ConsolidatedContextsSummaryDtoSchema = z.object({
  targetCurrencyCode: CurrencyCodeSchema,
  asOfDate: CivilDateSchema,
  consolidatedBankBalanceMinor: AmountMinorSchema,
  consolidatedIncomeMinor: AmountMinorSchema,
  consolidatedExpenseMinor: AmountMinorSchema,
  eliminatedIntercontextTransfersMinor: AmountMinorSchema,
  contexts: z.array(ContextBalanceBreakdownDtoSchema),
  missingExchangeRates: z.array(MissingExchangeRateDtoSchema).optional()
    .default(
      [],
    ),
  warnings: z.array(FinancialWarningSchema).optional().default([]),
});
/**
 * @deprecated Substituído por `ConsolidatedReportDto`.
 */
export type ConsolidatedContextsSummaryDto = z.infer<
  typeof ConsolidatedContextsSummaryDtoSchema
>;

// Categories (Etapa 9 — TASK-008)
const booleanQueryParam = (defaultVal: boolean) =>
  z.preprocess(
    (v) => (v === "false" ? false : v === "true" ? true : v),
    z.boolean(),
  ).optional().default(defaultVal);

export const CategoryColorTokenSchema = z.enum([
  "slate",
  "cobalt",
  "teal",
  "emerald",
  "olive",
  "amber",
  "terracotta",
  "rose",
  "plum",
  "graphite",
]);
export type CategoryColorToken = z.infer<typeof CategoryColorTokenSchema>;

export const CategoryIconNameSchema = z.enum([
  "home",
  "utensils",
  "car",
  "heart-pulse",
  "graduation-cap",
  "zap",
  "gamepad-2",
  "briefcase",
  "shopping-bag",
  "wallet",
  "landmark",
  "piggy-bank",
  "plane",
  "paw-print",
  "wrench",
  "repeat",
  "receipt",
  "tag",
  "percent",
  "shield-check",
]);
export type CategoryIconName = z.infer<typeof CategoryIconNameSchema>;

export const CategoryUsageBreakdownDtoSchema = z.object({
  directLinksCount: z.number().int().nonnegative(),
  totalLinksCount: z.number().int().nonnegative(),
  childrenCount: z.number().int().nonnegative(),
  activeChildrenCount: z.number().int().nonnegative(),
  closedCycleLinksCount: z.number().int().nonnegative(),
  entriesCount: z.number().int().nonnegative(),
  recurrencesCount: z.number().int().nonnegative(),
  commitmentsCount: z.number().int().nonnegative(),
  cardPurchasesCount: z.number().int().nonnegative(),
  cardInvoiceItemsCount: z.number().int().nonnegative(),
  budgetsCount: z.number().int().nonnegative(),
  simulationsCount: z.number().int().nonnegative(),
  indexedReferencesCount: z.number().int().nonnegative(),
});
export type CategoryUsageBreakdownDto = z.infer<
  typeof CategoryUsageBreakdownDtoSchema
>;

export const CategoryUsageCountsDtoSchema = CategoryUsageBreakdownDtoSchema;
export type CategoryUsageCountsDto = CategoryUsageBreakdownDto;

export const CategoryDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  parentId: UuidSchema.nullable(),
  name: z.string(),
  nature: CategoryNatureSchema,
  dreClassification: DreClassificationSchema.nullable().optional(),
  colorToken: CategoryColorTokenSchema.nullable().optional(),
  iconName: CategoryIconNameSchema.nullable().optional(),
  sortOrder: z.number().int().nonnegative().optional(),
  systemCode: z.string().nullable(),
  allowMultipleMonthlyEntries: z.boolean().default(false),
  isActive: z.boolean(),
  usageCounts: CategoryUsageBreakdownDtoSchema.optional(),
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type CategoryDto = z.infer<typeof CategoryDtoSchema>;

export const ListCategoriesQuerySchema = z.object({
  nature: CategoryNatureSchema.optional(),
  includeInactive: booleanQueryParam(false),
  includeUsageCounts: booleanQueryParam(true),
  search: z.string().trim().max(100).optional(),
  dreClassification: DreClassificationSchema.optional(),
});
export type ListCategoriesQuery = z.infer<typeof ListCategoriesQuerySchema>;

export const CreateCategoryRequestSchema = z.object({
  name: z.string().trim().min(1).max(100),
  nature: CategoryNatureSchema,
  parentId: UuidSchema.nullable().optional(),
  dreClassification: DreClassificationSchema.nullable().optional(),
  colorToken: CategoryColorTokenSchema.nullable().optional(),
  iconName: CategoryIconNameSchema.nullable().optional(),
  sortOrder: z.number().int().nonnegative().max(100000).optional(),
  allowMultipleMonthlyEntries: z.boolean().optional().default(false),
});
export type CreateCategoryRequest = z.infer<typeof CreateCategoryRequestSchema>;

export const UpdateCategoryRequestSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  nature: CategoryNatureSchema.optional(),
  dreClassification: DreClassificationSchema.nullable().optional(),
  colorToken: CategoryColorTokenSchema.nullable().optional(),
  iconName: CategoryIconNameSchema.nullable().optional(),
  sortOrder: z.number().int().nonnegative().max(100000).optional(),
  allowMultipleMonthlyEntries: z.boolean().optional(),
  isActive: z.boolean().optional(),
  cascadeInactive: z.boolean().optional(),
  reactivateParent: z.boolean().optional(),
  propagateDreToChildren: z.boolean().optional(),
});
export type UpdateCategoryRequest = z.infer<typeof UpdateCategoryRequestSchema>;

export const ReorderCategoriesRequestSchema = z.object({
  items: z.array(
    z.object({
      categoryId: UuidSchema,
      sortOrder: z.number().int().nonnegative().max(100000),
    }),
  ).min(1).max(500),
});
export type ReorderCategoriesRequest = z.infer<
  typeof ReorderCategoriesRequestSchema
>;

export const ReorderCategoriesResponseSchema = z.object({
  updatedCount: z.number().int().nonnegative(),
});
export type ReorderCategoriesResponse = z.infer<
  typeof ReorderCategoriesResponseSchema
>;

export const CategoryMutationCountsDtoSchema = z.object({
  entries: z.number().int().nonnegative(),
  recurrences: z.number().int().nonnegative(),
  commitments: z.number().int().nonnegative(),
  cardPurchases: z.number().int().nonnegative(),
  cardInvoiceItems: z.number().int().nonnegative(),
  budgets: z.number().int().nonnegative(),
  simulations: z.number().int().nonnegative(),
  indexedReferences: z.number().int().nonnegative(),
});
export type CategoryMutationCountsDto = z.infer<
  typeof CategoryMutationCountsDtoSchema
>;

export const ReparentCategoryRequestSchema = z.object({
  targetParentId: UuidSchema.nullable(),
});
export type ReparentCategoryRequest = z.infer<
  typeof ReparentCategoryRequestSchema
>;

export const ReparentCategoryResponseSchema = z.object({
  category: CategoryDtoSchema,
  migratedCounts: CategoryMutationCountsDtoSchema,
  closedCycleLinksUpdatedCount: z.number().int().nonnegative(),
});
export type ReparentCategoryResponse = z.infer<
  typeof ReparentCategoryResponseSchema
>;

export const MergeClosedCyclesPolicySchema = z.enum([
  "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE",
  "MIGRATE_ALL_WITH_OVERRIDE",
]);
export type MergeClosedCyclesPolicy = z.infer<
  typeof MergeClosedCyclesPolicySchema
>;

export const MergeAfterActionSchema = z.enum(["ARCHIVE", "DELETE"]);
export type MergeAfterAction = z.infer<typeof MergeAfterActionSchema>;

export const MergeChildSubcategoriesPolicySchema = z.enum([
  "BLOCK_IF_HAS_CHILDREN",
  "MOVE_TO_TARGET_PARENT",
]);
export type MergeChildSubcategoriesPolicy = z.infer<
  typeof MergeChildSubcategoriesPolicySchema
>;

export const MergeCategoryRequestSchema = z.object({
  targetCategoryId: UuidSchema,
  afterMergeAction: MergeAfterActionSchema.optional().default("ARCHIVE"),
  closedCyclesPolicy: MergeClosedCyclesPolicySchema.optional().default(
    "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE",
  ),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
  childSubcategoriesPolicy: MergeChildSubcategoriesPolicySchema.optional()
    .default("BLOCK_IF_HAS_CHILDREN"),
});
export type MergeCategoryRequest = z.infer<typeof MergeCategoryRequestSchema>;

export const MergeCategoryResponseSchema = z.object({
  mergedIntoCategoryId: UuidSchema,
  sourceOutcome: z.enum(["ARCHIVED", "DELETED"]),
  preservedClosedCycleLinksCount: z.number().int().nonnegative(),
  migratedCounts: CategoryMutationCountsDtoSchema,
});
export type MergeCategoryResponse = z.infer<typeof MergeCategoryResponseSchema>;

export const DeleteCategoryResponseSchema = z.object({
  deletedCategoryId: UuidSchema,
});
export type DeleteCategoryResponse = z.infer<
  typeof DeleteCategoryResponseSchema
>;

// Cost Centers (Etapa 6 - PD-02 opcional)
export const CostCenterDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  name: z.string(),
  code: z.string().nullable(),
  description: z.string().nullable(),
  monthlyBudgetLimitMinor: NonNegativeAmountMinorSchema.nullable(),
  currencyCode: CurrencyCodeSchema,
  isActive: z.boolean(),
  usageCount: z.number().int().nonnegative().optional(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type CostCenterDto = z.infer<typeof CostCenterDtoSchema>;

export const ListCostCentersQuerySchema = z.object({
  includeInactive: z.coerce.boolean().optional().default(false),
});
export type ListCostCentersQuery = z.infer<typeof ListCostCentersQuerySchema>;

export const CreateCostCenterRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().max(40).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  monthlyBudgetLimitMinor: NonNegativeAmountMinorSchema.nullable().optional(),
  currencyCode: CurrencyCodeSchema.optional(),
});
export type CreateCostCenterRequest = z.infer<
  typeof CreateCostCenterRequestSchema
>;

export const UpdateCostCenterRequestSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  code: z.string().trim().max(40).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  monthlyBudgetLimitMinor: NonNegativeAmountMinorSchema.nullable().optional(),
  currencyCode: CurrencyCodeSchema.optional(),
  isActive: z.boolean().optional(),
});
export type UpdateCostCenterRequest = z.infer<
  typeof UpdateCostCenterRequestSchema
>;

export const DeleteCostCenterResponseSchema = z.object({
  deletedCostCenterId: UuidSchema,
});
export type DeleteCostCenterResponse = z.infer<
  typeof DeleteCostCenterResponseSchema
>;
