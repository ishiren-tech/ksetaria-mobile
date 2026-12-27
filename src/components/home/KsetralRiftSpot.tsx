import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { useSignedInUser } from '@/auth/AuthProvider';
import { TypewriterMessagePopup } from '@/components/app/TypewriterMessagePopup';
import { activeFamiliarKey, getActiveFamiliar, type ActiveFamiliar } from '@/lib/familiar';

import { FamiliarAtHome, type SpotLayout } from '@/components/familiar/FamiliarAtHome';
import { useFamiliarChat } from '@/components/familiar/FamiliarChatProvider';
import { KsetralRiftReveal, type Rect } from '@/components/familiar/KsetralRiftReveal';
import { DEFAULT_FAMILIAR_NAME } from '@/lib/familiar';

import { KsetralRiftScene } from './KsetralRiftScene';

/*
 * The familiar's spot on Home, after ksetaria-web's KsetralRift widget. It
 * fills whatever cell Home gives it (the top row's left half, where the web
 * has its clock), with no card of its own, so the rift or the familiar floats
 * on the page.
 *
 * Below the rank that unlocks the first familiar it holds the Ksetral Rift,
 * and tapping it says the user's rank is too low to investigate. At that rank
 * the rift stirs, and the user is told so once per sign-in; tapping it then
 * brings the familiar out (the reveal), and from then on the familiar lives
 * here.
 *
 * Home leaves this out when the user hides the Rift / Familiar in Settings.
 */

const MESSAGE_TITLE = 'NOTIFICATION';
const CLOSED_PARAGRAPHS = ['Your Adventurer Rank is too low to investigate the Ksetral Rift.'];
const STIRRING_PARAGRAPHS = [
  'Something strange is happening to the Ksetral Rift... Click on it to investigate!',
];
const STIRRING_FRENZY = 0.22;

export type SpotView = 'loading' | 'locked' | 'stirring' | 'familiar';

/** The web's getSpotView: which of the spot's states to show. */
export function getSpotView(
  familiar: ActiveFamiliar | null | undefined,
  isError: boolean,
  hasRevealed: boolean
): SpotView {
  if (familiar === undefined) return isError ? 'familiar' : 'loading';
  if (familiar === null) return 'locked';
  return familiar.hasIntroduced || hasRevealed ? 'familiar' : 'stirring';
}

/** Users already told this sign-in that their rift is stirring. */
const stirringNoticed = new Set<string>();

export function KsetralRiftSpot() {
  const { user } = useSignedInUser();
  const familiarQuery = useQuery({
    queryKey: activeFamiliarKey(user.userId),
    queryFn: () => getActiveFamiliar(user.userId),
    refetchOnMount: 'always',
    retry: 1,
  });
  const [hasRevealed, setHasRevealed] = useState(false);
  // The reveal under way: where it started.
  const [reveal, setReveal] = useState<Rect | null>(null);
  const spotRef = useRef<ComponentRef<typeof View>>(null);
  const [layout, setLayout] = useState<SpotLayout | null>(null);
  const view = getSpotView(familiarQuery.data, familiarQuery.isError, hasRevealed);

  // Once per sign-in, tell a user whose familiar waits in the rift.
  const [message, setMessage] = useState<'locked' | 'stirring' | null>(null);
  if (view === 'stirring' && !stirringNoticed.has(user.userId)) {
    stirringNoticed.add(user.userId);
    setMessage('stirring');
  }

  const measureSpot = useCallback(
    () =>
      new Promise<Rect | null>((resolve) => {
        if (!spotRef.current) return resolve(null);
        spotRef.current.measureInWindow((x, y, width, height) =>
          resolve(width ? { x, y, width, height } : null)
        );
      }),
    []
  );

  // The chat brings her forward from here, so it needs to find her; but only
  // while Home is on screen. On any other page, even with Home still mounted
  // under it, she has no spot to go back to and leaves off the side instead.
  const { setHomeSpotMeasure } = useFamiliarChat();
  const isFocused = useIsFocused();
  const showsFamiliar = view === 'familiar' && isFocused;
  useEffect(() => {
    if (!showsFamiliar) return;
    setHomeSpotMeasure(measureSpot);
    return () => setHomeSpotMeasure(null);
  }, [showsFamiliar, measureSpot, setHomeSpotMeasure]);

  async function onPress() {
    if (view === 'locked') return setMessage('locked');
    if (view !== 'stirring' || reveal) return;
    setMessage(null);
    const rect = await measureSpot();
    if (rect) setReveal(rect);
  }

  // The rift leaves its spot for the reveal, so it is never shown twice.
  const isRift = (view === 'locked' || view === 'stirring') && !reveal;
  const familiarName = familiarQuery.data?.name ?? DEFAULT_FAMILIAR_NAME;

  return (
    <>
      <View
        ref={spotRef}
        collapsable={false}
        pointerEvents="box-none"
        style={styles.spot}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          spotRef.current?.measureInWindow((x) => setLayout({ width, height, x }));
        }}>
        {isRift && layout ? (
          <Pressable
            onPress={() => void onPress()}
            accessibilityRole="button"
            accessibilityLabel="Ksetral Rift"
            style={StyleSheet.absoluteFill}>
            <KsetralRiftScene
              frenzy={view === 'stirring' ? STIRRING_FRENZY : 0}
              // inset: -8% -12% -4% -8%
              style={{
                position: 'absolute',
                top: -layout.height * 0.08,
                right: -layout.width * 0.12,
                bottom: -layout.height * 0.04,
                left: -layout.width * 0.08,
              }}
            />
          </Pressable>
        ) : null}
        {view === 'familiar' && layout ? (
          <FamiliarAtHome
            familiar={familiarQuery.data}
            isFamiliarSettled={familiarQuery.isFetchedAfterMount || familiarQuery.isError}
            spot={layout}
            // The reveal has just flown her in; she needs no second entrance.
            enter={!hasRevealed}
          />
        ) : null}
      </View>

      {reveal ? (
        <KsetralRiftReveal
          fromRect={reveal}
          getHomeRect={measureSpot}
          familiarName={familiarName}
          rarityLabel={familiarQuery.data?.rarityLabel}
          quote={familiarQuery.data?.dialogs?.revealQuote}
          onDone={() => {
            setHasRevealed(true);
            setReveal(null);
          }}
        />
      ) : null}

      <TypewriterMessagePopup
        visible={message !== null}
        onClose={() => setMessage(null)}
        title={MESSAGE_TITLE}
        paragraphs={message === 'stirring' ? STIRRING_PARAGRAPHS : CLOSED_PARAGRAPHS}
        icon={message === 'stirring' ? { ios: 'sparkles', android: 'auto_awesome' } : undefined}
      />
    </>
  );
}

const styles = StyleSheet.create({
  spot: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
});
