import { jwtVerify, SignJWT } from "jose";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import {
  AuthenticationError,
  ForbiddenError,
} from "../../../shared/domain/errors.ts";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes (ADR-005)
export const FIRST_ACCESS_CHALLENGE_TTL_SECONDS = 10 * 60; // 10 minutes (ADR-024)

export interface AccessTokenPayload {
  readonly userId: string;
  readonly organizationId: string;
  readonly jti: string;
}

export interface FirstAccessChallengePayload {
  readonly userId: string;
  readonly organizationId: string;
}

export class JwtTokenService {
  private readonly secretKey: Uint8Array;

  constructor(
    jwtSecret: string,
    private readonly issuer: string,
  ) {
    this.secretKey = new TextEncoder().encode(jwtSecret);
  }

  async signAccessToken(userId: string, organizationId: string): Promise<{
    token: string;
    expiresIn: number;
    jti: string;
  }> {
    const jti = generateUuidV7();
    const token = await new SignJWT({
      org_id: organizationId,
      purpose: "ACCESS",
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(userId)
      .setIssuer(this.issuer)
      .setJti(jti)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.secretKey);

    return {
      token,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      jti,
    };
  }

  async signFirstAccessChallengeToken(
    userId: string,
    organizationId: string,
  ): Promise<{
    token: string;
    expiresIn: number;
  }> {
    const jti = generateUuidV7();
    const token = await new SignJWT({
      org_id: organizationId,
      purpose: "FIRST_ACCESS_PASSWORD_CHANGE",
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(userId)
      .setIssuer(this.issuer)
      .setJti(jti)
      .setIssuedAt()
      .setExpirationTime(`${FIRST_ACCESS_CHALLENGE_TTL_SECONDS}s`)
      .sign(this.secretKey);

    return {
      token,
      expiresIn: FIRST_ACCESS_CHALLENGE_TTL_SECONDS,
    };
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    try {
      const { payload } = await jwtVerify(token, this.secretKey, {
        issuer: this.issuer,
        algorithms: ["HS256"],
      });

      if (payload.purpose === "FIRST_ACCESS_PASSWORD_CHANGE") {
        throw new ForbiddenError(
          "É necessário alterar sua senha temporária antes de acessar os recursos do sistema.",
          "PASSWORD_CHANGE_REQUIRED",
        );
      }

      if (payload.purpose !== "ACCESS") {
        throw new AuthenticationError("Token de acesso inválido.");
      }

      const userId = payload.sub;
      const organizationId = payload.org_id;
      const jti = payload.jti;

      if (
        typeof userId !== "string" ||
        typeof organizationId !== "string" ||
        typeof jti !== "string"
      ) {
        throw new AuthenticationError("Token de acesso inválido.");
      }

      return { userId, organizationId, jti };
    } catch (err) {
      if (err instanceof AuthenticationError || err instanceof ForbiddenError) {
        throw err;
      }
      const name = err instanceof Error ? err.name : "";
      if (name === "JWTExpired") {
        throw new AuthenticationError(
          "Sua sessão expirou. Renove o token de acesso.",
          "TOKEN_EXPIRED",
        );
      }
      throw new AuthenticationError("Token de acesso inválido ou expirado.");
    }
  }

  async verifyFirstAccessChallengeToken(
    token: string,
  ): Promise<FirstAccessChallengePayload> {
    try {
      const { payload } = await jwtVerify(token, this.secretKey, {
        issuer: this.issuer,
        algorithms: ["HS256"],
      });

      if (payload.purpose !== "FIRST_ACCESS_PASSWORD_CHANGE") {
        throw new AuthenticationError(
          "Token de desafio de primeiro acesso inválido.",
        );
      }

      const userId = payload.sub;
      const organizationId = payload.org_id;
      if (typeof userId !== "string" || typeof organizationId !== "string") {
        throw new AuthenticationError(
          "Token de desafio de primeiro acesso inválido.",
        );
      }

      return { userId, organizationId };
    } catch (err) {
      if (err instanceof AuthenticationError) throw err;
      const name = err instanceof Error ? err.name : "";
      if (name === "JWTExpired") {
        throw new AuthenticationError(
          "O prazo para concluir a troca de senha expirou. Faça login novamente.",
          "TOKEN_EXPIRED",
        );
      }
      throw new AuthenticationError(
        "Token de desafio de primeiro acesso inválido ou expirado.",
      );
    }
  }
}
