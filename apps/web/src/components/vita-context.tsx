'use client';

import type { ApiClient, AuthProfile } from '@vita/core';
import { createContext, useContext } from 'react';

export interface VitaContextValue {
  client: ApiClient;
  profile: AuthProfile | null;
  /** Stores the signed-in profile and opens `nextPath`. */
  signIn: (profile: AuthProfile, nextPath: string) => void;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  /** Leaves the setup screen for login after the one-time password is copied. */
  continueAfterSetup: () => void;
}

export const VitaContext = createContext<VitaContextValue | null>(null);

export function useVita(): VitaContextValue {
  const value = useContext(VitaContext);
  if (value === null) {
    throw new Error('useVita must be used within AuthGate.');
  }
  return value;
}

export function useSession(): VitaContextValue & { profile: AuthProfile } {
  const value = useVita();
  if (value.profile === null) {
    throw new Error('useSession must be used on a signed-in page.');
  }
  return { ...value, profile: value.profile };
}
