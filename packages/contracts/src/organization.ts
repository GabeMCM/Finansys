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

// Categories
export const CategoryDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  parentId: UuidSchema.nullable(),
  name: z.string(),
  nature: CategoryNatureSchema,
  dreClassification: DreClassificationSchema.nullable().optional(),
  systemCode: z.string().nullable(),
  isActive: z.boolean(),
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type CategoryDto = z.infer<typeof CategoryDtoSchema>;

export const ListCategoriesQuerySchema = z.object({
  nature: CategoryNatureSchema.optional(),
  includeInactive: z.coerce.boolean().optional().default(false),
});
export type ListCategoriesQuery = z.infer<typeof ListCategoriesQuerySchema>;

export const CreateCategoryRequestSchema = z.object({
  name: z.string().trim().min(1).max(100),
  nature: CategoryNatureSchema,
  parentId: UuidSchema.nullable().optional(),
  dreClassification: DreClassificationSchema.nullable().optional(),
});
export type CreateCategoryRequest = z.infer<typeof CreateCategoryRequestSchema>;

export const UpdateCategoryRequestSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  dreClassification: DreClassificationSchema.nullable().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateCategoryRequest = z.infer<typeof UpdateCategoryRequestSchema>;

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
  isActive: z.boolean().optional(),
});
export type UpdateCostCenterRequest = z.infer<
  typeof UpdateCostCenterRequestSchema
>;
