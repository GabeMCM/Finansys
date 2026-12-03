import type { MiddlewareHandler } from "hono";
import { generateUuidV7 } from "../domain/entity-id.ts";
import type { AppEnv } from "./types.ts";

export const requestIdMiddleware: MiddlewareHandler<AppEnv> = async (
  c,
  next,
) => {
  const incoming = c.req.header("x-request-id");
  const requestId =
    incoming && incoming.trim().length > 0 && incoming.length <= 64
      ? incoming.trim()
      : `req_${generateUuidV7()}`;
  c.set("requestId", requestId);
  c.header("X-Request-Id", requestId);
  await next();
};
