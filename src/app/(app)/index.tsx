import { useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppPage } from '@/components/app/AppPage';
import { HeaderIconButton } from '@/components/app/HeaderControls';
import { TypewriterMessagePopup } from '@/components/app/TypewriterMessagePopup';
import {
  HolidaysLeftWidget,
  NoteWidget,
  TaskInsightsWidget,
  TodaysRemindersWidget,
} from '@/components/home/HomeWidgets';
import { KsetralRiftSpot } from '@/components/home/KsetralRiftSpot';
import { InboxPage } from '@/components/inbox/InboxPage';
import { useSignedInUser } from '@/auth/AuthProvider';
import { hasFamiliarAccess } from '@/lib/familiar';
import { useInboxUnreadCount } from '@/lib/inbox';
import { useUserSettings } from '@/lib/queries';
import { useThemedStyles } from '@/lib/themeContext';
import type { Palette } from '@/theme';

/*
 * Home, after ksetaria-web's HomePage / HomeDashboard at phone width
 * (shared/home-dashboard.css @media max-width 1180px and 720px):
 *  - the header carries the Mailbox and Notifications with their unread
 *    counts, each opening as a full page (the Ksetral Shop button is hidden
 *    for now, behind SHOW_SHOP_BUTTON);
 *  - the familiar (or the Ksetral Rift it comes out of) and the task insights
 *    donut side by side, then today's reminders and the holidays left this
 *    year side by side, then the note, full width, on one sheet of glass that
 *    scrolls. (The app's own layout: the web lists the day's tasks, reminders
 *    and holidays in full here instead.)
 * The familiar takes the place the web's phone layout gives the clock, for
 * every tier; with the Rift / Familiar hidden in Settings that cell is left
 * empty, as the web leaves its spot.
 */

type HeaderCard = 'shop' | 'mail' | 'notifications';

// ksetaria-web data/ksetralShop.js: the shop, before there is a shop, says so
// in the same notification the Ksetral Rift uses when it is closed.
const SHOP_MESSAGE_TITLE = 'NOTIFICATION';
const SHOP_MESSAGE_PARAGRAPHS = ['The Ksetral Shop has not opened yet.\nComing Soon!'];
// Hidden from the header for now; set to true to bring the shop button back.
const SHOW_SHOP_BUTTON = false;

export default function HomeScreen() {
  const styles = useThemedStyles(makeStyles);
  const [card, setCard] = useState<HeaderCard | null>(null);
  const settings = useUserSettings();
  const showFamiliar = settings.isSuccess && !settings.data?.disableQuestral;
  // The page reaches the bottom of the screen; with the rift button there, it
  // stops just above it, and the note below fills whatever height is left.
  const insets = useSafeAreaInsets();
  const { user } = useSignedInUser();
  // The page can run a little past the bottom of the screen; that much more.
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const screenHeight = useWindowDimensions().height;
  const [overhang, setOverhang] = useState(0);
  function measureOverhang() {
    scroll.current?.measureInWindow((_x, y, _width, height) => {
      const past = Math.max(0, Math.round(y + height - screenHeight));
      setOverhang((current) => (current === past ? current : past));
    });
  }
  const bottomGap =
    overhang +
    (hasFamiliarAccess(user.subscription)
      ? Math.max(insets.bottom, 12) + 8 + RIFT_BUTTON_SIZE + 12
      : Math.max(insets.bottom, 12) + 16);
  const unreadMail = useInboxUnreadCount('mail');
  const unreadNotifications = useInboxUnreadCount('notifications');

  return (
    <AppPage
      title="Home"
      variant="dashboard"
      headerControls={
        <>
          {SHOW_SHOP_BUTTON ? (
            <HeaderIconButton
              ios="storefront"
              android="storefront"
              label="Ksetral Shop"
              onPress={() => setCard('shop')}
            />
          ) : null}
          <HeaderIconButton
            ios="envelope"
            android="mail"
            label="Mailbox"
            badge={unreadMail}
            onPress={() => setCard('mail')}
          />
          <HeaderIconButton
            ios="bell"
            android="notifications"
            label="Notifications"
            badge={unreadNotifications}
            onPress={() => setCard('notifications')}
          />
        </>
      }>
      <ScrollView
        ref={scroll}
        onLayout={measureOverhang}
        contentContainerStyle={[styles.dashboard, { paddingBottom: bottomGap }]}
        // Its own bottom gap, measured to the rift button; none added by iOS.
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        accessibilityLabel="Home overview">
        {/* Above the widgets after it, so her motes, wandering and speech
              bubble can spill over them. */}
        <View style={[styles.pair, styles.pairOnTop]}>
          <View style={[styles.half, showFamiliar ? styles.familiarCell : styles.emptyCell]}>
            {showFamiliar ? <KsetralRiftSpot /> : null}
          </View>
          <View style={styles.half}>
            <TaskInsightsWidget />
          </View>
        </View>
        <View style={styles.pair}>
          <View style={styles.half}>
            <TodaysRemindersWidget />
          </View>
          <View style={styles.half}>
            <HolidaysLeftWidget />
          </View>
        </View>
        <NoteWidget />
      </ScrollView>

      <TypewriterMessagePopup
        visible={card === 'shop'}
        onClose={() => setCard(null)}
        title={SHOP_MESSAGE_TITLE}
        paragraphs={SHOP_MESSAGE_PARAGRAPHS}
      />
      <InboxPage kind="mail" visible={card === 'mail'} onClose={() => setCard(null)} />
      <InboxPage
        kind="notifications"
        visible={card === 'notifications'}
        onClose={() => setCard(null)}
      />
    </AppPage>
  );
}

/** The rift chat button's height (FamiliarLauncher's glass ball). */
const RIFT_BUTTON_SIZE = 60;

const makeStyles = (palette: Palette) => {
  const colors = palette;
  return StyleSheet.create({
    // Tall as the screen at least, so the note can take what is left of it.
    dashboard: { flexGrow: 1, padding: 13.5, gap: 13.5 },
    pair: { flexDirection: 'row', gap: 13.5 },
    pairOnTop: { zIndex: 10 },
    half: { flex: 1, minWidth: 0 },
    // As tall as the donut beside it, and never less than the clock was.
    // Above the donut beside it too, which her bubble opens over.
    familiarCell: { minHeight: 184, zIndex: 1 },
    emptyCell: {
      minHeight: 128,
      borderRadius: 12,
      borderWidth: 1,
      borderStyle: 'dashed',
      // Blanc's .home-widget--empty, or Noir's.
      borderColor: colors.name === 'light' ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.1)',
      backgroundColor:
        colors.name === 'light' ? 'rgba(241, 245, 249, 0.4)' : 'rgba(18, 18, 22, 0.45)',
    },
  });
};
