import { z } from "zod";
import { type ResponseMeta, ResponseMetaSchema } from "./envelope.ts";

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

export const PaginationMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  totalItems: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});
export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export function createPaginatedEnvelopeSchema<T extends z.ZodTypeAny>(
  itemSchema: T,
) {
  return z.object({
    data: z.array(itemSchema),
    pagination: PaginationMetaSchema,
    meta: ResponseMetaSchema,
  });
}

export interface PaginatedEnvelope<T> {
  data: T[];
  pagination: PaginationMeta;
  meta: ResponseMeta;
}
