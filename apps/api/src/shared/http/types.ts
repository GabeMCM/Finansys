import type { AccessTokenPayload } from "../../modules/identity/infrastructure/jwt-service.ts";

export interface AppVariables {
  requestId: string;
  auth?: AccessTokenPayload;
}

export interface AppBindings {
  remoteAddr?: string;
}

export interface AppEnv {
  Variables: AppVariables;
  Bindings: AppBindings;
}
