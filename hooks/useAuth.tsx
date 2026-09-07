import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../services/supabase/client';
import { isDevMode } from '../utils/devMode';
import { DEV_USER } from '../dev/fixtures';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
}

const DEV_AUTH_USER: User = {
  id: DEV_USER.id,
  email: DEV_USER.email,
  app_metadata: {},
  user_metadata: { full_name: DEV_USER.full_name },
  aud: 'authenticated',
  created_at: DEV_USER.created_at,
} as User;

const DEV_SESSION: Session = {
  access_token: 'dev-mode-token',
  refresh_token: 'dev-mode-refresh',
  expires_in: 3600,
  token_type: 'bearer',
  user: DEV_AUTH_USER,
} as Session;

const AuthContext = createContext<AuthContextValue>({ session: null, user: null, isLoading: true });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(isDevMode ? DEV_SESSION : null);
  const [isLoading, setIsLoading] = useState(!isDevMode);

  useEffect(() => {
    if (isDevMode) return;

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setIsLoading(false);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => subscription.subscription.unsubscribe();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ session, user: session?.user ?? null, isLoading }),
    [session, isLoading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
