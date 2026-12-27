import { Pressable } from '@/components/Pressable';
import { tapHaptic } from '@/lib/haptics';
import { FolderTabs, folderLine } from '@/components/app/FolderTabs';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Alert,
  Keyboard,
  Linking,
  ScrollView,
  StyleSheet,
  Text as RNText,
  View,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { useAuth, useSignedInUser } from '@/auth/AuthProvider';
import {
  FullPageModal,
  FullPageScreen,
  PageHeaderIcon,
  PageTitleHeader,
  usePageBottomPadding,
} from '@/components/app/FullPage';
import { Icon, Text, TextField } from '@/components/ui';
import {
  LEGAL_BACK_LABEL,
  LEGAL_DOCUMENTS,
  LEGAL_PLACEHOLDERS,
  LEGAL_UPDATED_LABEL,
  type LegalBlock,
  type LegalDocument,
} from '@/data/legal';
import {
  createTelegramLink,
  getPaymentMethods,
  getTelegramStatus,
  removePaymentMethod,
  sendTelegramTest,
  setDefaultPaymentMethod,
  type HolidayCountry,
  type PaymentCard,
  type TelegramStatus,
} from '@/lib/api';
import {
  useHolidayCountries,
  useHolidayCountry,
  useSaveUserSettings,
  useUserSettings,
} from '@/lib/queries';
import { fonts, type Palette } from '@/theme';
import { hasFamiliarAccess } from '@/lib/familiar';
import { FAMILIAR_CONSENT_BODY, useFamiliarConsent } from '@/lib/familiarConsent';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * ksetaria-web's SettingsCard, as a full page in Profile's design (FullPage):
 * the title over the grey banner, the sections as a row of tabs under it and
 * the chosen one filling the rest of the page. Appearance saves to the account the web reads too;
 * System picks whose public holidays are shown, lets the familiar use OpenAI and links Telegram; Payment Methods lists the
 * Adventurer Pass cards; Account says who is signed in and deletes the account;
 * About opens the legal documents in place.
 *
 * Browser notifications are the web's alone and aren't offered here, and a
 * new card is added on the website, where Stripe's own form takes it.
 */

const TABS = [
  {
    id: 'appearance',
    label: 'Appearance',
  },
  {
    id: 'system',
    label: 'System',
  },
  {
    id: 'payment-methods',
    label: 'Payment Methods',
  },
  {
    id: 'account',
    label: 'Account',
  },
  {
    id: 'about',
    label: 'About',
  },
] as const;

type Tab = (typeof TABS)[number];

const THEME_DARK = 1;
const THEME_LIGHT = 2;

export function SettingsCard({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <FullPageModal visible={visible} onClose={onClose}>
      {/* Mounted while open only, so the page opens on Appearance every time. */}
      <SettingsContent onClose={onClose} />
    </FullPageModal>
  );
}

function SettingsContent({ onClose }: { onClose: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const [tabId, setTabId] = useState<Tab['id']>('appearance');
  const tab = TABS.find((entry) => entry.id === tabId) ?? TABS[0];
  const bottomPadding = usePageBottomPadding(16);
  const pageRef = useRef<ComponentRef<typeof ScrollView>>(null);

  return (
    <FullPageScreen
      label="Settings"
      actions={
        <PageHeaderIcon ios="xmark" android="close" label="Close settings" onPress={onClose} />
      }>
      {/* The title and tabs scroll away with the panel, as Profile's hero does. */}
      <ScrollView
        ref={pageRef}
        style={styles.panelScroll}
        contentContainerStyle={bottomPadding}
        // A country in System's list takes the first tap even while the search has the keyboard up.
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <PageTitleHeader>
          <Text style={styles.title} accessibilityRole="header">
            Settings
          </Text>
        </PageTitleHeader>

        {/* Folder tabs: the open one has no line under it, so it opens into its panel. */}
        <View style={styles.folder}>
          <FolderTabs tabs={[...TABS]} value={tab.id} onChange={(id) => setTabId(id)} scrollable />

          <Animated.View
            key={tab.id}
            entering={FadeIn.duration(200)}
            style={[styles.panel, styles.panelInner]}>
            {tab.id === 'appearance' ? (
              <AppearancePanel />
            ) : tab.id === 'system' ? (
              <SystemPanel />
            ) : tab.id === 'payment-methods' ? (
              <PaymentMethodsPanel />
            ) : tab.id === 'account' ? (
              <AccountPanel scrollToEnd={() => pageRef.current?.scrollToEnd()} />
            ) : (
              <AboutPanel />
            )}
          </Animated.View>
        </View>
      </ScrollView>
    </FullPageScreen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function CardButton({
  label,
  onPress,
  disabled,
  tone = 'primary',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'primary' | 'ghost' | 'danger';
}) {
  const styles = useThemedStyles(makeStyles);
  const look = {
    primary: {
      rest: styles.buttonPrimary,
      held: styles.buttonPrimaryPressed,
      text: styles.buttonTextPrimary,
    },
    ghost: { rest: styles.buttonGhost, held: styles.buttonGhostPressed, text: undefined },
    danger: { rest: styles.buttonDanger, held: styles.buttonDangerPressed, text: styles.errorText },
  }[tone];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        look.rest,
        pressed && look.held,
        disabled && styles.buttonDisabled,
      ]}>
      <Text style={[styles.buttonText, look.text]}>{label}</Text>
    </Pressable>
  );
}

/** The Settings page's switch: a pill whose thumb slides right, violet when on. */
function Switch({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.optionRow}>
      <Text style={styles.optionLabel}>{label}</Text>
      <Pressable
        onPress={() => onChange(!value)}
        disabled={disabled}
        hitSlop={8}
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityState={{ checked: value, disabled }}
        style={[styles.switch, value && styles.switchOn]}>
        <Animated.View
          style={[
            styles.thumb,
            {
              transform: [{ translateX: value ? SWITCH_TRAVEL : 0 }],
              transitionProperty: 'transform',
              transitionDuration: 200,
            },
          ]}
        />
      </Pressable>
    </View>
  );
}

// --- Appearance -------------------------------------------------------------------

function AppearancePanel() {
  const styles = useThemedStyles(makeStyles);
  const settingsQuery = useUserSettings();
  const save = useSaveUserSettings();
  const saved = {
    themeId: settingsQuery.data?.themeId ?? THEME_DARK,
    disableBgAnimation: Boolean(settingsQuery.data?.disableBgAnimation),
    disableQuestral: Boolean(settingsQuery.data?.disableQuestral),
  };
  // The draft holds only what has been changed since the last save.
  const [draft, setDraft] = useState<Partial<typeof saved>>({});
  const values = { ...saved, ...draft };
  const hasChanges = (Object.keys(draft) as (keyof typeof saved)[]).some(
    (key) => draft[key] !== saved[key]
  );
  const [error, setError] = useState('');

  function update(patch: Partial<typeof saved>) {
    setDraft((current) => ({ ...current, ...patch }));
    setError('');
  }

  function submit() {
    if (!hasChanges || save.isPending) return;
    save.mutate(values, {
      onSuccess: () => setDraft({}),
      onError: (caught) => setError(caught.message || 'Could not save your settings.'),
    });
  }

  const busy = save.isPending;

  return (
    <>
      <View style={styles.options}>
        <Section title="Themes">
          <View style={styles.themes} accessibilityRole="radiogroup">
            {[
              { id: THEME_DARK, label: 'Dark' },
              { id: THEME_LIGHT, label: 'Light' },
            ].map((theme) => {
              const selected = values.themeId === theme.id;
              return (
                <Pressable
                  key={theme.id}
                  onPress={() => update({ themeId: theme.id })}
                  disabled={busy}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={theme.label}
                  style={styles.themeOption}>
                  <View
                    style={[
                      styles.swatch,
                      theme.id === THEME_DARK ? styles.swatchDark : styles.swatchLight,
                      selected && styles.swatchSelected,
                    ]}
                  />
                  <Text style={[styles.themeLabel, selected && styles.themeLabelSelected]}>
                    {theme.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Switch
            label="Disable background animation"
            value={values.disableBgAnimation}
            onChange={(disableBgAnimation) => update({ disableBgAnimation })}
            disabled={busy}
          />
        </Section>

        <Section title="Ksetral Rift & Familiar">
          <Switch
            label="Hide Ksetral Rift / Familiar"
            value={values.disableQuestral}
            onChange={(disableQuestral) => update({ disableQuestral })}
            disabled={busy}
          />
        </Section>
      </View>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <CardButton
          label={busy ? 'Saving…' : 'Save'}
          onPress={submit}
          disabled={!hasChanges || busy}
        />
      </View>
    </>
  );
}

// --- System -----------------------------------------------------------------------

/** Leave to use OpenAI for the familiar: given or withdrawn here, saved at once. */
function FamiliarConsentSection() {
  const styles = useThemedStyles(makeStyles);
  const { user } = useSignedInUser();
  const consent = useFamiliarConsent();
  const [error, setError] = useState('');
  // Below Pro there is no chat or voice to allow, only an earlier yes to withdraw.
  if (!hasFamiliarAccess(user.subscription) && !consent.isGiven) return null;
  return (
    <Section title="Familiar & AI">
      <Switch
        label="Let your Familiar use OpenAI"
        value={consent.isGiven}
        onChange={(given) => {
          setError('');
          consent
            .set(given)
            .catch((caught) =>
              setError(caught instanceof Error ? caught.message : 'Could not save your choice.')
            );
        }}
        disabled={!consent.isKnown || consent.isSaving}
      />
      <Text style={styles.hint}>
        {FAMILIAR_CONSENT_BODY} Without it, your Familiar can’t chat or speak aloud.
      </Text>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </Section>
  );
}

function SystemPanel() {
  const styles = useThemedStyles(makeStyles);
  const { user } = useSignedInUser();
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [linking, setLinking] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getTelegramStatus(user.userId)
      .then((next) => !cancelled && setStatus(next))
      .catch(() => !cancelled && setStatus({ linked: false, username: '', botUsername: '' }));
    return () => {
      cancelled = true;
    };
  }, [user.userId]);

  /** The bot links the chat after the link opens, so the status is read again a little later. */
  function refreshSoon() {
    for (const delay of [2500, 8000]) {
      setTimeout(() => {
        getTelegramStatus(user.userId)
          .then(setStatus)
          .catch(() => undefined);
      }, delay);
    }
  }

  async function link() {
    setLinking(true);
    setMessage(null);
    try {
      const result = await createTelegramLink(user.userId);
      if (result?.linkUrl) await Linking.openURL(result.linkUrl);
      refreshSoon();
    } catch (caught) {
      setMessage({
        text:
          caught instanceof Error && caught.message
            ? caught.message
            : 'Could not start Telegram linking.',
        error: true,
      });
    } finally {
      setLinking(false);
    }
  }

  function askToLink() {
    if (linking) return;
    if (!status?.linked) return void link();
    Alert.alert('Relink Telegram?', 'Do you want to relink Telegram again?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Relink', onPress: () => void link() },
    ]);
  }

  async function test() {
    if (testing) return;
    setTesting(true);
    setMessage(null);
    try {
      await sendTelegramTest(user.userId);
      setMessage({ text: 'Telegram test sent.', error: false });
    } catch (caught) {
      setMessage({
        text:
          caught instanceof Error && caught.message
            ? caught.message
            : 'Could not send Telegram test.',
        error: true,
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <>
      <View style={styles.options}>
        <HolidayCountrySection />

        <FamiliarConsentSection />

        <Section title="Notifications">
          <View style={styles.optionRow}>
            <View style={styles.optionCopy}>
              <Text style={styles.optionLabel}>Telegram Notification</Text>
              {status?.linked && status.username ? (
                <Text style={styles.hint}>@{status.username}</Text>
              ) : null}
            </View>
            <View style={styles.optionActions}>
              {status ? (
                <CardButton
                  label={linking ? 'Linking…' : status.linked ? 'Linked' : 'Link Telegram'}
                  onPress={askToLink}
                  disabled={linking}
                />
              ) : null}
              {status?.linked ? (
                <CardButton
                  label={testing ? 'Sending…' : 'Test'}
                  onPress={() => void test()}
                  disabled={testing}
                />
              ) : null}
            </View>
          </View>
          {message ? (
            <Text
              style={[styles.hint, message.error && styles.errorText]}
              accessibilityLiveRegion="polite">
              {message.text}
            </Text>
          ) : null}
        </Section>
      </View>
    </>
  );
}

/** "SG" -> 🇸🇬: a flag is the code spelt in regional-indicator letters. */
function flagOf(code: string) {
  return String.fromCodePoint(
    ...[...code.toUpperCase()].map((letter) => 0x1f1a5 + letter.charCodeAt(0))
  );
}

/**
 * Whose public holidays the calendar and Home show. The country opens a list
 * under it, with a search, and a tap on another saves it straight away.
 */
function HolidayCountrySection() {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { country } = useHolidayCountry();
  const countriesQuery = useHolidayCountries();
  const save = useSaveUserSettings();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const countries = countriesQuery.data ?? [];
  const name =
    countries.find((entry) => entry.code === country)?.name ??
    (country === 'SG' ? 'Singapore' : country);
  const query = search.trim().toLowerCase();
  const shown = query
    ? countries.filter(
        (entry) => entry.name.toLowerCase().includes(query) || entry.code.toLowerCase() === query
      )
    : countries;

  function toggle() {
    setOpen((current) => !current);
    setSearch('');
    setMessage(null);
  }

  function choose(picked: HolidayCountry) {
    if (save.isPending) return;
    if (picked.code === country) {
      setOpen(false);
      return;
    }
    setMessage(null);
    save.mutate(
      { holidayCountryCode: picked.code },
      {
        onSuccess: () => {
          setOpen(false);
          setSearch('');
          setMessage({ text: `Showing public holidays in ${picked.name}.`, error: false });
        },
        onError: (caught) =>
          setMessage({ text: caught.message || 'Could not change the country.', error: true }),
      }
    );
  }

  return (
    <Section title="Holidays">
      <View style={styles.optionRow}>
        <View style={styles.optionCopy}>
          <Text style={styles.optionLabel}>Public holidays</Text>
          <Text style={styles.hint}>Shown on the calendar and Home.</Text>
        </View>
        <Pressable
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={`Public holidays in ${name}`}
          accessibilityHint="Opens the list of countries"
          accessibilityState={{ expanded: open }}
          style={({ pressed }) => [
            styles.button,
            styles.buttonGhost,
            styles.countryButton,
            pressed && styles.buttonGhostPressed,
          ]}>
          <Text style={styles.flag}>{flagOf(country)}</Text>
          <Text style={styles.buttonText} numberOfLines={1}>
            {name}
          </Text>
          <Icon
            ios={open ? 'chevron.up' : 'chevron.down'}
            android={open ? 'expand_less' : 'expand_more'}
            size={11}
            color={palette.textMuted}
          />
        </Pressable>
      </View>

      {open ? (
        <Animated.View entering={FadeIn.duration(160)} style={styles.countryPicker}>
          <TextField
            value={search}
            onChangeText={setSearch}
            placeholder="Search countries"
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            returnKeyType="search"
            accessibilityLabel="Search countries"
            style={styles.countrySearch}
          />
          {countriesQuery.isPending ? (
            <Text style={styles.hint}>Loading countries…</Text>
          ) : countriesQuery.isError ? (
            <Text style={[styles.hint, styles.errorText]}>Could not load the countries.</Text>
          ) : (
            <ScrollView
              style={styles.countryList}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              accessibilityRole="radiogroup">
              {shown.map((entry) => {
                const selected = entry.code === country;
                return (
                  <Pressable
                    key={entry.code}
                    onPress={() => choose(entry)}
                    disabled={save.isPending}
                    accessibilityRole="radio"
                    accessibilityLabel={entry.name}
                    accessibilityState={{ checked: selected, disabled: save.isPending }}
                    style={({ pressed }) => [
                      styles.countryRow,
                      selected && styles.countryRowSelected,
                      pressed && styles.buttonGhostPressed,
                    ]}>
                    <Text style={styles.flag}>{flagOf(entry.code)}</Text>
                    <Text
                      style={[styles.countryName, selected && styles.countryNameSelected]}
                      numberOfLines={1}>
                      {entry.name}
                    </Text>
                    {selected ? (
                      <Icon ios="checkmark" android="check" size={13} color={palette.accentText} />
                    ) : null}
                  </Pressable>
                );
              })}
              {shown.length === 0 ? (
                <Text style={[styles.hint, styles.countryEmpty]}>
                  No country matches “{search.trim()}”.
                </Text>
              ) : null}
            </ScrollView>
          )}
        </Animated.View>
      ) : null}

      {save.isPending ? (
        <Text style={styles.hint}>Saving…</Text>
      ) : message ? (
        <Text
          style={[styles.hint, message.error && styles.errorText]}
          accessibilityLiveRegion="polite">
          {message.text}
        </Text>
      ) : null}
    </Section>
  );
}

// --- Payment methods ----------------------------------------------------------------

function cardLabel(card: PaymentCard) {
  return `${card.brand.charAt(0).toUpperCase()}${card.brand.slice(1)} •••• ${card.last4}`;
}

function cardExpiry(card: PaymentCard) {
  return card.expMonth && card.expYear
    ? `Expires ${String(card.expMonth).padStart(2, '0')}/${String(card.expYear).slice(-2)}`
    : '';
}

function PaymentMethodsPanel() {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  const { user } = useSignedInUser();
  const [cards, setCards] = useState<PaymentCard[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPaymentMethods(user.userId)
      .then((next) => !cancelled && setCards(next))
      .catch(() => {
        if (cancelled) return;
        setCards(null);
        setLoadFailed(true);
        setMessage({ text: 'Could not load your cards.', error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [user.userId]);

  async function run(call: () => Promise<PaymentCard[]>, success: string) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      setCards(await call());
      setMessage({ text: success, error: false });
    } catch (caught) {
      setMessage({
        text:
          caught instanceof Error && caught.message
            ? caught.message
            : 'Could not update your cards.',
        error: true,
      });
    } finally {
      setBusy(false);
    }
  }

  function askToRemove(card: PaymentCard) {
    Alert.alert(
      'Remove this card?',
      'It will no longer be available for renewals. You can add it again later.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => void run(() => removePaymentMethod(user.userId, card.id), 'Card removed.'),
        },
      ]
    );
  }

  return (
    <>
      <View style={styles.options}>
        {cards == null ? (
          loadFailed ? null : (
            <Text style={styles.hint}>Loading your cards...</Text>
          )
        ) : cards.length === 0 ? (
          <Text style={styles.placeholder}>No cards saved yet.</Text>
        ) : (
          <View style={styles.cardList}>
            {cards.map((card) => (
              <View key={card.id} style={styles.payCard}>
                <Icon
                  ios="creditcard"
                  android="credit_card"
                  size={20}
                  color={
                    light
                      ? 'rgba(51, 65, 85, 0.75)'
                      : light
                        ? 'rgba(51, 65, 85, 0.75)'
                        : 'rgba(226, 232, 240, 0.75)'
                  }
                />
                <View style={styles.payDetails}>
                  <Text style={styles.payNumber}>{cardLabel(card)}</Text>
                  {cardExpiry(card) ? (
                    <Text style={styles.payExpiry}>{cardExpiry(card)}</Text>
                  ) : null}
                </View>
                {card.isDefault ? (
                  <Text style={styles.badge}>Default</Text>
                ) : (
                  <CardButton
                    label="Make default"
                    tone="ghost"
                    disabled={busy}
                    onPress={() =>
                      void run(
                        () => setDefaultPaymentMethod(user.userId, card.id),
                        'Default card updated.'
                      )
                    }
                  />
                )}
                <Pressable
                  onPress={() => askToRemove(card)}
                  disabled={busy}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${cardLabel(card)}`}
                  style={({ pressed }) => [styles.remove, pressed && styles.removePressed]}>
                  <Icon ios="trash" android="delete" size={16} color="rgba(248, 113, 113, 0.85)" />
                </Pressable>
              </View>
            ))}
          </View>
        )}
        {message ? (
          <Text
            style={[styles.hint, message.error && styles.errorText]}
            accessibilityLiveRegion="polite">
            {message.text}
          </Text>
        ) : null}
        <Text style={styles.hint}>New cards are added on the Ksetaria website.</Text>
      </View>
    </>
  );
}

// --- Account ------------------------------------------------------------------------

/** What has to be typed before the account can be deleted. */
const DELETE_WORD = 'DELETE';

function AccountPanel({ scrollToEnd }: { scrollToEnd: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const { user } = useSignedInUser();
  return (
    <View style={styles.options}>
      <View style={styles.accountRows}>
        <View style={styles.boxRow}>
          <Text style={styles.boxLabel}>Username</Text>
          <Text style={[styles.value, styles.valueShrink]} numberOfLines={1}>
            {user.userName}
          </Text>
        </View>
        <View style={styles.boxRow}>
          <Text style={styles.boxLabel}>Email</Text>
          <Text style={[styles.value, styles.valueShrink]} numberOfLines={1}>
            {user.email}
          </Text>
        </View>
      </View>
      <DeleteAccountSection scrollToEnd={scrollToEnd} />
    </View>
  );
}

/**
 * Deleting the account, which nothing can undo: the button only opens the
 * question, and the word has to be typed before the second one works.
 */
function DeleteAccountSection({ scrollToEnd }: { scrollToEnd: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const { deleteAccount } = useAuth();
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const confirmed = typed.trim().toUpperCase() === DELETE_WORD;

  function cancel() {
    setAsking(false);
    setTyped('');
    setError('');
  }

  async function submit() {
    if (!confirmed || deleting) return;
    Keyboard.dismiss();
    setDeleting(true);
    setError('');
    try {
      // Signs out as well, which closes Settings.
      await deleteAccount();
      Alert.alert('Account Deleted', 'Your Ksetaria account and its data have been deleted.');
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : 'Could not delete your account. Please try again.'
      );
      setDeleting(false);
    }
  }

  return (
    <Section title="Delete Account">
      <Text style={styles.hint}>
        This permanently deletes your profile, tasks, reminders, routines, notes, mail and
        familiars. An Adventurer Pass subscription is cancelled straight away. This cannot be
        undone.
      </Text>
      {asking ? (
        <Animated.View entering={FadeIn.duration(160)} style={styles.deleteForm}>
          <Text style={styles.optionLabel}>Type {DELETE_WORD} to confirm.</Text>
          <TextField
            value={typed}
            onChangeText={setTyped}
            placeholder={DELETE_WORD}
            autoFocus
            // The buttons under the field have to clear the keyboard as well.
            onFocus={() => {
              const shown = Keyboard.addListener('keyboardDidShow', () => {
                shown.remove();
                scrollToEnd();
              });
            }}
            autoCorrect={false}
            autoCapitalize="characters"
            returnKeyType="done"
            editable={!deleting}
            accessibilityLabel={`Type ${DELETE_WORD} to confirm`}
            style={styles.countrySearch}
          />
          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <View style={styles.deleteActions}>
            <CardButton label="Cancel" tone="ghost" onPress={cancel} disabled={deleting} />
            <CardButton
              label={deleting ? 'Deleting…' : 'Delete Account'}
              tone="danger"
              onPress={() => void submit()}
              disabled={!confirmed || deleting}
            />
          </View>
        </Animated.View>
      ) : (
        <View style={styles.deleteActions}>
          <CardButton label="Delete Account" tone="danger" onPress={() => setAsking(true)} />
        </View>
      )}
    </Section>
  );
}

// --- About --------------------------------------------------------------------------

function AboutPanel() {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  // A document replaces the panel rather than opening another card over this one.
  const [document, setDocument] = useState<LegalDocument | null>(null);
  if (document) return <LegalDocumentView document={document} onBack={() => setDocument(null)} />;

  const email = LEGAL_PLACEHOLDERS.supportEmail;
  return (
    <>
      <View style={styles.options}>
        {LEGAL_DOCUMENTS.map((doc) => (
          <Pressable
            key={doc.id}
            onPress={() => setDocument(doc)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.boxRow, pressed && styles.boxRowPressed]}>
            <Text style={styles.boxLabel}>{doc.label}</Text>
            <Icon
              ios="chevron.right"
              android="chevron_right"
              size={15}
              color={
                light
                  ? 'rgba(51, 65, 85, 0.6)'
                  : light
                    ? 'rgba(51, 65, 85, 0.6)'
                    : 'rgba(226, 232, 240, 0.55)'
              }
            />
          </Pressable>
        ))}
        <View style={styles.boxRow}>
          <Text style={styles.boxLabel}>Contact Support</Text>
          <Pressable
            onPress={() => void Linking.openURL(`mailto:${email}`)}
            accessibilityRole="link">
            <Text style={[styles.link, styles.linkWhite]}>{email}</Text>
          </Pressable>
        </View>
        <View style={styles.boxRow}>
          <Text style={styles.boxLabel}>Version</Text>
          <Text style={styles.value}>Beta</Text>
        </View>
      </View>
    </>
  );
}

const EMAIL = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;

/** Addresses inside sentences become mail links. */
function WithEmailLinks({ text }: { text: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <>
      {text.split(EMAIL).map((part, index) =>
        index % 2 === 1 ? (
          <RNText
            key={index}
            style={styles.link}
            accessibilityRole="link"
            onPress={() => {
              tapHaptic();
              void Linking.openURL(`mailto:${part}`);
            }}>
            {part}
          </RNText>
        ) : (
          part
        )
      )}
    </>
  );
}

function LegalBody({ body }: { body: readonly LegalBlock[] }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <>
      {body.map((block, index) =>
        typeof block === 'string' ? (
          <Text key={index} style={styles.docParagraph}>
            <WithEmailLinks text={block} />
          </Text>
        ) : (
          <View key={index} style={styles.docList}>
            {block.map((item) => (
              <View key={item} style={styles.docListItem}>
                <Text style={styles.docParagraph}>•</Text>
                <Text style={[styles.docParagraph, styles.flex]}>
                  <WithEmailLinks text={item} />
                </Text>
              </View>
            ))}
          </View>
        )
      )}
    </>
  );
}

const HEADING = /^(\d+\.)\s+(.*)$/;

function LegalDocumentView({ document, onBack }: { document: LegalDocument; onBack: () => void }) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  return (
    <>
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        style={({ pressed }) => [styles.back, pressed && styles.backPressed]}>
        <Icon
          ios="chevron.left"
          android="chevron_left"
          size={14}
          color={
            light
              ? 'rgba(51, 65, 85, 0.75)'
              : light
                ? 'rgba(51, 65, 85, 0.75)'
                : 'rgba(226, 232, 240, 0.75)'
          }
        />
        <Text style={styles.backText}>{LEGAL_BACK_LABEL}</Text>
      </Pressable>
      <Text style={styles.panelTitle} accessibilityRole="header">
        {document.title}
      </Text>
      <Text style={styles.docMeta}>
        {LEGAL_UPDATED_LABEL}: {document.lastUpdated}
      </Text>
      <LegalBody body={document.intro} />
      {document.sections.map((section) => {
        const [, number, title] = section.heading.match(HEADING) ?? [];
        return (
          <View key={section.heading} style={styles.docSection}>
            <View style={styles.docHeading}>
              {number ? (
                <Text style={[styles.docHeadingText, styles.docNumber]}>{number}</Text>
              ) : null}
              <Text style={[styles.docHeadingText, styles.flex]}>{title ?? section.heading}</Text>
            </View>
            <View style={number ? styles.docBody : undefined}>
              <LegalBody body={section.body} />
            </View>
          </View>
        );
      })}
    </>
  );
}

const SWITCH_WIDTH = 41.6;
const THUMB = 17.6;
const SWITCH_PAD = 2.9;
const SWITCH_TRAVEL = SWITCH_WIDTH - THUMB - SWITCH_PAD * 2 - 2;

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  const MUTED = light ? 'rgba(51, 65, 85, 0.78)' : 'rgba(226, 232, 240, 0.78)';
  const FAINT = light ? 'rgba(51, 65, 85, 0.62)' : 'rgba(226, 232, 240, 0.62)';
  const LABEL = light ? 'rgba(15, 23, 42, 0.782)' : 'rgba(248, 250, 252, 0.92)';
  const LINK = light ? '#7c3aed' : '#c4b5fd';
  return StyleSheet.create({
    flex: { flex: 1 },
    // The page's name, as large as Profile's.
    title: { fontFamily: fonts.bold, fontSize: 25.6, lineHeight: 31, color: palette.text },

    // The tabs and their panel, inset from the page's edges.
    folder: { marginTop: 4, marginHorizontal: 12 },

    panelScroll: { flex: 1 },
    // Open at the top, where its tab is; the tab's outline carries down its sides.
    panel: {
      paddingTop: 13.6,
      paddingHorizontal: 12,
      paddingBottom: 14,
      borderWidth: 1,
      borderTopWidth: 0,
      borderColor: folderLine(palette),
      borderBottomLeftRadius: 12,
      borderBottomRightRadius: 12,
    },
    panelInner: { gap: 10.4 },
    // A legal document's name, over its text.
    panelTitle: {
      fontFamily: fonts.semibold,
      fontSize: 15.2,
      letterSpacing: -0.15,
      color: light ? '#1e293b' : '#f8fafc',
    },
    options: { gap: 18.4 },

    section: {
      gap: 12,
      paddingTop: 13.6,
      paddingHorizontal: 16,
      paddingBottom: 16,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
      backgroundColor: light ? 'rgba(255, 255, 255, 0.72)' : 'rgba(15, 23, 42, 0.22)',
    },
    sectionTitle: {
      marginBottom: 8.8,
      fontFamily: fonts.semibold,
      fontSize: 16.8,
      letterSpacing: -0.17,
      color: LABEL,
    },
    themes: { flexDirection: 'row', gap: 17.6 },
    themeOption: { alignItems: 'center', gap: 7.2 },
    swatch: {
      width: 52,
      height: 52,
      borderRadius: 26,
      borderWidth: 2,
      borderColor: light ? 'rgba(15, 23, 42, 0.238)' : 'rgba(255, 255, 255, 0.28)',
    },
    swatchDark: {
      experimental_backgroundImage: 'radial-gradient(circle at 35% 30%, #3f3f46 0%, #18181b 68%)',
    },
    swatchLight: {
      experimental_backgroundImage: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #e2e8f0 72%)',
    },
    swatchSelected: {
      borderColor: light ? '#7c3aed' : '#a78bfa',
      boxShadow: '0 0 0 3px rgba(139, 92, 246, 0.35)',
    },
    themeLabel: { fontFamily: fonts.regular, fontSize: 12.5, color: MUTED },
    themeLabelSelected: { color: light ? '#7c3aed' : '#c4b5fd' },
    optionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 16,
      marginTop: 4,
    },
    optionCopy: { flex: 1, gap: 5.6, minWidth: 0 },
    optionLabel: {
      flexShrink: 1,
      fontFamily: fonts.medium,
      fontSize: 15,
      lineHeight: 18,
      color: LABEL,
    },
    optionActions: { gap: 3.2, alignItems: 'stretch' },
    hint: { fontFamily: fonts.regular, fontSize: 13.1, lineHeight: 19, color: FAINT },
    errorText: { color: light ? '#dc2626' : '#fca5a5' },
    error: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: light ? '#dc2626' : '#fca5a5',
    },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 13.6 },

    switch: {
      width: SWITCH_WIDTH,
      height: 23.2,
      justifyContent: 'center',
      paddingHorizontal: SWITCH_PAD,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.153)' : 'rgba(255, 255, 255, 0.18)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
    },
    switchOn: { borderColor: 'rgba(139, 92, 246, 0.7)', backgroundColor: '#7c3aed' },
    thumb: {
      width: THUMB,
      height: THUMB,
      borderRadius: 999,
      backgroundColor: light ? '#1e293b' : '#f8fafc',
    },

    button: {
      minHeight: 37.6,
      paddingHorizontal: 16,
      borderRadius: 10,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonPrimary: { borderColor: 'transparent', backgroundColor: palette.action },
    buttonPrimaryPressed: { backgroundColor: palette.actionPressed },
    buttonGhost: {
      borderColor: light ? 'rgba(15, 23, 42, 0.17)' : 'rgba(255, 255, 255, 0.2)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.051)' : 'rgba(255, 255, 255, 0.06)',
    },
    buttonGhostPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
    },
    buttonDanger: {
      borderColor: 'rgba(248, 113, 113, 0.4)',
      backgroundColor: 'rgba(239, 68, 68, 0.12)',
    },
    buttonDangerPressed: { backgroundColor: 'rgba(239, 68, 68, 0.22)' },
    buttonDisabled: { opacity: 0.55 },
    buttonText: { fontFamily: fonts.semibold, fontSize: 14, color: palette.text },
    buttonTextPrimary: { color: palette.onAction },

    // System's holiday country: the button, and the list it opens.
    countryButton: {
      flexDirection: 'row',
      gap: 7,
      flexShrink: 1,
      maxWidth: '58%',
      paddingHorizontal: 12,
    },
    flag: { fontSize: 17, lineHeight: 22 },
    countryPicker: { gap: 8, marginTop: 4 },
    countrySearch: { minHeight: 42, paddingVertical: 10, fontSize: 15, borderRadius: 10 },
    countryList: {
      maxHeight: 288,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
    },
    countryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 44,
      paddingHorizontal: 12,
    },
    countryRowSelected: { backgroundColor: palette.accentSoft },
    countryName: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: LABEL },
    countryNameSelected: { fontFamily: fonts.semibold, color: light ? '#6d28d9' : '#e9d5ff' },
    countryEmpty: { padding: 12 },

    placeholder: {
      paddingVertical: 13.6,
      paddingHorizontal: 16,
      borderRadius: 10,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: light ? 'rgba(15, 23, 42, 0.136)' : 'rgba(255, 255, 255, 0.16)',
      backgroundColor: light ? 'rgba(255, 255, 255, 0.72)' : 'rgba(15, 23, 42, 0.22)',
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 20,
      color: FAINT,
    },
    cardList: { gap: 9.6 },
    payCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 11.2,
      paddingHorizontal: 13.6,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.043)' : 'rgba(255, 255, 255, 0.05)',
    },
    payDetails: { flex: 1, minWidth: 0 },
    payNumber: { fontFamily: fonts.semibold, fontSize: 14.7, color: light ? '#1e293b' : '#ffffff' },
    payExpiry: {
      fontFamily: fonts.regular,
      fontSize: 12.5,
      color: light ? 'rgba(51, 65, 85, 0.6)' : 'rgba(226, 232, 240, 0.55)',
    },
    badge: {
      overflow: 'hidden',
      paddingVertical: 3,
      paddingHorizontal: 9,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: 'rgba(196, 181, 253, 0.45)',
      backgroundColor: 'rgba(196, 181, 253, 0.2)',
      fontFamily: fonts.semibold,
      fontSize: 12,
      color: light ? '#6d28d9' : '#e9d5ff',
    },
    remove: {
      width: 32,
      height: 32,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    removePressed: { backgroundColor: 'rgba(248, 113, 113, 0.14)' },

    // Account: who is signed in, and the question before deleting.
    accountRows: { gap: 9.6 },
    valueShrink: { flexShrink: 1 },
    deleteForm: { gap: 10 },
    deleteActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },

    boxRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 16,
      paddingVertical: 13.6,
      paddingHorizontal: 16,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
      backgroundColor: light ? 'rgba(255, 255, 255, 0.72)' : 'rgba(15, 23, 42, 0.22)',
    },
    boxRowPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
    },
    boxLabel: {
      flexShrink: 1,
      fontFamily: fonts.medium,
      fontSize: 15.2,
      lineHeight: 21,
      color: LABEL,
    },
    value: { fontFamily: fonts.regular, fontSize: 14.4, color: MUTED },
    link: { fontFamily: fonts.regular, fontSize: 14, color: LINK, textDecorationLine: 'underline' },
    // The support address in About: white, still underlined as a link.
    linkWhite: { color: light ? '#1e293b' : '#ffffff' },

    back: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      alignSelf: 'flex-start',
      marginBottom: 5.6,
      paddingVertical: 4.8,
      paddingLeft: 5.6,
      paddingRight: 8,
      borderRadius: 8,
    },
    backPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
    },
    backText: {
      fontFamily: fonts.regular,
      fontSize: 13.6,
      color: light ? 'rgba(51, 65, 85, 0.75)' : 'rgba(226, 232, 240, 0.75)',
    },
    docMeta: { fontFamily: fonts.regular, fontSize: 13.1, lineHeight: 19.7, color: MUTED },
    docSection: { marginTop: 17.6 },
    docHeading: { flexDirection: 'row', gap: 5.6, marginBottom: 7.2 },
    docHeadingText: {
      fontFamily: fonts.bold,
      fontSize: 15.2,
      lineHeight: 20,
      color: light ? '#1e293b' : '#f8fafc',
    },
    docNumber: { width: 28 },
    docBody: { paddingLeft: 33.6 },
    docParagraph: {
      marginBottom: 9.6,
      fontFamily: fonts.regular,
      fontSize: 14.1,
      lineHeight: 23.2,
      color: light ? 'rgba(51, 65, 85, 0.82)' : 'rgba(226, 232, 240, 0.82)',
    },
    docList: { marginBottom: 4 },
    docListItem: { flexDirection: 'row', gap: 8, paddingLeft: 4 },
  });
};
