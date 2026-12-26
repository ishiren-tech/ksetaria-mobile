import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

import { portalDiveSound } from '@/lib/sounds';

/*
 * Two things about getting into the app, both kept in memory only:
 *
 * - Whether the person has tapped "Start Journey" since the app launched, so
 *   every launch opens on the Start screen, signed in or not.
 * - The portal sign-in plays, as on ksetaria-web (AuthPage enterApp,
 *   SkyGateBackground): the portal draws closer while the credentials are
 *   checked ('zooming'), then, once they are accepted, the sky rushes into it
 *   and fades to black ('diving'). The root layout keeps the auth screens up until
 *   the portal is back to 'idle', so the dive is never cut short by the app
 *   taking over the moment the sign-in lands.
 */

/** ksetaria-web/src/data/siteBackdrop.js; the dive's sound is made to last with it (make-portal-dive.py). */
export const PORTAL_GROW_MS = 1300;
export const PORTAL_DIVE_MS = 1150;

export type PortalPhase = 'idle' | 'zooming' | 'diving';

type JourneyContextValue = {
  started: boolean;
  /**
   * Leaves the Start screen. With `dive`, for someone already signed in, the
   * portal dives first and the journey only counts as started once it has,
   * so the app does not take over mid-dive.
   */
  start: (options?: { dive?: boolean }) => Promise<void>;
  portal: PortalPhase;
  /**
   * Runs a sign-in through the portal. Rejects with the sign-in's own error,
   * the portal going back to rest; resolves once the dive is over.
   */
  enterThroughPortal: (signIn: () => Promise<void>) => Promise<void>;
};

const JourneyContext = createContext<JourneyContextValue | null>(null);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function JourneyProvider({ children }: { children: ReactNode }) {
  const [started, setStarted] = useState(false);
  const [portal, setPortal] = useState<PortalPhase>('idle');
  const reduceMotion = useReducedMotion();

  const start = useCallback(
    async ({ dive = false }: { dive?: boolean } = {}) => {
      if (dive && !reduceMotion) {
        setPortal('diving');
        portalDiveSound();
        await wait(PORTAL_DIVE_MS);
      }
      // Batched: the app takes over in one step, never seeing a started
      // journey with the portal still mid-dive.
      setStarted(true);
      setPortal('idle');
    },
    [reduceMotion]
  );

  const enterThroughPortal = useCallback(
    async (signIn: () => Promise<void>) => {
      // Motion turned down: sign in without waiting on an animation nobody sees.
      if (reduceMotion) {
        await signIn();
        return;
      }

      // Started with the request rather than after it, so the portal is
      // already on its way while the credentials are checked.
      const grownAt = Date.now();
      setPortal('zooming');
      try {
        await signIn();
      } catch (error) {
        setPortal('idle');
        throw error;
      }

      // A quick sign-in waits out the rest of the grow, so the dive always
      // starts from the full portal.
      await wait(Math.max(0, PORTAL_GROW_MS - (Date.now() - grownAt)));
      setPortal('diving');
      portalDiveSound();
      await wait(PORTAL_DIVE_MS);
      setPortal('idle');
    },
    [reduceMotion]
  );

  const value = useMemo(
    () => ({ started, start, portal, enterThroughPortal }),
    [started, start, portal, enterThroughPortal]
  );
  return <JourneyContext.Provider value={value}>{children}</JourneyContext.Provider>;
}

export function useJourney(): JourneyContextValue {
  const context = useContext(JourneyContext);
  if (!context) throw new Error('useJourney must be used inside JourneyProvider');
  return context;
}
