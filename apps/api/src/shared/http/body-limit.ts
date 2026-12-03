import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../domain/errors.ts";
import type { AppEnv } from "./types.ts";

export const DEFAULT_JSON_BODY_LIMIT_BYTES = 1_048_576; // 1 MiB
export const ATTACHMENT_BODY_LIMIT_BYTES = 12_582_912; // 12 MiB

export function createBodyLimitMiddleware(
  maxSize: number,
  errorMessage = "O conteúdo enviado ultrapassa o limite máximo permitido.",
): MiddlewareHandler<AppEnv> {
  const middleware = bodyLimit({
    maxSize,
    onError: () => {
      throw new PayloadTooLargeError(errorMessage);
    },
  });

  return async (c, next) => {
    const contentLengthHeader = c.req.header("content-length");
    if (contentLengthHeader) {
      const declared = Number(contentLengthHeader);
      if (Number.isFinite(declared) && declared > maxSize) {
        throw new PayloadTooLargeError(errorMessage);
      }
    }
    return await middleware(c, next);
  };
}
