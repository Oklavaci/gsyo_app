import React, { createContext, useContext, useMemo, useState } from 'react';
import type { AssetClass } from '../types/database';

export interface DraftMember {
  email: string;
  isAdmin: boolean;
}

export interface DraftMandateLimit {
  assetClass: AssetClass;
  minimumPercentage: number; // 0..1
  maximumPercentage: number; // 0..1
}

export interface ClubOnboardingDraft {
  name: string;
  description: string;
  startDate: string; // ISO date
  members: DraftMember[];
  recommendedMonthlyAmount: string;
  maximumMonthlyAmount: string;
  contributionDay: string;
  lockPeriodMonths: string;
  mandateLimits: DraftMandateLimit[];
  singleAssetMaxPercentage: number;
  managerEmail: string | null; // null = the creator remains manager
  distributionPercentage: number; // 0..1
  nextDistributionDate: string;
  governanceRules: { strategyAmendment: number; managerChange: number; newMember: number; protocolChange: number };
  protocolVersion: string;
}

export const DEFAULT_DRAFT: ClubOnboardingDraft = {
  name: '',
  description: '',
  startDate: new Date().toISOString().slice(0, 10),
  members: [],
  recommendedMonthlyAmount: '5000',
  maximumMonthlyAmount: '10000',
  contributionDay: '1',
  lockPeriodMonths: '12',
  mandateLimits: [
    { assetClass: 'STOCK', minimumPercentage: 0.1, maximumPercentage: 0.4 },
    { assetClass: 'FUND', minimumPercentage: 0.2, maximumPercentage: 0.6 },
    { assetClass: 'GOLD', minimumPercentage: 0.1, maximumPercentage: 0.3 },
    { assetClass: 'BOND', minimumPercentage: 0, maximumPercentage: 0.3 },
    { assetClass: 'CASH', minimumPercentage: 0, maximumPercentage: 0.3 },
  ],
  singleAssetMaxPercentage: 0.1,
  managerEmail: null,
  distributionPercentage: 0.25,
  nextDistributionDate: new Date(new Date().getFullYear() + 1, 0, 1).toISOString().slice(0, 10),
  governanceRules: { strategyAmendment: 4 / 6, managerChange: 4 / 6, newMember: 1, protocolChange: 1 },
  protocolVersion: '1.0',
};

interface OnboardingContextValue {
  draft: ClubOnboardingDraft;
  update: (patch: Partial<ClubOnboardingDraft>) => void;
  reset: () => void;
}

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

export function ClubOnboardingProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState<ClubOnboardingDraft>(DEFAULT_DRAFT);

  const value = useMemo<OnboardingContextValue>(
    () => ({
      draft,
      update: (patch) => setDraft((prev) => ({ ...prev, ...patch })),
      reset: () => setDraft(DEFAULT_DRAFT),
    }),
    [draft]
  );

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useClubOnboarding(): OnboardingContextValue {
  const ctx = useContext(OnboardingContext);
  if (!ctx) throw new Error('useClubOnboarding must be used within a ClubOnboardingProvider');
  return ctx;
}
