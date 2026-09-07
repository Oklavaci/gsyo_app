import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { listMyClubs } from '../services/clubs/clubsService';
import type { ClubRow, MembershipRow } from '../types/database';
import { useAuth } from './useAuth';

const LAST_CLUB_STORAGE_KEY = 'gsyo:lastActiveClubId';

interface ActiveClubContextValue {
  clubs: { club: ClubRow; membership: MembershipRow }[];
  activeClub: ClubRow | null;
  activeMembership: MembershipRow | null;
  isManager: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  error: string | null;
  setActiveClubId: (clubId: string) => void;
  refresh: () => Promise<void>;
}

const ActiveClubContext = createContext<ActiveClubContextValue | null>(null);

export function ActiveClubProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [clubs, setClubs] = useState<{ club: ClubRow; membership: MembershipRow }[]>([]);
  const [activeClubId, setActiveClubIdState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setClubs([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const result = await listMyClubs(user.id);
      setClubs(result);
      const storedId = await AsyncStorage.getItem(LAST_CLUB_STORAGE_KEY);
      const preferred = result.find((r) => r.club.id === storedId) ?? result[0];
      setActiveClubIdState(preferred?.club.id ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load clubs');
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const setActiveClubId = useCallback((clubId: string) => {
    setActiveClubIdState(clubId);
    AsyncStorage.setItem(LAST_CLUB_STORAGE_KEY, clubId).catch(() => undefined);
  }, []);

  const active = clubs.find((c) => c.club.id === activeClubId) ?? null;

  const value = useMemo<ActiveClubContextValue>(
    () => ({
      clubs,
      activeClub: active?.club ?? null,
      activeMembership: active?.membership ?? null,
      isManager: active?.membership.role === 'MANAGER' && active?.membership.status === 'ACTIVE',
      isAdmin: Boolean(active?.membership.is_admin) && active?.membership.status === 'ACTIVE',
      isLoading,
      error,
      setActiveClubId,
      refresh,
    }),
    [clubs, active, isLoading, error, setActiveClubId, refresh]
  );

  return <ActiveClubContext.Provider value={value}>{children}</ActiveClubContext.Provider>;
}

export function useActiveClub(): ActiveClubContextValue {
  const ctx = useContext(ActiveClubContext);
  if (!ctx) throw new Error('useActiveClub must be used within an ActiveClubProvider');
  return ctx;
}
