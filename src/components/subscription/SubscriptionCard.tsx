import { BlurView } from 'expo-blur';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text as RNText,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { Pressable } from '@/components/Pressable';
import { useAuth, useSignedInUser } from '@/auth/AuthProvider';
import {
  FullPageModal,
  FullPageScreen,
  PageHeaderIcon,
  PageTitleHeader,
  usePageBottomPadding,
} from '@/components/app/FullPage';
import { Icon, Text } from '@/components/ui';
import {
  BILLING_CANCEL_CONFIRM_LABEL,
  BILLING_CANCEL_CONFIRM_MESSAGE,
  BILLING_CANCEL_CONFIRM_TITLE,
  BILLING_CANCEL_FAILED_MESSAGE,
  BILLING_KEEP_LABEL,
  BILLING_PORTAL_CTA,
  BILLING_PORTAL_FAILED_MESSAGE,
  BILLING_RESUME_CTA,
  BILLING_RESUME_FAILED_MESSAGE,
  BILLING_RESUMED_MESSAGE,
  BILLING_START_FAILED_MESSAGE,
  PRO_CANCELLED_CTA,
  PRO_CANCELLED_NOTES,
  PRO_CANCELLED_TITLE,
  PRO_CELEBRATION_CTA,
  PRO_CELEBRATION_PERKS,
  PRO_CELEBRATION_SUBTITLE,
  PRO_CELEBRATION_TITLE,
  SUBSCRIPTION_CLOSE_LABEL,
  SUBSCRIPTION_CURRENT_BADGE,
  SUBSCRIPTION_CURRENT_CTA,
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_SUBSCRIBE_CTA,
  SUBSCRIPTION_SUBTITLE,
  SUBSCRIPTION_TITLE,
  SUBSCRIPTION_UNSUBSCRIBE_CTA,
  billingEndsOnLabel,
  phraseParts,
  planRows,
  proCancelledSubtitle,
  type FeatureIcon,
  type SubscriptionPlan,
} from '@/data/subscriptionPlans';
import {
  cancelSubscription,
  createCheckoutSession,
  createPortalSession,
  getBilling,
  resumeSubscription,
  type BillingSummary,
} from '@/lib/api';
import { Subscription, SubscriptionLabel, type SubscriptionValue } from '@/lib/types';
import { fonts, palettes, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * ksetaria-web's SubscriptionCard, as a full page in Profile's design
 * (FullPage): the title over the grey banner, then the two plans stacked, each
 * a plain list of what it includes. The plan you are on wears the rotating neon ring with an aurora
 * rising from its bottom edge. Subscribing and managing billing open Stripe's
 * own pages in an in-app browser, as the web leaves for them; the summary is
 * read again once that browser closes. Cancelling and resuming happen here.
 *
 * The web's SubscriptionOutcomeCard (crown, sparks, the list of what you keep
 * or gain) opens over the plans after a cancellation, and after a checkout
 * that turned the account Pro.
 */

const ICONS: Record<
  FeatureIcon,
  { ios: Parameters<typeof Icon>[0]['ios']; android: Parameters<typeof Icon>[0]['android'] }
> = {
  log: { ios: 'doc.text', android: 'description' },
  bell: { ios: 'bell', android: 'notifications' },
  note: { ios: 'note.text', android: 'sticky_note_2' },
  calendar: { ios: 'calendar', android: 'date_range' },
  sparkle: { ios: 'sparkles', android: 'auto_awesome' },
  chart: { ios: 'chart.bar', android: 'bar_chart' },
  history: { ios: 'clock.arrow.circlepath', android: 'history' },
  calendarDays: { ios: 'calendar.badge.clock', android: 'calendar_month' },
  insight: { ios: 'lightbulb', android: 'lightbulb' },
  routine: { ios: 'repeat', android: 'repeat' },
  gem: { ios: 'diamond', android: 'diamond' },
};

/** Stripe's redirect can beat its own webhook, so the summary is read a few times. */
const ACTIVATION_ATTEMPTS = 4;
const ACTIVATION_RETRY_MS = 1500;

type Outcome = { kind: 'upgraded' } | { kind: 'cancelled'; endsOn: string | null };

export function SubscriptionCard({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <FullPageModal visible={visible} onClose={onClose}>
      {/* Mounted while open only, so the summary is asked for each time the page opens. */}
      <SubscriptionContent onClose={onClose} />
    </FullPageModal>
  );
}

/** The space either side of the plan in view; the next plan shows in what's left. */
const PLAN_SIDE = 24;
const PLAN_GAP = 12;

function errorText(caught: unknown, fallback: string) {
  return caught instanceof Error && caught.message ? caught.message : fallback;
}

function SubscriptionContent({ onClose }: { onClose: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const { user } = useSignedInUser();
  const { setSubscription } = useAuth();
  const [billing, setBilling] = useState<BillingSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const mounted = useRef(true);
  const bottomPadding = usePageBottomPadding(17.6);
  const { width: screenWidth } = useWindowDimensions();
  const planWidth = screenWidth - PLAN_SIDE * 2;
  const planSnap = planWidth + PLAN_GAP;
  const plansRef = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** A summary is the server's word on the tier, so the rest of the app follows it. */
  function accept(summary: BillingSummary) {
    if (!mounted.current) return;
    setBilling(summary);
    setSubscription(summary.subscription as SubscriptionValue);
  }

  // The signed-in tier is only as fresh as sign-in and can't say whether a
  // cancellation is pending, so ask each time. The card works from the session
  // alone if this fails.
  useEffect(() => {
    getBilling(user.userId)
      .then(accept)
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.userId]);

  const subscription = billing?.subscription ?? user.subscription;
  const currentPlanLabel = SubscriptionLabel[Number(subscription)] ?? '';
  const isCancelPending = Boolean(billing?.cancelAtPeriodEnd);

  // Always on the plan you're on: when the page opens, and again if the
  // summary turns out to say a different plan than sign-in did.
  const currentIndex = Math.max(
    0,
    SUBSCRIPTION_PLANS.findIndex((plan) => plan.label === currentPlanLabel)
  );
  const [page, setPage] = useState(currentIndex);
  const [focusedIndex, setFocusedIndex] = useState(currentIndex);
  if (focusedIndex !== currentIndex) {
    setFocusedIndex(currentIndex);
    setPage(currentIndex);
  }
  function focusCurrent(animated: boolean) {
    plansRef.current?.scrollTo({ x: currentIndex * planSnap, animated });
  }
  useEffect(() => {
    plansRef.current?.scrollTo({ x: currentIndex * planSnap, animated: true });
  }, [currentIndex, planSnap]);

  async function resume() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      accept(await resumeSubscription(user.userId));
      setMessage({ text: BILLING_RESUMED_MESSAGE, error: false });
    } catch (caught) {
      setMessage({ text: errorText(caught, BILLING_RESUME_FAILED_MESSAGE), error: true });
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  async function cancel() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const summary = await cancelSubscription(user.userId);
      accept(summary);
      // The outcome card says when Pro ends; one acknowledgement is enough.
      setOutcome({ kind: 'cancelled', endsOn: summary?.currentPeriodEnd ?? null });
    } catch (caught) {
      setMessage({ text: errorText(caught, BILLING_CANCEL_FAILED_MESSAGE), error: true });
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  function confirmThenCancel() {
    Alert.alert(BILLING_CANCEL_CONFIRM_TITLE, BILLING_CANCEL_CONFIRM_MESSAGE, [
      { text: BILLING_KEEP_LABEL, style: 'cancel' },
      { text: BILLING_CANCEL_CONFIRM_LABEL, style: 'destructive', onPress: () => void cancel() },
    ]);
  }

  /**
   * Checkout and the billing portal are Stripe's own pages. The tier is granted
   * by Stripe's webhook, not by the return trip, so the summary is read again
   * once the browser closes.
   */
  async function openStripe(
    createSession: (userId: string) => Promise<{ url: string }>,
    failure: string,
    isCheckout: boolean
  ) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const wasPro = Number(subscription) >= Subscription.Pro;
    try {
      const { url } = await createSession(user.userId);
      await WebBrowser.openBrowserAsync(url);
    } catch (caught) {
      setMessage({ text: errorText(caught, failure), error: true });
      if (mounted.current) setBusy(false);
      return;
    }

    const attempts = isCheckout && !wasPro ? ACTIVATION_ATTEMPTS : 1;
    for (let attempt = 0; attempt < attempts && mounted.current; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, ACTIVATION_RETRY_MS));
      try {
        const summary = await getBilling(user.userId);
        accept(summary);
        if (summary.subscription >= Subscription.Pro) {
          if (!wasPro && mounted.current) setOutcome({ kind: 'upgraded' });
          break;
        }
      } catch {
        break;
      }
    }
    if (mounted.current) setBusy(false);
  }

  return (
    <View style={styles.screen}>
      <FullPageScreen
        label={SUBSCRIPTION_TITLE}
        actions={
          <PageHeaderIcon
            ios="xmark"
            android="close"
            label={SUBSCRIPTION_CLOSE_LABEL}
            onPress={onClose}
          />
        }>
        {/* The title scrolls away with the plans, as Profile's hero does. */}
        <ScrollView
          style={styles.body}
          contentContainerStyle={bottomPadding}
          showsVerticalScrollIndicator={false}>
          <PageTitleHeader>
            <TitleText text={SUBSCRIPTION_TITLE} />
            <Text style={styles.subtitle}>{SUBSCRIPTION_SUBTITLE}</Text>
          </PageTitleHeader>
          {/* The plans side by side, a swipe apart; it opens on the one you're on. */}
          <ScrollView
            ref={plansRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={planSnap}
            decelerationRate="fast"
            disableIntervalMomentum
            contentOffset={{ x: currentIndex * planSnap, y: 0 }}
            onLayout={() => focusCurrent(false)}
            onMomentumScrollEnd={(event) =>
              setPage(Math.round(event.nativeEvent.contentOffset.x / planSnap))
            }
            contentContainerStyle={styles.plans}
            accessibilityLabel="Plans">
            {SUBSCRIPTION_PLANS.map((plan) => {
              const isCurrent = plan.label === currentPlanLabel;
              // The action belongs to the plan it acts on: Pro carries every
              // state and Free has none of its own. Once a cancellation is
              // pending the offer flips to keeping the plan.
              let action: PlanAction | null = null;
              if (plan.featured && isCurrent && isCancelPending) {
                action = { label: BILLING_RESUME_CTA, tone: 'join', onPress: () => void resume() };
              } else if (plan.featured && isCurrent) {
                action = {
                  label: SUBSCRIPTION_UNSUBSCRIBE_CTA,
                  tone: 'leave',
                  onPress: confirmThenCancel,
                };
              } else if (plan.featured) {
                action = {
                  label: SUBSCRIPTION_SUBSCRIBE_CTA,
                  tone: 'join',
                  arrow: true,
                  onPress: () =>
                    void openStripe(createCheckoutSession, BILLING_START_FAILED_MESSAGE, true),
                };
              }
              const badge = isCurrent
                ? isCancelPending && billing?.currentPeriodEnd
                  ? billingEndsOnLabel(billing.currentPeriodEnd)
                  : SUBSCRIPTION_CURRENT_BADGE
                : null;

              return (
                <View key={plan.id} style={{ width: planWidth }}>
                  <PlanCard
                    plan={plan}
                    current={isCurrent}
                    badge={badge}
                    ending={isCurrent && isCancelPending}
                    action={action}
                    busy={busy}
                  />
                </View>
              );
            })}
          </ScrollView>

          <View style={styles.dots} accessibilityElementsHidden>
            {SUBSCRIPTION_PLANS.map((plan, index) => (
              <View key={plan.id} style={[styles.dot, index === page && styles.dotActive]} />
            ))}
          </View>

          <View style={styles.bodyContent}>
            {message ? (
              <Text
                style={[styles.message, message.error && styles.messageError]}
                accessibilityLiveRegion="polite">
                {message.text}
              </Text>
            ) : null}

            {/* Cards and invoices still live in Stripe's portal: an account action,
                so it sits under both plans rather than inside one. */}
            {billing?.hasBillingAccount ? (
              <Pressable
                onPress={() =>
                  void openStripe(createPortalSession, BILLING_PORTAL_FAILED_MESSAGE, false)
                }
                disabled={busy}
                accessibilityRole="button"
                style={[styles.manage, busy && styles.disabled]}>
                {({ pressed }) => (
                  <Text style={[styles.manageText, pressed && styles.manageTextPressed]}>
                    {BILLING_PORTAL_CTA}
                  </Text>
                )}
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </FullPageScreen>

      {/* Over the whole page, its buttons included. */}
      {outcome ? <OutcomeCard outcome={outcome} onClose={() => setOutcome(null)} /> : null}
    </View>
  );
}

/** The landing hero's blue-violet-orchid run across the letters, as background-clip: text. */
const TITLE_STOPS = [
  [126, 166, 245],
  [167, 139, 250],
  [216, 164, 240],
] as const;

function titleColorAt(t: number) {
  // Stops at 0%, 55% and 100%.
  const [from, to, local] =
    t <= 0.55
      ? [TITLE_STOPS[0], TITLE_STOPS[1], t / 0.55]
      : [TITLE_STOPS[1], TITLE_STOPS[2], (t - 0.55) / 0.45];
  const mix = from.map((channel, index) => Math.round(channel + (to[index] - channel) * local));
  return `rgb(${mix[0]}, ${mix[1]}, ${mix[2]})`;
}

function TitleText({ text }: { text: string }) {
  const styles = useThemedStyles(makeStyles);
  const last = Math.max(1, text.length - 1);
  return (
    <RNText style={styles.title} accessibilityRole="header" accessibilityLabel={text}>
      {[...text].map((char, index) => (
        <RNText key={index} style={{ color: titleColorAt(index / last) }}>
          {char}
        </RNText>
      ))}
    </RNText>
  );
}

type PlanAction = {
  label: string;
  tone: 'join' | 'leave';
  arrow?: boolean;
  onPress: () => void;
};

function Phrase({ phrase }: { phrase: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Text style={styles.rowText}>
      {phraseParts(phrase).map((part, index) =>
        index % 2 === 1 ? (
          <RNText key={index} style={styles.highlight}>
            {part}
          </RNText>
        ) : (
          part
        )
      )}
    </Text>
  );
}

function PlanCard({
  plan,
  current,
  badge,
  ending,
  action,
  busy,
}: {
  plan: SubscriptionPlan;
  current: boolean;
  badge: string | null;
  ending: boolean;
  action: PlanAction | null;
  busy: boolean;
}) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  const content = (
    <>
      {current ? <PlanAurora /> : null}
      <View style={[styles.planHead, plan.featured && styles.planHeadFeatured]}>
        {badge ? <Text style={[styles.badge, ending && styles.badgeEnding]}>{badge}</Text> : null}
        <Text style={styles.planName}>{plan.label}</Text>
        <Text style={styles.planTagline}>{plan.tagline}</Text>
      </View>

      {/* Only what this plan includes: a feature it lacks is left out. */}
      <View style={styles.features}>
        {planRows(plan.id).map((row) => (
          <View key={row.id} style={styles.row}>
            <View style={styles.rowIcon}>
              <Icon
                ios={ICONS[row.icon].ios}
                android={ICONS[row.icon].android}
                size={16}
                color={light ? '#94a3b8' : 'rgba(148, 163, 184, 0.85)'}
              />
            </View>
            <Phrase phrase={row[plan.id] ?? ''} />
          </View>
        ))}
      </View>

      {/* Free has no action of its own, so its card ends with its list. */}
      {action || current ? (
        <View style={styles.planFoot}>
          {action ? (
            <Pressable
              onPress={action.onPress}
              disabled={busy}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.cta,
                action.tone === 'join' ? styles.ctaJoin : styles.ctaLeave,
                pressed &&
                  (action.tone === 'join' ? styles.ctaJoinPressed : styles.ctaLeavePressed),
                busy && styles.disabled,
              ]}>
              <Text
                style={[
                  styles.ctaText,
                  action.tone === 'join' ? styles.ctaJoinText : styles.ctaLeaveText,
                ]}>
                {action.label}
              </Text>
              {action.arrow ? (
                <Icon
                  ios="arrow.right"
                  android="arrow_forward"
                  size={15}
                  color={light ? '#ffffff' : '#1e1b4b'}
                />
              ) : null}
            </Pressable>
          ) : current ? (
            <View style={[styles.cta, styles.ctaQuiet]} accessibilityState={{ disabled: true }}>
              <Text style={[styles.ctaText, styles.ctaQuietText]}>{SUBSCRIPTION_CURRENT_CTA}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </>
  );

  if (!current) {
    return (
      <View
        style={[styles.plan, plan.featured && styles.planFeatured]}
        accessibilityLabel={plan.label}>
        {content}
      </View>
    );
  }

  // The plan you are on wears the rotating neon ring: a gradient turned behind
  // a clipped edge, with the face laid over it.
  return (
    <View style={styles.ringGlow} accessibilityLabel={plan.label}>
      <View style={styles.ring}>
        <NeonLight />
        <View style={styles.ringFace}>
          <View style={[styles.plan, styles.planInRing, plan.featured && styles.planFeatured]}>
            {content}
          </View>
        </View>
      </View>
    </View>
  );
}

const spin = css.keyframes({
  from: { transform: [{ rotate: '0deg' }] },
  to: { transform: [{ rotate: '360deg' }] },
});

const NEON_SIZE = 1100;

function NeonLight() {
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: NEON_SIZE,
        height: NEON_SIZE,
        marginLeft: -NEON_SIZE / 2,
        marginTop: -NEON_SIZE / 2,
        experimental_backgroundImage:
          'linear-gradient(90deg, #38bdf8 0%, #38bdf8 38%, #a855f7 62%, #a855f7 100%)',
        transform: [{ rotate: '210deg' }],
        ...(reduceMotion
          ? null
          : {
              animationName: spin,
              animationDuration: '7s',
              animationIterationCount: 'infinite',
              animationTimingFunction: 'linear',
            }),
      }}
    />
  );
}

// Each blob closes its own loop, so they drift rather than scissor in step.
const driftBlue = css.keyframes({
  '0%': { transform: [{ translateX: -18 }, { translateY: 14 }, { scale: 1 }] },
  '30%': { transform: [{ translateX: 9 }, { translateY: -20 }, { scale: 1.1 }] },
  '62%': { transform: [{ translateX: -6 }, { translateY: 8 }, { scale: 0.97 }] },
  '100%': { transform: [{ translateX: -18 }, { translateY: 14 }, { scale: 1 }] },
});

const driftViolet = css.keyframes({
  '0%': { transform: [{ translateX: 18 }, { translateY: -8 }, { scale: 1.07 }] },
  '36%': { transform: [{ translateX: -12 }, { translateY: 20 }, { scale: 0.96 }] },
  '70%': { transform: [{ translateX: 24 }, { translateY: 6 }, { scale: 1.12 }] },
  '100%': { transform: [{ translateX: 18 }, { translateY: -8 }, { scale: 1.07 }] },
});

/** Two soft glows rising out of the bottom edge of the plan you are on. */
function PlanAurora() {
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReducedMotion();
  const loop = (name: typeof driftBlue, duration: string, delay?: string) =>
    reduceMotion
      ? null
      : {
          animationName: name,
          animationDuration: duration,
          animationDelay: delay,
          animationIterationCount: 'infinite' as const,
          animationTimingFunction: 'linear' as const,
        };
  return (
    <View style={styles.aurora} pointerEvents="none">
      <Animated.View style={[styles.auroraBlob, styles.auroraBlue, loop(driftBlue, '19s')]} />
      <Animated.View
        style={[styles.auroraBlob, styles.auroraViolet, loop(driftViolet, '23s', '-7s')]}
      />
    </View>
  );
}

// --- The outcome card ---------------------------------------------------------------

/** Sparks thrown off by the crown: uneven on purpose, so the burst never falls into a pattern. */
const SPARKS = [
  { dx: -132, dy: -40, size: 13, delay: 0 },
  { dx: 124, dy: -34, size: 10, delay: 350 },
  { dx: -26, dy: -84, size: 9, delay: 700 },
  { dx: 40, dy: -90, size: 12, delay: 1050 },
  { dx: -150, dy: 14, size: 8, delay: 1400 },
  { dx: 146, dy: 20, size: 11, delay: 200 },
  { dx: -92, dy: 62, size: 9, delay: 900 },
  { dx: 98, dy: 70, size: 8, delay: 1600 },
] as const;

const twinkle = css.keyframes({
  '0%': { opacity: 0, transform: [{ scale: 0.4 }] },
  '35%': { opacity: 1, transform: [{ scale: 1 }] },
  '100%': { opacity: 0, transform: [{ scale: 0.5 }] },
});

function Spark({ dx, dy, size, delay }: (typeof SPARKS)[number]) {
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: dx - size / 2,
        top: dy - size / 2,
        width: size,
        height: size,
        opacity: reduceMotion ? 0.8 : undefined,
        ...(reduceMotion
          ? null
          : {
              animationName: twinkle,
              animationDuration: '2.4s',
              animationDelay: `${delay}ms`,
              animationIterationCount: 'infinite',
              animationTimingFunction: 'ease-out',
            }),
      }}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path
          d="M12 0c.6 6.3 5.1 10.8 12 12-6.9 1.2-11.4 5.7-12 12-.6-6.3-5.1-10.8-12-12C6.9 10.8 11.4 6.3 12 0z"
          fill="#e0f2fe"
        />
      </Svg>
    </Animated.View>
  );
}

// Layout animations don't run inside a Modal here, so the fade is a CSS one.
const fadeIn = css.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

/** The outcome card keeps its dark night-sky look in both themes, as on the web. */
function OutcomeCard({ outcome, onClose }: { outcome: Outcome; onClose: () => void }) {
  const styles = useThemedStyles(makeDarkStyles);
  const copy =
    outcome.kind === 'cancelled'
      ? {
          title: PRO_CANCELLED_TITLE,
          subtitle: proCancelledSubtitle(outcome.endsOn),
          items: PRO_CANCELLED_NOTES,
          cta: PRO_CANCELLED_CTA,
        }
      : {
          title: PRO_CELEBRATION_TITLE,
          subtitle: PRO_CELEBRATION_SUBTITLE,
          items: PRO_CELEBRATION_PERKS,
          cta: PRO_CELEBRATION_CTA,
        };

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        styles.outcomeScrim,
        { animationName: fadeIn, animationDuration: '220ms' },
      ]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.outcome} accessibilityViewIsModal accessibilityLabel={copy.title}>
        <BlurView style={StyleSheet.absoluteFill} intensity={30} tint="dark" />
        <View style={[StyleSheet.absoluteFill, styles.outcomeGlass]} />
        <Pressable
          onPress={onClose}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={({ pressed }) => [
            styles.close,
            styles.outcomeClose,
            pressed && styles.closePressed,
          ]}>
          <Icon ios="xmark" android="close" size={18} color="rgba(226, 232, 240, 0.7)" />
        </Pressable>

        <View style={styles.crestWrap}>
          <View style={styles.sparks} pointerEvents="none">
            {SPARKS.map((spark) => (
              <Spark key={`${spark.dx}-${spark.dy}`} {...spark} />
            ))}
          </View>
          <View style={styles.crest}>
            <Icon ios="crown" android="workspace_premium" size={34} color="#a5f3fc" />
          </View>
        </View>

        <Text style={styles.outcomeTitle} accessibilityRole="header">
          {copy.title}
        </Text>
        <Text style={styles.outcomeSubtitle}>{copy.subtitle}</Text>

        <View style={styles.perks}>
          {copy.items.map((item) => (
            <View key={item} style={styles.perk}>
              <Icon ios="checkmark" android="check" size={15} color="#a5f3fc" />
              <Text style={styles.perkText}>{item}</Text>
            </View>
          ))}
        </View>

        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.cta,
            styles.ctaJoin,
            styles.outcomeCta,
            pressed && styles.ctaJoinPressed,
          ]}>
          <Text style={[styles.ctaText, styles.ctaJoinText]}>{copy.cta}</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const makeDarkStyles = () => makeStyles(palettes.dark);

const RADIUS = 16;
const RING = 2;

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    // As large as Profile's name.
    title: { fontFamily: fonts.bold, fontSize: 25.6, lineHeight: 31, textAlign: 'center' },
    subtitle: {
      marginTop: 2.4,
      fontFamily: fonts.regular,
      fontSize: 14.4,
      textAlign: 'center',
      color: light ? 'rgba(51, 65, 85, 0.6)' : 'rgba(226, 232, 240, 0.6)',
    },
    close: {
      position: 'absolute',
      top: 15,
      right: 14,
      width: 34,
      height: 34,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closePressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
    },

    screen: { flex: 1 },
    // The plans fill the page below the title.
    body: { flex: 1 },
    // Room above and below for the current plan's glow.
    plans: {
      gap: PLAN_GAP,
      paddingHorizontal: PLAN_SIDE,
      paddingVertical: 12,
      alignItems: 'flex-start',
    },
    dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 2 },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: light ? 'rgba(15, 23, 42, 0.212)' : 'rgba(255, 255, 255, 0.25)',
    },
    dotActive: {
      width: 18,
      backgroundColor: light ? 'rgba(15, 23, 42, 0.722)' : 'rgba(255, 255, 255, 0.85)',
    },
    bodyContent: { gap: 16, paddingTop: 16, paddingHorizontal: 16 },

    plan: {
      borderRadius: RADIUS,
      overflow: 'hidden',
      // Blanc's plans: pale glass with a hairline, the featured one a faint violet.
      backgroundColor: light ? 'rgba(255, 255, 255, 0.65)' : 'rgba(255, 255, 255, 0.04)',
      boxShadow: light
        ? 'inset 0 0 0 1px rgba(15, 23, 42, 0.08)'
        : 'inset 0 0 0 1px rgba(255, 255, 255, 0.07)',
    },
    planFeatured: {
      backgroundColor: light ? 'rgba(124, 58, 237, 0.07)' : 'rgba(124, 58, 237, 0.14)',
      boxShadow: light
        ? 'inset 0 0 0 1px rgba(124, 58, 237, 0.25)'
        : 'inset 0 0 0 1px rgba(196, 181, 253, 0.4)',
    },
    planInRing: { borderRadius: RADIUS - RING, boxShadow: undefined },

    // The blurred copy of the web's ring is its glow; here a coloured shadow.
    ringGlow: {
      borderRadius: RADIUS,
      boxShadow: '0 0 12px rgba(139, 92, 246, 0.5)',
    },
    ring: { borderRadius: RADIUS, overflow: 'hidden', padding: RING },
    // Opaque under the plan's tint, so the turning gradient shows only at the edge.
    ringFace: {
      borderRadius: RADIUS - RING,
      overflow: 'hidden',
      backgroundColor: light ? '#f8fafc' : '#211f2b',
    },

    aurora: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
    auroraBlob: {
      position: 'absolute',
      bottom: '-28%',
      width: '95%',
      height: '72%',
      borderRadius: 999,
      // Fainter on a pale card, where a full glow washes out the lower rows.
      opacity: light ? 0.35 : 0.68,
    },
    auroraBlue: {
      left: '-12%',
      experimental_backgroundImage:
        'radial-gradient(circle, rgba(56, 189, 248, 0.75) 0%, rgba(56, 189, 248, 0.25) 40%, transparent 70%)',
    },
    auroraViolet: {
      right: '-12%',
      experimental_backgroundImage:
        'radial-gradient(circle, rgba(168, 85, 247, 0.75) 0%, rgba(168, 85, 247, 0.25) 40%, transparent 70%)',
    },

    planHead: {
      paddingTop: 16,
      paddingHorizontal: 16,
      paddingBottom: 13.6,
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: light ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.07)',
    },
    planHeadFeatured: {
      experimental_backgroundImage: light
        ? 'linear-gradient(180deg, rgba(168, 85, 247, 0.16), rgba(124, 58, 237, 0))'
        : 'linear-gradient(180deg, rgba(168, 85, 247, 0.3), rgba(124, 58, 237, 0))',
    },
    badge: {
      position: 'absolute',
      top: 9.6,
      right: 9.6,
      overflow: 'hidden',
      paddingVertical: 2.4,
      paddingHorizontal: 8,
      borderRadius: 999,
      backgroundColor: light ? 'rgba(124, 58, 237, 0.1)' : 'rgba(196, 181, 253, 0.22)',
      boxShadow: light
        ? 'inset 0 0 0 1px rgba(124, 58, 237, 0.35)'
        : 'inset 0 0 0 1px rgba(196, 181, 253, 0.5)',
      fontFamily: fonts.bold,
      fontSize: 10.6,
      letterSpacing: 0.64,
      textTransform: 'uppercase',
      color: light ? '#6d28d9' : '#e9d5ff',
    },
    badgeEnding: {
      letterSpacing: 0.32,
      backgroundColor: light ? 'rgba(192, 38, 211, 0.08)' : 'rgba(216, 180, 254, 0.24)',
      boxShadow: light
        ? 'inset 0 0 0 1px rgba(192, 38, 211, 0.35)'
        : 'inset 0 0 0 1px rgba(233, 213, 255, 0.6)',
      color: light ? '#a21caf' : '#f3e8ff',
    },
    planName: { fontFamily: fonts.bold, fontSize: 20, color: light ? '#1e293b' : '#ffffff' },
    planTagline: {
      marginTop: 1.6,
      fontFamily: fonts.regular,
      fontSize: 14.1,
      color: light ? '#64748b' : 'rgba(226, 232, 240, 0.68)',
    },

    features: { paddingVertical: 4 },
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8.8,
      paddingVertical: 6,
      paddingHorizontal: 16,
    },
    rowIcon: { marginTop: 2.5 },
    rowText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 15,
      lineHeight: 21.5,
      color: light ? '#475569' : 'rgba(226, 232, 240, 0.9)',
    },
    highlight: { fontFamily: fonts.bold, color: light ? '#0f172a' : '#ffffff' },

    planFoot: { paddingTop: 13.6, paddingHorizontal: 16, paddingBottom: 16 },
    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: 10,
      borderWidth: 1,
    },
    ctaText: { fontFamily: fonts.semibold, fontSize: 15.2 },
    ctaJoin: {
      borderColor: light ? 'rgba(124, 58, 237, 0.5)' : 'rgba(196, 181, 253, 0.65)',
      experimental_backgroundImage: light
        ? 'linear-gradient(135deg, #8b5cf6, #a855f7)'
        : 'linear-gradient(135deg, #a855f7, #c4b5fd)',
      boxShadow: light
        ? '0 6px 20px rgba(139, 92, 246, 0.35)'
        : '0 6px 20px rgba(168, 85, 247, 0.45)',
    },
    ctaJoinPressed: {
      transform: [{ translateY: 1 }],
      boxShadow: '0 3px 12px rgba(168, 85, 247, 0.4)',
    },
    ctaJoinText: { color: light ? '#ffffff' : '#1e1b4b' },
    ctaLeave: {
      borderColor: light ? 'rgba(124, 58, 237, 0.4)' : 'rgba(196, 181, 253, 0.5)',
      backgroundColor: light ? 'rgba(124, 58, 237, 0.08)' : 'rgba(124, 58, 237, 0.16)',
    },
    ctaLeavePressed: {
      borderColor: light ? 'rgba(124, 58, 237, 0.6)' : 'rgba(196, 181, 253, 0.8)',
      backgroundColor: light ? 'rgba(124, 58, 237, 0.14)' : 'rgba(124, 58, 237, 0.28)',
    },
    ctaLeaveText: { color: light ? '#6d28d9' : '#e9d5ff' },
    ctaQuiet: {
      borderColor: light ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.14)',
      backgroundColor: light ? 'rgba(255, 255, 255, 0.6)' : 'rgba(255, 255, 255, 0.05)',
    },
    ctaQuietText: { color: light ? '#64748b' : 'rgba(226, 232, 240, 0.7)' },
    disabled: { opacity: 0.6 },

    message: {
      fontFamily: fonts.regular,
      fontSize: 13.6,
      lineHeight: 19,
      textAlign: 'center',
      color: light ? 'rgba(51, 65, 85, 0.78)' : 'rgba(226, 232, 240, 0.78)',
    },
    messageError: { color: light ? '#dc2626' : '#fca5a5' },
    manage: { alignSelf: 'center', padding: 4.8 },
    manageText: {
      fontFamily: fonts.regular,
      fontSize: 13.6,
      color: light ? 'rgba(51, 65, 85, 0.62)' : 'rgba(226, 232, 240, 0.62)',
      textDecorationLine: 'underline',
    },
    manageTextPressed: { color: light ? '#1e293b' : '#ffffff' },

    outcomeScrim: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 20,
      backgroundColor: light ? 'rgba(15, 23, 42, 0.18)' : 'rgba(3, 7, 18, 0.6)',
    },
    outcome: {
      width: '100%',
      maxWidth: 380,
      alignItems: 'center',
      paddingTop: 30,
      paddingHorizontal: 22,
      paddingBottom: 22,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: 'rgba(165, 180, 252, 0.4)',
      overflow: 'hidden',
      boxShadow: '0 24px 60px rgba(76, 29, 149, 0.45)',
    },
    outcomeGlass: {
      experimental_backgroundImage:
        'linear-gradient(180deg, rgba(103, 232, 249, 0.12), rgba(124, 58, 237, 0.18) 55%, rgba(15, 23, 42, 0.4))',
    },
    outcomeClose: { top: 12, right: 12 },
    outcomeCta: { alignSelf: 'stretch' },
    crestWrap: { width: 76, height: 76, alignItems: 'center', justifyContent: 'center' },
    sparks: { position: 'absolute', left: 38, top: 38, width: 0, height: 0 },
    crest: {
      width: 76,
      height: 76,
      borderRadius: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: 'rgba(165, 243, 252, 0.45)',
      backgroundColor: 'rgba(103, 232, 249, 0.1)',
      boxShadow: '0 0 24px rgba(103, 232, 249, 0.35)',
    },
    outcomeTitle: {
      marginTop: 18,
      fontFamily: fonts.bold,
      fontSize: 22,
      textAlign: 'center',
      color: light ? '#1e293b' : '#ffffff',
    },
    outcomeSubtitle: {
      marginTop: 6,
      fontFamily: fonts.regular,
      fontSize: 14.4,
      lineHeight: 21,
      textAlign: 'center',
      color: light ? 'rgba(51, 65, 85, 0.75)' : 'rgba(226, 232, 240, 0.75)',
    },
    perks: { alignSelf: 'stretch', gap: 10, marginTop: 18, marginBottom: 22 },
    perk: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    perkText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 14.4,
      lineHeight: 20,
      color: light ? 'rgba(51, 65, 85, 0.9)' : 'rgba(226, 232, 240, 0.9)',
    },
  });
};
