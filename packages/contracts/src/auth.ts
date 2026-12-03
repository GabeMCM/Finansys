import { z } from "zod";
import {
  CurrencyCodeSchema,
  IsoTimestampSchema,
  UuidSchema,
} from "./common/primitives.ts";
import { PermissionCodeSchema, RoleSchema } from "./permissions.ts";

export const UserStatusSchema = z.enum(["ACTIVE", "DISABLED"]);
export type UserStatus = z.infer<typeof UserStatusSchema>;

export const CommittedHorizonModeSchema = z.enum([
  "END_OF_MONTH",
  "NEXT_30_DAYS",
]);
export type CommittedHorizonMode = z.infer<typeof CommittedHorizonModeSchema>;

export const OrganizationStatusSchema = z.enum([
  "ACTIVE",
  "SUSPENDED",
  "ARCHIVED",
]);
export type OrganizationStatus = z.infer<typeof OrganizationStatusSchema>;

export const UserSummaryDtoSchema = z.object({
  id: UuidSchema,
  email: z.string().email(),
  fullName: z.string(),
  preferredLocale: z.string(),
  preferredTimezone: z.string(),
  status: UserStatusSchema,
  mustChangePassword: z.boolean().default(false),
  emailVerifiedAt: IsoTimestampSchema.nullable(),
});
export type UserSummaryDto = z.infer<typeof UserSummaryDtoSchema>;

export const OrganizationMembershipSummaryDtoSchema = z.object({
  id: UuidSchema,
  name: z.string(),
  slug: z.string(),
  baseCurrencyCode: CurrencyCodeSchema,
  defaultTimezone: z.string(),
  committedHorizonMode: CommittedHorizonModeSchema,
  status: OrganizationStatusSchema,
  role: RoleSchema,
});
export type OrganizationMembershipSummaryDto = z.infer<
  typeof OrganizationMembershipSummaryDtoSchema
>;

export const RegisterRequestSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(8).max(128),
  organizationName: z.string().trim().min(2).max(120),
  baseCurrencyCode: CurrencyCodeSchema.default("BRL"),
  initialContextName: z.string().trim().min(2).max(100).default(
    "Finanças Pessoais",
  ),
  timezone: z.string().trim().min(1).max(64).default("America/Sao_Paulo"),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
  preferredOrganizationId: UuidSchema.optional(),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const AuthSessionResponseSchema = z.object({
  accessToken: z.string(),
  expiresIn: z.number().int().positive(),
  user: UserSummaryDtoSchema,
  activeOrganization: OrganizationMembershipSummaryDtoSchema,
  organizations: z.array(OrganizationMembershipSummaryDtoSchema),
});
export type AuthSessionResponse = z.infer<typeof AuthSessionResponseSchema>;

export const RefreshResponseSchema = z.object({
  accessToken: z.string(),
  expiresIn: z.number().int().positive(),
  activeOrganization: OrganizationMembershipSummaryDtoSchema,
});
export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;

export const LogoutRequestSchema = z.object({
  allSessions: z.boolean().optional().default(false),
});
export type LogoutRequest = z.infer<typeof LogoutRequestSchema>;

export const SwitchOrganizationRequestSchema = z.object({
  organizationId: UuidSchema,
});
export type SwitchOrganizationRequest = z.infer<
  typeof SwitchOrganizationRequestSchema
>;

export const ChangePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

export const FirstAccessChallengeResponseSchema = z.object({
  requiresPasswordChange: z.literal(true),
  challengeToken: z.string(),
  expiresIn: z.number().int().positive(),
  user: UserSummaryDtoSchema,
});
export type FirstAccessChallengeResponse = z.infer<
  typeof FirstAccessChallengeResponseSchema
>;

export const CompleteFirstAccessPasswordRequestSchema = z.object({
  newPassword: z.string().min(8).max(128),
  challengeToken: z.string().min(16).optional(),
});
export type CompleteFirstAccessPasswordRequest = z.infer<
  typeof CompleteFirstAccessPasswordRequestSchema
>;

export const FirstAccessCompleteResponseSchema = AuthSessionResponseSchema
  .extend({
    recoveryCodes: z.array(z.string()),
  });
export type FirstAccessCompleteResponse = z.infer<
  typeof FirstAccessCompleteResponseSchema
>;

export const RegisterResponseSchema = AuthSessionResponseSchema.extend({
  recoveryCodes: z.array(z.string()),
});
export type RegisterResponse = z.infer<typeof RegisterResponseSchema>;

export const RecoveryCodesStatusDtoSchema = z.object({
  totalCount: z.number().int().nonnegative(),
  remainingCount: z.number().int().nonnegative(),
  lastGeneratedAt: IsoTimestampSchema.nullable(),
});
export type RecoveryCodesStatusDto = z.infer<
  typeof RecoveryCodesStatusDtoSchema
>;

export const RegenerateRecoveryCodesRequestSchema = z.object({
  currentPassword: z.string().min(1).max(128),
});
export type RegenerateRecoveryCodesRequest = z.infer<
  typeof RegenerateRecoveryCodesRequestSchema
>;

export const RecoveryCodesBatchDtoSchema = z.object({
  recoveryCodes: z.array(z.string()),
  generatedAt: IsoTimestampSchema,
});
export type RecoveryCodesBatchDto = z.infer<typeof RecoveryCodesBatchDtoSchema>;

export const RedeemRecoveryCodeRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  recoveryCode: z.string().trim().min(8).max(32),
  newPassword: z.string().min(8).max(128),
});
export type RedeemRecoveryCodeRequest = z.infer<
  typeof RedeemRecoveryCodeRequestSchema
>;

export const ResetPasswordRequestSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(8).max(128),
});
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

export const AuthMeResponseSchema = z.object({
  user: UserSummaryDtoSchema,
  activeOrganization: OrganizationMembershipSummaryDtoSchema,
  organizations: z.array(OrganizationMembershipSummaryDtoSchema),
  contextPermissions: z.record(UuidSchema, z.array(PermissionCodeSchema)),
});
export type AuthMeResponse = z.infer<typeof AuthMeResponseSchema>;
