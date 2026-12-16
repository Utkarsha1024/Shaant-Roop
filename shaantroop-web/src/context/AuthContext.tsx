"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { API_BASE_URL } from "@/lib/apiFetch";
import type { UserDTO } from "@/lib/types";

interface AuthContextValue {
  user: UserDTO | null;
  isLoading: boolean;
  login: (user: UserDTO, token: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const USER_KEY = "shaantroop_user";

function setAdminRouteCookie(isAdmin: boolean) {
  if (typeof document === "undefined") return;
  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "; Secure"
      : "";

  if (isAdmin) {
    document.cookie = `shaantroop_admin=1; path=/; max-age=86400; SameSite=Lax${secure}`;
  } else {
    document.cookie = `shaantroop_admin=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax${secure}`;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<UserDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Hydrate user from localStorage on first mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserDTO;
        setUser(parsed);
        setAdminRouteCookie(parsed.role === "ADMIN");
      } else {
        setAdminRouteCookie(false);
      }
    } catch {
      setAdminRouteCookie(false);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const login = useCallback((userData: UserDTO, token: string) => {
    localStorage.setItem(USER_KEY, JSON.stringify(userData));
    localStorage.setItem("shaantroop_token", token);
    setAdminRouteCookie(userData.role === "ADMIN");
    setUser(userData);
  }, []);

  const logout = useCallback(() => {
    // Expire the backend HttpOnly JWT cookie on Render
    fetch(`${API_BASE_URL}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
    }).catch(() => {
      // Proceed with local cleanup even if backend is waking up
    });

    // Clear frontend routing cookies and local storage state
    setAdminRouteCookie(false);
    document.cookie =
      "shaantroop_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem("shaantroop_token");

    setUser(null);
    router.push("/login");
  }, [router]);

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}