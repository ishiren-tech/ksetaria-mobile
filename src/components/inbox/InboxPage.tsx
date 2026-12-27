import { Pressable } from '@/components/Pressable';
import { FolderTabs, folderLine } from '@/components/app/FolderTabs';
import { useState, type ComponentProps } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import {
  FullPageModal,
  FullPageScreen,
  PageHeaderIcon,
  PageTitleHeader,
  usePageBottomPadding,
} from '@/components/app/FullPage';
import { Icon, Text } from '@/components/ui';
import {
  InboxStatus,
  formatInboxRelative,
  formatInboxTimestamp,
  useInbox,
  type InboxItem,
  type InboxKind,
} from '@/lib/inbox';
import { listItemEntering } from '@/lib/listAnimation';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * The Mailbox and Notifications, opened from Home's header, as full pages
 * after Profile's design (FullPage): the page slides up over the app with
 * its title under a grey banner, and its buttons at the top right.
 *
 * The content is ksetaria-web's InboxCard at phone width, where its two
 * panes become one: All / Unread with the unread count, and Mark all read;
 * then the list, newest first, an unread one marked with a dot. Opening one
 * reads it in place of the list (and marks it read): its title, a ruled
 * divider with a spark, who sent it and when, then the message. From there
 * the back arrow returns to the list and the bin deletes it.
 */

type IconNames = Pick<ComponentProps<typeof Icon>, 'ios' | 'android'>;
type Filter = 'all' | 'unread';

type InboxCopy = {
  title: string;
  icon: IconNames;
  closeLabel: string;
  loading: string;
  empty: string;
  emptyUnread: string;
  deleteLabel: string;
  /** The facts named under an opened item's title. */
  meta: (item: InboxItem) => { label: string; value: string }[];
};

/** ksetaria-web data/mailbox.js and data/notificationBox.js. */
const COPY: Record<InboxKind, InboxCopy> = {
  mail: {
    title: 'Mailbox',
    icon: { ios: 'envelope', android: 'mail' },
    closeLabel: 'Close mailbox',
    loading: 'Loading mail…',
    empty: 'There are no mails yet.',
    emptyUnread: 'No unread mail.',
    deleteLabel: 'Delete mail',
    meta: (mail) => [
      { label: 'Sender', value: mail.sender ?? '' },
      { label: 'Time/Date', value: formatInboxTimestamp(mail.sendOn) },
    ],
  },
  notifications: {
    title: 'Notifications',
    icon: { ios: 'bell', android: 'notifications' },
    closeLabel: 'Close notifications',
    loading: 'Loading notifications…',
    empty: 'There are no notifications yet.',
    emptyUnread: 'No unread notifications.',
    deleteLabel: 'Delete notification',
    meta: (notification) => [
      { label: 'Time/Date', value: formatInboxTimestamp(notification.sendOn) },
    ],
  },
};

export function InboxPage({
  kind,
  visible,
  onClose,
}: {
  kind: InboxKind;
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <FullPageModal visible={visible} onClose={onClose}>
      {/* Mounted while open only, so it opens on the list every time and asks for the latest. */}
      <InboxContent kind={kind} onClose={onClose} />
    </FullPageModal>
  );
}

function InboxContent({ kind, onClose }: { kind: InboxKind; onClose: () => void }) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const copy = COPY[kind];
  const inbox = useInbox(kind);
  const bottomPadding = usePageBottomPadding(24);
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const unreadCount = inbox.items.filter((item) => item.status === InboxStatus.Sent).length;
  const visibleItems =
    filter === 'unread'
      ? inbox.items.filter((item) => item.status === InboxStatus.Sent)
      : inbox.items;
  // Gone (deleted, or not in a refetch) means back to the list.
  const selected = inbox.items.find((item) => item.id === selectedId) ?? null;

  function open(item: InboxItem) {
    setSelectedId(item.id);
    // Opening is what reading means; the server ignores a repeat.
    if (item.status === InboxStatus.Sent) void inbox.markRead(item.id);
  }

  function remove(item: InboxItem) {
    setSelectedId(null);
    void inbox.remove(item.id);
  }

  return (
    <FullPageScreen
      label={selected ? selected.title : copy.title}
      actions={
        <>
          {selected ? (
            <>
              <PageHeaderIcon
                ios="arrow.left"
                android="arrow_back"
                label="Back to the list"
                onPress={() => setSelectedId(null)}
              />
              <PageHeaderIcon
                ios="trash"
                android="delete"
                label={`${copy.deleteLabel}: ${selected.title}`}
                onPress={() => remove(selected)}
              />
            </>
          ) : null}
          <PageHeaderIcon ios="xmark" android="close" label={copy.closeLabel} onPress={onClose} />
        </>
      }>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={bottomPadding}
        showsVerticalScrollIndicator={false}>
        <PageTitleHeader>
          <View style={styles.titleRow}>
            <Icon ios={copy.icon.ios} android={copy.icon.android} size={22} color={palette.text} />
            <Text style={styles.title} accessibilityRole="header">
              {copy.title}
            </Text>
          </View>
        </PageTitleHeader>

        {inbox.isLoading ? (
          <Text style={styles.empty}>{copy.loading}</Text>
        ) : inbox.loadError ? (
          <Text style={styles.empty} accessibilityRole="alert">
            {inbox.loadError}
          </Text>
        ) : inbox.items.length === 0 ? (
          <Text style={styles.empty}>{copy.empty}</Text>
        ) : selected ? (
          <Animated.View key={selected.id} entering={FadeIn.duration(200)} style={styles.section}>
            <InboxDetail item={selected} meta={copy.meta(selected)} />
          </Animated.View>
        ) : (
          // Folder tabs, as in Settings: the open one opens into the list below it.
          <View style={styles.folder}>
            <Toolbar
              filter={filter}
              onFilterChange={setFilter}
              unreadCount={unreadCount}
              onMarkAllRead={() => void inbox.markAllRead()}
            />
            <View style={styles.panel}>
              {visibleItems.length === 0 ? (
                <Text style={styles.panelEmpty}>
                  {filter === 'unread' ? copy.emptyUnread : copy.empty}
                </Text>
              ) : (
                <View style={styles.list}>
                  {visibleItems.map((item, index) => (
                    <InboxRow key={item.id} item={item} index={index} onPress={() => open(item)} />
                  ))}
                </View>
              )}
            </View>
          </View>
        )}
      </ScrollView>
    </FullPageScreen>
  );
}

/** All / Unread as folder tabs on the left, Mark all read on the line to the right. */
function Toolbar({
  filter,
  onFilterChange,
  unreadCount,
  onMarkAllRead,
}: {
  filter: Filter;
  onFilterChange: (filter: Filter) => void;
  unreadCount: number;
  onMarkAllRead: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <FolderTabs
      tabs={[
        { id: 'all', label: 'All' },
        {
          id: 'unread',
          label: 'Unread',
          badge:
            unreadCount > 0 ? (
              <View style={styles.count}>
                <Text style={styles.countText}>{unreadCount}</Text>
              </View>
            ) : undefined,
        },
      ]}
      value={filter}
      onChange={onFilterChange}
      // On the line to the right; nothing to mark, nothing to offer.
      trailing={
        unreadCount > 0 ? (
          <Pressable
            onPress={onMarkAllRead}
            accessibilityRole="button"
            style={({ pressed }) => [styles.markAll, pressed && styles.markAllPressed]}>
            <Text style={styles.markAllText}>Mark all read</Text>
          </Pressable>
        ) : null
      }
    />
  );
}

/** One row: just enough to choose between them; the message is for opening. */
function InboxRow({
  item,
  index,
  onPress,
}: {
  item: InboxItem;
  index: number;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const unread = item.status === InboxStatus.Sent;
  return (
    <Animated.View entering={listItemEntering(index)}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={[unread ? 'Unread' : null, item.title, formatInboxRelative(item.sendOn)]
          .filter(Boolean)
          .join(', ')}
        style={({ pressed }) => [
          styles.row,
          unread && styles.rowUnread,
          pressed && styles.rowPressed,
        ]}>
        <View style={styles.rowTitleLine}>
          {unread ? <View style={styles.dot} /> : null}
          <Text style={[styles.rowTitle, unread && styles.rowTitleUnread]} numberOfLines={2}>
            {item.title}
          </Text>
        </View>
        <Text style={styles.rowDate}>{formatInboxRelative(item.sendOn)}</Text>
      </Pressable>
    </Animated.View>
  );
}

/** One item read in full: title, divider, the facts about it, then the message. */
function InboxDetail({
  item,
  meta,
}: {
  item: InboxItem;
  meta: { label: string; value: string }[];
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.detail}>
      <View style={styles.detailHeader}>
        <Text style={styles.detailTitle} accessibilityRole="header">
          {item.title}
        </Text>
        {/* The rule carries the separation; the spark is the welcome popup's. */}
        <View style={styles.divider} importantForAccessibility="no-hide-descendants">
          <View style={[styles.dividerLine, styles.dividerLineLeft]} />
          <Icon ios="sparkle" android="auto_awesome" size={14} color={palette.accentText} />
          <View style={[styles.dividerLine, styles.dividerLineRight]} />
        </View>
        {meta.map((row) => (
          <View key={row.label} style={styles.metaRow}>
            <Text style={styles.metaLabel}>{row.label}</Text>
            <Text style={styles.metaValue}>{row.value}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.body} selectable>
        {item.body}
      </Text>
    </View>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  // The divider's rule: white on dark, slate on light.
  const rule = light ? 'rgba(15, 23, 42, ' : 'rgba(255, 255, 255, ';
  return StyleSheet.create({
    flex: { flex: 1 },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    title: { fontFamily: fonts.bold, fontSize: 25.6, lineHeight: 31, color: palette.text },
    pressed: { backgroundColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)' },

    folder: { marginTop: 4, marginHorizontal: 12 },
    count: {
      minWidth: 20,
      height: 20,
      paddingHorizontal: 5,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: palette.accent,
    },
    countText: { fontFamily: fonts.bold, fontSize: 11.5, color: '#ffffff' },
    markAll: { paddingVertical: 6, paddingHorizontal: 8, borderRadius: 8 },
    markAllPressed: { opacity: 0.6 },
    markAllText: { fontFamily: fonts.medium, fontSize: 13.5, color: palette.text },

    section: { paddingTop: 14, paddingHorizontal: 16 },
    // Open at the top, where its tab is; the tab's outline carries down its sides.
    panel: {
      padding: 12,
      borderWidth: 1,
      borderTopWidth: 0,
      borderColor: folderLine(palette),
      borderBottomLeftRadius: 12,
      borderBottomRightRadius: 12,
    },
    list: { gap: 8 },
    row: {
      gap: 6,
      paddingVertical: 13,
      paddingHorizontal: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(241, 245, 249, 0.72)' : 'rgba(18, 18, 22, 0.72)',
    },
    // Unread carries the accent on its border as well as the dot.
    rowUnread: { borderColor: 'rgba(196, 181, 253, 0.4)' },
    rowPressed: { backgroundColor: light ? 'rgba(226, 232, 240, 0.85)' : 'rgba(32, 33, 41, 0.82)' },
    rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 9 },
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.accent },
    rowTitle: {
      flex: 1,
      fontFamily: fonts.medium,
      fontSize: 15,
      lineHeight: 21,
      color: light ? 'rgba(15, 23, 42, 0.731)' : 'rgba(248, 250, 252, 0.86)',
    },
    rowTitleUnread: { fontFamily: fonts.semibold, color: palette.text },
    rowDate: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.textMuted },

    detail: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.119)' : 'rgba(255, 255, 255, 0.14)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.051)' : 'rgba(255, 255, 255, 0.06)',
      overflow: 'hidden',
    },
    detailHeader: {
      gap: 10,
      paddingTop: 20,
      paddingBottom: 16,
      paddingHorizontal: 18,
      borderBottomWidth: 1,
      borderBottomColor: light ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.07)',
    },
    detailTitle: {
      fontFamily: fonts.bold,
      fontSize: 19,
      lineHeight: 25,
      color: palette.text,
      textAlign: 'center',
    },
    divider: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 2 },
    dividerLine: { flex: 1, height: 1 },
    dividerLineLeft: {
      experimental_backgroundImage: `linear-gradient(90deg, ${rule}0) 0%, ${rule}0.3) 70%)`,
    },
    dividerLineRight: {
      experimental_backgroundImage: `linear-gradient(90deg, ${rule}0.3) 30%, ${rule}0) 100%)`,
    },
    metaRow: { flexDirection: 'row', gap: 12 },
    metaLabel: { width: 84, fontFamily: fonts.medium, fontSize: 13.5, color: palette.textMuted },
    metaValue: { flex: 1, fontFamily: fonts.medium, fontSize: 13.5, color: palette.text },
    body: {
      paddingVertical: 16,
      paddingHorizontal: 18,
      fontFamily: fonts.regular,
      fontSize: 15,
      lineHeight: 23,
      color: palette.text,
    },

    empty: {
      paddingVertical: 36,
      paddingHorizontal: 24,
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 21,
      color: palette.textMuted,
    },
    panelEmpty: {
      paddingVertical: 24,
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 21,
      color: palette.textMuted,
    },
  });
};
