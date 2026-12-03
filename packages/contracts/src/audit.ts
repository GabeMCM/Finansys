import { z } from "zod";
import { PaginationQuerySchema } from "./common/pagination.ts";
import {
  CivilDateSchema,
  IsoTimestampSchema,
  UuidSchema,
} from "./common/primitives.ts";

export const AuditLogQuerySchema = PaginationQuerySchema.extend({
  contextId: UuidSchema.optional(),
  entityType: z.string().trim().min(1).optional(),
  action: z.string().trim().min(1).optional(),
  actorUserId: UuidSchema.optional(),
  from: CivilDateSchema.optional(),
  to: CivilDateSchema.optional(),
});
export type AuditLogQuery = z.infer<typeof AuditLogQuerySchema>;

export const AuditLogDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema.nullable(),
  contextId: UuidSchema.nullable(),
  actorUserId: UuidSchema.nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  beforeState: z.record(z.unknown()).nullable(),
  afterState: z.record(z.unknown()).nullable(),
  metadata: z.record(z.unknown()),
  occurredAt: IsoTimestampSchema,
});
export type AuditLogDto = z.infer<typeof AuditLogDtoSchema>;
