import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type {
  AuthSessionResponse,
  FirstAccessChallengeResponse,
  LoginRequest,
  OrganizationMembershipSummaryDto,
  PermissionCode,
  RegisterRequest,
  UserSummaryDto,
} from "@finance/contracts";
import { sessionState } from "@/shared/api/httpClient.ts";
import { authApi } from "@/shared/api/services.ts";

interface AuthContextValue {
  status: "loading" | "authenticated" | "unauthenticated";
  user: UserSummaryDto | null;
  activeOrganization: OrganizationMembershipSummaryDto | null;
  organizations: OrganizationMembershipSummaryDto[];
  contextPermissions: Record<string, PermissionCode[]>;
  firstAccessChallenge: FirstAccessChallengeResponse | null;
  pendingRecoveryCodes: string[] | null;
  acknowledgeRecoveryCodes: () => void;
  clearFirstAccessChallenge: () => void;
  singleKeyShortcutsEnabled: boolean;
  setSingleKeyShortcutsEnabled: (enabled: boolean) => void;
  login: (payload: LoginRequest) => Promise<{ requiresPasswordChange: boolean }>;
  completeFirstAccessPassword: (newPassword: string) => Promise<string[]>;
  register: (payload: RegisterRequest) => Promise<string[]>;
  logout: (allSessions?: boolean) => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  applySession: (session: AuthSessionResponse) => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasPermission: (contextId: string | null | undefined, perm: PermissionCode) => boolean;
  hasOrgPermission: (perm: PermissionCode) => boolean;
}

const SHORTCUT_PREF_KEY = "ledger_single_key_shortcuts";
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<
    "loading" | "authenticated" | "unauthenticated"
  >("loading");
  const [user, setUser] = useState<UserSummaryDto | null>(null);
  const [activeOrganization, setActiveOrganization] = useState<
    OrganizationMembershipSummaryDto | null
  >(null);
  const [organizations, setOrganizations] = useState<
    OrganizationMembershipSummaryDto[]
  >([]);
  const [contextPermissions, setContextPermissions] = useState<
    Record<string, PermissionCode[]>
  >({});
  const [firstAccessChallenge, setFirstAccessChallenge] =
    useState<FirstAccessChallengeResponse | null>(null);
  const [pendingRecoveryCodes, setPendingRecoveryCodes] = useState<
    string[] | null
  >(null);

  const acknowledgeRecoveryCodes = useCallback(() => {
    setPendingRecoveryCodes(null);
  }, []);

  const clearFirstAccessChallenge = useCallback(() => {
    setFirstAccessChallenge(null);
  }, []);
  const [singleKeyShortcutsEnabled, setShortcutsState] = useState<boolean>(
    () => {
      try {
        return window.localStorage.getItem(SHORTCUT_PREF_KEY) !== "false";
      } catch {
        return true;
      }
    },
  );

  const setSingleKeyShortcutsEnabled = useCallback((enabled: boolean) => {
    setShortcutsState(enabled);
    try {
      window.localStorage.setItem(
        SHORTCUT_PREF_KEY,
        enabled ? "true" : "false",
      );
    } catch {
      // Ignore storage failures
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const { data } = await authApi.me();
    setUser(data.user);
    setActiveOrganization(data.activeOrganization);
    setOrganizations(data.organizations);
    setContextPermissions(data.contextPermissions);
    sessionState.setSession(
      sessionState.getAccessToken(),
      data.activeOrganization.id,
    );
  }, []);

  const applySession = useCallback(
    async (session: AuthSessionResponse) => {
      sessionState.setSession(session.accessToken, session.activeOrganization.id);
      setUser(session.user);
      setActiveOrganization(session.activeOrganization);
      setOrganizations(session.organizations);
      try {
        const { data } = await authApi.me();
        setContextPermissions(data.contextPermissions);
      } catch {
        setContextPermissions({});
      }
      setStatus("authenticated");
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = sessionState.onUnauthorized(() => {
      setUser(null);
      setActiveOrganization(null);
      setOrganizations([]);
      setContextPermissions({});
      setStatus("unauthenticated");
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      const token = await sessionState.singleFlightRefresh();
      if (!active) return;
      if (!token) {
        setStatus("unauthenticated");
        return;
      }
      try {
        const { data } = await authApi.me();
        if (!active) return;
        sessionState.setSession(token, data.activeOrganization.id);
        setUser(data.user);
        setActiveOrganization(data.activeOrganization);
        setOrganizations(data.organizations);
        setContextPermissions(data.contextPermissions);
        setStatus("authenticated");
      } catch {
        if (!active) return;
        sessionState.clearSession();
        setStatus("unauthenticated");
      }
    }
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (payload: LoginRequest) => {
      const { data } = await authApi.login(payload);
      if ("requiresPasswordChange" in data || !("accessToken" in data)) {
        sessionState.clearSession();
        setFirstAccessChallenge(data);
        setStatus("unauthenticated");
        return { requiresPasswordChange: true };
      }
      setFirstAccessChallenge(null);
      await applySession(data);
      return { requiresPasswordChange: false };
    },
    [applySession],
  );

  const completeFirstAccessPassword = useCallback(
    async (newPassword: string) => {
      if (!firstAccessChallenge?.challengeToken) {
        throw new Error(
          "Sua sessão temporária de primeiro acesso expirou. Entre novamente.",
        );
      }
      const { data } = await authApi.completeFirstAccessPassword({
        newPassword,
        challengeToken: firstAccessChallenge.challengeToken,
      });
      if (data.recoveryCodes?.length) {
        setPendingRecoveryCodes(data.recoveryCodes);
      }
      await applySession(data);
      setFirstAccessChallenge(null);
      return data.recoveryCodes ?? [];
    },
    [firstAccessChallenge, applySession],
  );

  const register = useCallback(
    async (payload: RegisterRequest) => {
      const { data } = await authApi.register(payload);
      if (data.recoveryCodes?.length) {
        setPendingRecoveryCodes(data.recoveryCodes);
      }
      await applySession(data);
      return data.recoveryCodes ?? [];
    },
    [applySession],
  );

  const logout = useCallback(async (allSessions = false) => {
    try {
      await authApi.logout(allSessions);
    } catch {
      // Ignore network errors on explicit signout
    } finally {
      sessionState.clearSession();
      setUser(null);
      setActiveOrganization(null);
      setOrganizations([]);
      setContextPermissions({});
      setFirstAccessChallenge(null);
      setPendingRecoveryCodes(null);
      setStatus("unauthenticated");
    }
  }, []);

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      const { data } = await authApi.switchOrganization({ organizationId });
      sessionState.setSession(data.accessToken, data.activeOrganization.id);
      await refreshProfile();
    },
    [refreshProfile],
  );

  const hasPermission = useCallback(
    (contextId: string | null | undefined, perm: PermissionCode): boolean => {
      if (!activeOrganization) return false;
      if (activeOrganization.role === "OWNER") return true;
      if (!contextId) return false;
      const perms = contextPermissions[contextId] ?? [];
      return perms.includes(perm);
    },
    [activeOrganization, contextPermissions],
  );

  const hasOrgPermission = useCallback(
    (perm: PermissionCode): boolean => {
      if (!activeOrganization) return false;
      if (activeOrganization.role === "OWNER") return true;
      return Object.values(contextPermissions).some((perms) =>
        perms.includes(perm)
      );
    },
    [activeOrganization, contextPermissions],
  );

  const value = useMemo(
    () => ({
      status,
      user,
      activeOrganization,
      organizations,
      contextPermissions,
      firstAccessChallenge,
      pendingRecoveryCodes,
      acknowledgeRecoveryCodes,
      clearFirstAccessChallenge,
      singleKeyShortcutsEnabled,
      setSingleKeyShortcutsEnabled,
      login,
      completeFirstAccessPassword,
      register,
      logout,
      switchOrganization,
      applySession,
      refreshProfile,
      hasPermission,
      hasOrgPermission,
    }),
    [
      status,
      user,
      activeOrganization,
      organizations,
      contextPermissions,
      firstAccessChallenge,
      pendingRecoveryCodes,
      acknowledgeRecoveryCodes,
      clearFirstAccessChallenge,
      singleKeyShortcutsEnabled,
      setSingleKeyShortcutsEnabled,
      login,
      completeFirstAccessPassword,
      register,
      logout,
      switchOrganization,
      applySession,
      refreshProfile,
      hasPermission,
      hasOrgPermission,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth deve ser utilizado dentro de AuthProvider");
  }
  return ctx;
}
