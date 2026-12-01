import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { api } from "../lib/api";
import type { UserWorkspaceResponse } from "../types";

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  workspaceInfo: UserWorkspaceResponse | null;
  authLoading: boolean;
  workspaceError: string | null;
  refreshWorkspace: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [workspaceInfo, setWorkspaceInfo] = useState<UserWorkspaceResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async (activeSession: Session | null) => {
    if (!activeSession) {
      setWorkspaceInfo(null);
      setWorkspaceError(null);
      return;
    }
    try {
      setWorkspaceError(null);
      const me = await api.getWorkspaceMe();
      setWorkspaceInfo(me);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : "Failed to load workspace.");
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      await loadWorkspace(data.session);
      if (mounted) setAuthLoading(false);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      void loadWorkspace(nextSession);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadWorkspace]);

  const refreshWorkspace = useCallback(async () => {
    await loadWorkspace(session);
  }, [loadWorkspace, session]);

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setWorkspaceInfo(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        workspaceInfo,
        authLoading,
        workspaceError,
        refreshWorkspace,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
