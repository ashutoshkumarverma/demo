import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  API_ROUTES,
  type ApiResponse,
  type AuthBootstrapStatus,
  type AuthSessionBundle,
  type AuthUserProfile,
} from '@masq/api-contracts';

interface EnterpriseAuthContextValue {
  user: AuthUserProfile | null;
  bootstrapStatus: AuthBootstrapStatus | null;
  loadingBootstrap: boolean;
  isAuthenticated: boolean;
  hasPermission: (code: string) => boolean;
  hasRole: (code: string) => boolean;
  login: (identifier: string, password: string) => Promise<void>;
  bootstrapAdmin: (input: { fullName: string; email: string; phone: string; password: string }) => Promise<void>;
  registerEmployee: (input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    branchName?: string;
  }) => Promise<{ status: string; employeeCode: string }>;
  requestPasswordReset: (email: string) => Promise<string>;
  resetPassword: (token: string, newPassword: string) => Promise<void>;
  logout: (logoutAll?: boolean) => Promise<void>;
  authFetch: <T>(url: string, init?: RequestInit) => Promise<ApiResponse<T>>;
  authFetchBlob: (url: string) => Promise<string | null>;
  refreshBootstrapStatus: () => Promise<void>;
}

const EnterpriseAuthContext = createContext<EnterpriseAuthContextValue | null>(null);

export function EnterpriseAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUserProfile | null>(null);
  const [bootstrapStatus, setBootstrapStatus] = useState<AuthBootstrapStatus | null>(null);
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);

  // Tokens held strictly in memory (never localStorage/sessionStorage)
  const accessTokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const refreshInFlightRef = useRef<Promise<boolean> | null>(null);

  const refreshBootstrapStatus = useCallback(async () => {
    setLoadingBootstrap(true);
    try {
      const response = await fetch(API_ROUTES.V1.AUTH_BOOTSTRAP_STATUS);
      const payload = (await response.json()) as ApiResponse<AuthBootstrapStatus>;
      if (response.ok && payload.success) {
        setBootstrapStatus(payload.data);
      }
    } finally {
      setLoadingBootstrap(false);
    }
  }, []);

  useEffect(() => {
    void refreshBootstrapStatus();
  }, [refreshBootstrapStatus]);

  const applySessionBundle = useCallback((bundle: AuthSessionBundle) => {
    accessTokenRef.current = bundle.accessToken;
    refreshTokenRef.current = bundle.refreshToken;
    setUser(bundle.user);
  }, []);

  const clearSession = useCallback(() => {
    accessTokenRef.current = null;
    refreshTokenRef.current = null;
    setUser(null);
  }, []);

  const attemptRefresh = useCallback(async (): Promise<boolean> => {
    if (!refreshTokenRef.current) {
      clearSession();
      return false;
    }
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    const promise = (async () => {
      try {
        const res = await fetch(API_ROUTES.V1.AUTH_REFRESH, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: refreshTokenRef.current }),
        });
        const payload = (await res.json()) as ApiResponse<AuthSessionBundle>;
        if (!res.ok || !payload.success) {
          clearSession();
          return false;
        }
        applySessionBundle(payload.data);
        return true;
      } catch {
        clearSession();
        return false;
      } finally {
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = promise;
    return promise;
  }, [applySessionBundle, clearSession]);

  const authFetch = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<ApiResponse<T>> => {
      const makeCall = async (token: string | null) => {
        const headers = new Headers(init?.headers ?? {});
        if (token) {
          headers.set('Authorization', `Bearer ${token}`);
        }
        if (init?.body && !headers.has('Content-Type')) {
          headers.set('Content-Type', 'application/json');
        }
        return fetch(url, { ...init, headers });
      };

      let response = await makeCall(accessTokenRef.current);
      if (response.status === 401 && refreshTokenRef.current) {
        const refreshed = await attemptRefresh();
        if (refreshed) {
          response = await makeCall(accessTokenRef.current);
        }
      }

      const payload = (await response.json()) as ApiResponse<T>;
      if (response.status === 401 && !payload.success) {
        clearSession();
      }
      return payload;
    },
    [attemptRefresh, clearSession],
  );

  const authFetchBlob = useCallback(
    async (url: string): Promise<string | null> => {
      const fetchOnce = async (token: string | null) => {
        const headers = new Headers();
        if (token) {
          headers.set('Authorization', `Bearer ${token}`);
        }
        return fetch(url, { headers });
      };

      let response = await fetchOnce(accessTokenRef.current);
      if (response.status === 401 && refreshTokenRef.current) {
        const refreshed = await attemptRefresh();
        if (refreshed) {
          response = await fetchOnce(accessTokenRef.current);
        }
      }
      if (!response.ok) return null;
      const blob = await response.blob();
      return URL.createObjectURL(blob);
    },
    [attemptRefresh],
  );

  const login = useCallback(
    async (identifier: string, password: string) => {
      const res = await fetch(API_ROUTES.V1.AUTH_LOGIN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const payload = (await res.json()) as ApiResponse<AuthSessionBundle>;
      if (!res.ok || !payload.success) {
        throw new Error(payload.success ? 'Login failed.' : payload.error.message);
      }
      applySessionBundle(payload.data);
    },
    [applySessionBundle],
  );

  const bootstrapAdmin = useCallback(
    async (input: { fullName: string; email: string; phone: string; password: string }) => {
      const res = await fetch(API_ROUTES.V1.AUTH_BOOTSTRAP_ADMIN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const payload = (await res.json()) as ApiResponse<AuthSessionBundle>;
      if (!res.ok || !payload.success) {
        throw new Error(payload.success ? 'Admin bootstrap failed.' : payload.error.message);
      }
      applySessionBundle(payload.data);
      setBootstrapStatus((prev) => (prev ? { ...prev, needsAdminSetup: false } : prev));
    },
    [applySessionBundle],
  );

  const registerEmployee = useCallback(
    async (input: {
      fullName: string;
      email: string;
      phone: string;
      password: string;
      branchName?: string;
    }) => {
      const res = await fetch(API_ROUTES.V1.AUTH_REGISTER, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const payload = (await res.json()) as ApiResponse<{ status: string; employeeCode: string }>;
      if (!res.ok || !payload.success) {
        throw new Error(payload.success ? 'Registration failed.' : payload.error.message);
      }
      return payload.data;
    },
    [],
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    const res = await fetch(API_ROUTES.V1.AUTH_FORGOT_PASSWORD, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const payload = (await res.json()) as ApiResponse<{ accepted: boolean; message: string }>;
    if (!res.ok || !payload.success) {
      throw new Error(payload.success ? 'Reset request failed.' : payload.error.message);
    }
    return payload.data.message;
  }, []);

  const resetPassword = useCallback(async (token: string, newPassword: string) => {
    const res = await fetch(API_ROUTES.V1.AUTH_RESET_PASSWORD, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword }),
    });
    const payload = (await res.json()) as ApiResponse<{ reset: boolean }>;
    if (!res.ok || !payload.success) {
      throw new Error(payload.success ? 'Password reset failed.' : payload.error.message);
    }
  }, []);

  const logout = useCallback(
    async (logoutAll = false) => {
      const token = accessTokenRef.current;
      const refreshToken = refreshTokenRef.current;
      clearSession();
      if (token) {
        await fetch(API_ROUTES.V1.AUTH_LOGOUT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ refreshToken: refreshToken ?? undefined, logoutAll }),
        }).catch(() => undefined);
      }
    },
    [clearSession],
  );

  const hasRole = useCallback(
    (code: string) => Boolean(user?.roles.includes(code)),
    [user],
  );

  const hasPermission = useCallback(
    (code: string) => {
      if (!user) return false;
      if (user.roles.includes('SUPER_ADMIN')) return true;
      return user.permissions.includes(code);
    },
    [user],
  );

  return (
    <EnterpriseAuthContext.Provider
      value={{
        user,
        bootstrapStatus,
        loadingBootstrap,
        isAuthenticated: Boolean(user),
        hasPermission,
        hasRole,
        login,
        bootstrapAdmin,
        registerEmployee,
        requestPasswordReset,
        resetPassword,
        logout,
        authFetch,
        authFetchBlob,
        refreshBootstrapStatus,
      }}
    >
      {children}
    </EnterpriseAuthContext.Provider>
  );
}

export function useEnterpriseAuth() {
  const ctx = useContext(EnterpriseAuthContext);
  if (!ctx) {
    throw new Error('useEnterpriseAuth must be used inside EnterpriseAuthProvider.');
  }
  return ctx;
}
