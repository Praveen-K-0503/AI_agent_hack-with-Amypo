import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import axios from "axios";
import { getApiUrl } from "../config";

// ── Types ────────────────────────────────────────────────────────────────────
export interface Operator {
  id: string;
  username: string;
  full_name?: string | null;
  email?: string | null;
  department?: string | null;
  phone?: string | null;
  role: string;
  is_active?: boolean;
  permissions?: string[];
}

interface AuthContextType {
  token: string | null;
  operator: Operator | null;
  permissions: string[];
  hasPermission: (permission: string) => boolean;
  isLoading: boolean;
  isDemoMode: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<string | null>;
  /** Directly inject token+operator (used by LoginPage after real API auth) */
  setSession: (token: string, operator: Operator) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

axios.defaults.withCredentials = true;

export function AuthProvider({ children }: { children: ReactNode }) {
  // Access token is kept strictly in memory (never stored in localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [operator, setOperator] = useState<Operator | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);

  const applyAccessToken = useCallback((newToken: string | null) => {
    setToken(newToken);
    if (newToken) {
      axios.defaults.headers.common["Authorization"] = `Bearer ${newToken}`;
    } else {
      delete axios.defaults.headers.common["Authorization"];
    }
  }, []);

  const clearSession = useCallback(() => {
    applyAccessToken(null);
    setOperator(null);
    // Clean up any legacy token previously saved in localStorage
    localStorage.removeItem("operator_token");
  }, [applyAccessToken]);

  const refreshSession = useCallback(async (): Promise<string | null> => {
    if (refreshPromiseRef.current) return refreshPromiseRef.current;

    const task = (async () => {
      try {
        const res = await fetch(getApiUrl("/api/v1/operator/refresh"), {
          method: "POST",
          credentials: "include",
        });
        if (!res.ok) {
          clearSession();
          return null;
        }
        const data = await res.json();
        const newAccessToken: string = data.access_token;
        applyAccessToken(newAccessToken);

        const profileRes = await fetch(getApiUrl("/api/v1/operator/me"), {
          headers: { Authorization: `Bearer ${newAccessToken}` },
          credentials: "include",
        });
        if (!profileRes.ok) {
          clearSession();
          return null;
        }
        const profile: Operator = await profileRes.json();
        setOperator(profile);
        return newAccessToken;
      } catch {
        clearSession();
        return null;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = task;
    return task;
  }, [applyAccessToken, clearSession]);

  // ── Restore session on mount via HttpOnly refresh cookie ──────────────────
  useEffect(() => {
    localStorage.removeItem("operator_token");
    refreshSession().finally(() => setIsLoading(false));
  }, [refreshSession]);

  // ── Axios 401 refresh interceptor (never logs out on 403 Forbidden) ───────
  useEffect(() => {
    const interceptorId = axios.interceptors.response.use(
      (res) => res,
      async (error) => {
        const status = error?.response?.status;
        const originalRequest = error?.config;
        const url: string = originalRequest?.url || "";

        const isAuthEndpoint =
          url.includes("/api/v1/operator/login") ||
          url.includes("/api/v1/operator/refresh") ||
          url.includes("/api/v1/operator/register");

        if (status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
          originalRequest._retry = true;
          const freshToken = await refreshSession();
          if (freshToken) {
            originalRequest.headers = originalRequest.headers || {};
            originalRequest.headers["Authorization"] = `Bearer ${freshToken}`;
            return axios(originalRequest);
          }
        }
        return Promise.reject(error);
      }
    );

    return () => {
      axios.interceptors.response.eject(interceptorId);
    };
  }, [refreshSession]);

  // ── Login strictly against backend JWT + HttpOnly refresh cookie ──────────
  const login = async (username: string, password: string): Promise<void> => {
    const fd = new URLSearchParams();
    fd.append("username", username);
    fd.append("password", password);

    const res = await fetch(getApiUrl("/api/v1/operator/login"), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: fd,
      credentials: "include",
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || "Invalid username or password");
    }

    const data = await res.json();
    const accessToken: string = data.access_token;

    // Fast path: use operator profile returned directly by /login (avoids extra round-trip)
    let profile: Operator;
    if (data.operator) {
      profile = data.operator as Operator;
    } else {
      const profileRes = await fetch(getApiUrl("/api/v1/operator/me"), {
        headers: { Authorization: `Bearer ${accessToken}` },
        credentials: "include",
      });
      if (!profileRes.ok) {
        throw new Error("Failed to load operator profile");
      }
      profile = await profileRes.json();
    }

    localStorage.removeItem("operator_token");
    applyAccessToken(accessToken);
    setOperator(profile);
  };

  // ── setSession: called by LoginPage after real API auth ──────────────────
  const setSession = (newToken: string, newOp: Operator) => {
    localStorage.removeItem("operator_token");
    applyAccessToken(newToken);
    setOperator(newOp);
  };

  // ── Logout: revoke refresh session + access JTI server-side ──────────────
  const logout = async () => {
    try {
      if (token) {
        await fetch(getApiUrl("/api/v1/operator/logout"), {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          credentials: "include",
        });
      }
    } catch {
      // Clear local session even if backend is unreachable
    } finally {
      clearSession();
    }
  };

  const permissions = operator?.permissions ?? [];
  const hasPermission = useCallback(
    (permission: string) => permissions.includes(permission),
    [permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        token,
        operator,
        permissions,
        hasPermission,
        isLoading,
        isDemoMode: false,
        login,
        logout,
        refreshSession,
        setSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

/** Pre-configured development/demo accounts — authenticated strictly via the real backend JWT API */
export const DEMO_CREDENTIALS = [
  { username: "admin",   password: "admin",    role: "Admin",    desc: "System Administrator — full SecOps & firewall controls" },
  { username: "judge",   password: "judge123", role: "Reviewer", desc: "Security Reviewer — approve or reject pending actions" },
  { username: "analyst", password: "analyst",  role: "Analyst",  desc: "Security Analyst — simulate actions, export logs & incidents" },
  { username: "demo",    password: "demo",     role: "Viewer",   desc: "Read-Only Viewer — live dashboard & Q&A monitoring" },
  { username: "student", password: "student",  role: "Viewer",   desc: "Student User — academic advising & placement simulator" },
];
