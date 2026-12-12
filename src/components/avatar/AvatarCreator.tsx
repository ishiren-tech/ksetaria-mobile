import { BlurView } from 'expo-blur';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, { FadeIn, css, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon, Text } from '@/components/ui';
import {
  AVATAR_CATALOG,
  AVATAR_CREATOR_COPY,
  AVATAR_CREATOR_OPEN_DELAY_MS,
} from '@/lib/avatar/catalog';
import {
  clearPart,
  createDefaultAvatar,
  getPalette,
  getPart,
  getSelectedIds,
  hasAvatar,
  isOptionSelected,
  isPartFull,
  normalizeAvatar,
  previewOption,
  selectOption,
  setColor,
  type Avatar,
  type AvatarStage,
} from '@/lib/avatar/model';
import { useProfile, useSaveAvatar } from '@/lib/queries';
import { fonts } from '@/theme';

import { AvatarFigure, preloadAvatarSprites } from './AvatarFigure';
import { AC, CardCorners, PreviewHalo, StageIcon, StarDivider, TitleLeaf } from './AvatarOrnaments';

/*
 * The avatar creator, after ksetaria-web's AvatarCreator and the avatar
 * engine's AvatarEditor at phone width (avatar-creator.css max-width 600px).
 * It opens once, a moment after sign-in, for someone with no avatar yet, and
 * saves to their profile. A card over the app: the title, a tab per stage, the
 * avatar turning in its halo, the stage's choices (cards that scroll sideways,
 * then colours), and Back / Next with the steps between them. Save on the last
 * stage asks first.
 */

const CATALOG = AVATAR_CATALOG;
const COPY = AVATAR_CREATOR_COPY;

/** Opens the creator for a signed-in user whose profile has no avatar. */
export function AvatarCreatorGate() {
  const profileQuery = useProfile();
  const save = useSaveAvatar();
  const [open, setOpen] = useState(false);
  // The session's copy can be older than an avatar saved on another device,
  // so only a fresh answer from the API decides.
  const needsAvatar = profileQuery.isFetchedAfterMount && !hasAvatar(profileQuery.data?.avatar);

  useEffect(() => {
    if (!needsAvatar) return;
    // The editor shows nothing until its sprites are in, so loading starts now.
    void preloadAvatarSprites(createDefaultAvatar(CATALOG));
    const timer = setTimeout(() => setOpen(true), AVATAR_CREATOR_OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [needsAvatar]);

  return (
    <AvatarCreator
      visible={open && needsAvatar}
      onSave={async (avatar) => {
        await save.mutateAsync(avatar);
        setOpen(false);
      }}
    />
  );
}

export function AvatarCreator({
  visible,
  initialAvatar,
  onSave,
}: {
  visible: boolean;
  initialAvatar?: unknown;
  /** Rejecting keeps the creator open with its save error. */
  onSave: (avatar: Avatar) => Promise<void>;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      {/* Mounted while open only, so each opening starts on the first stage. */}
      <CreatorCard initialAvatar={initialAvatar} onSave={onSave} />
    </Modal>
  );
}

const stagePartIds = (stage: AvatarStage) => (stage.parts ? [...stage.parts] : [stage.part!]);
const stageColorKeys = (stage: AvatarStage) =>
  stage.colors ? [...stage.colors] : stage.color ? [stage.color] : [];

function framingAspect(framing: string) {
  const [, , width, height] = CATALOG.canvas.framings[framing] ?? CATALOG.canvas.framings.full;
  return width / height;
}

const spark = (angle: number) =>
  css.keyframes({
    '0%': {
      opacity: 0,
      transform: [{ rotate: `${angle}deg` }, { translateX: 7 }, { scale: 1 }],
    },
    '15%': { opacity: 1 },
    '100%': {
      opacity: 0,
      transform: [{ rotate: `${angle}deg` }, { translateX: 24 }, { scale: 0.5 }],
    },
  });
const PROGRESS_SPARKS = [
  { angle: -90, delay: 0 },
  { angle: -30, delay: -0.5 },
  { angle: 30, delay: -1.1 },
  { angle: 90, delay: -0.3 },
  { angle: 150, delay: -0.8 },
  { angle: 210, delay: -1.4 },
].map((item) => ({ ...item, keyframes: spark(item.angle) }));

function CreatorCard({
  initialAvatar,
  onSave,
}: {
  initialAvatar?: unknown;
  onSave: (avatar: Avatar) => Promise<void>;
}) {
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [avatar, setAvatar] = useState<Avatar>(() =>
    initialAvatar ? normalizeAvatar(CATALOG, initialAvatar) : createDefaultAvatar(CATALOG)
  );
  const [stageIndex, setStageIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const stages = CATALOG.stages;
  const stage = stages[stageIndex];
  const isFirst = stageIndex === 0;
  const isLast = stageIndex === stages.length - 1;

  const cardWidth = Math.min(width - 24, 560);
  const padding = 20;
  const inner = cardWidth - padding * 2;
  const previewSize = Math.min(inner, 240);

  const change = (update: (current: Avatar) => Avatar) => setAvatar((current) => update(current));

  function goTo(index: number) {
    setStageIndex(Math.min(Math.max(index, 0), stages.length - 1));
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await onSave(avatar);
    } catch {
      setError(COPY.saveError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.scene}>
      <BlurView style={StyleSheet.absoluteFill} intensity={14} tint="dark" />
      <View style={[StyleSheet.absoluteFill, styles.backdrop]} />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          scrollEnabled={!confirming}>
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(450)}
            style={[styles.card, { width: cardWidth, padding }]}
            accessibilityViewIsModal
            accessibilityLabel={COPY.title}>
            <BlurView style={StyleSheet.absoluteFill} intensity={40} tint="dark" />
            <View style={[StyleSheet.absoluteFill, styles.cardGlass]} />
            <CardCorners size={44} />

            {/* The title, between its leaves, then the star divider. */}
            <View style={styles.header} pointerEvents={confirming ? 'none' : 'auto'}>
              <View style={styles.titleRow}>
                <TitleLeaf size={18} flip />
                <Text style={styles.title} accessibilityRole="header">
                  {COPY.title}
                </Text>
                <TitleLeaf size={18} />
              </View>
              <Text style={styles.intro}>{COPY.intro}</Text>
              <StarDivider width={Math.min(inner, 272)} />
            </View>

            {/* A tab per stage: icons only at this width. */}
            <View style={styles.tabs} accessibilityRole="tablist">
              {stages.map((item, index) => {
                const current = index === stageIndex;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => goTo(index)}
                    disabled={saving || confirming}
                    accessibilityRole="tab"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected: current }}
                    style={[styles.tab, current && styles.tabCurrent]}>
                    <StageIcon
                      stageId={item.id}
                      size={18.4}
                      color={current ? AC.accentText : AC.text}
                    />
                  </Pressable>
                );
              })}
            </View>

            {/* The avatar, turning in its halo. */}
            <View style={[styles.showcase, { width: previewSize, height: previewSize }]}>
              <PreviewHalo size={previewSize} />
              <AvatarFigure
                avatar={avatar}
                size={{ width: previewSize, height: previewSize }}
                animated
                loader
                loaderColor={AC.text}
                accessibilityLabel="Your avatar"
              />
            </View>

            {/* The stage's choices. */}
            <Animated.View
              key={stage.id}
              entering={reduceMotion ? undefined : FadeIn.duration(250)}
              style={styles.stage}>
              {stagePartIds(stage).map((partId) => (
                <View key={partId} style={styles.section}>
                  <Text style={styles.sectionHeading} accessibilityRole="header">
                    {getPart(CATALOG, partId)?.label}
                  </Text>
                  <StageOptions
                    partId={partId}
                    avatar={avatar}
                    onChange={change}
                    framing={stage.thumbnailFraming ?? CATALOG.editor.thumbnailFraming}
                    compact={stagePartIds(stage).length > 1}
                    width={inner}
                  />
                </View>
              ))}
              {stageColorKeys(stage).map((colorKey) => (
                <View key={colorKey} style={styles.section}>
                  <Text style={styles.sectionHeading} accessibilityRole="header">
                    {CATALOG.colors[colorKey].label}
                  </Text>
                  <StageColors colorKey={colorKey} avatar={avatar} onChange={change} />
                </View>
              ))}
            </Animated.View>

            {/* The steps, then Back and Next (Save on the last). */}
            <View style={styles.footer}>
              <View
                style={styles.progress}
                accessibilityLabel={`Step ${stageIndex + 1} of ${stages.length}`}>
                {stages.map((item, index) => {
                  const current = index === stageIndex;
                  const lit = index <= stageIndex;
                  return (
                    <View key={item.id} style={styles.progressStep}>
                      {index > 0 ? <View style={[styles.progressLine, lit && styles.lit]} /> : null}
                      <View
                        style={[
                          styles.progressDot,
                          lit && styles.progressDotLit,
                          current && styles.progressDotCurrent,
                        ]}>
                        {current && !reduceMotion
                          ? PROGRESS_SPARKS.map((item) => (
                              <Animated.View
                                key={item.angle}
                                style={[
                                  styles.spark,
                                  {
                                    animationName: item.keyframes,
                                    animationDuration: '1.8s',
                                    animationDelay: `${item.delay}s`,
                                    animationIterationCount: 'infinite',
                                    animationTimingFunction: 'ease-out',
                                  },
                                ]}
                              />
                            ))
                          : null}
                      </View>
                    </View>
                  );
                })}
              </View>
              <View style={styles.navRow}>
                <NavButton
                  label={COPY.back}
                  tone="back"
                  disabled={isFirst || saving}
                  onPress={() => goTo(stageIndex - 1)}
                />
                <NavButton
                  label={isLast ? COPY.save : COPY.next}
                  tone="next"
                  disabled={saving}
                  onPress={() => {
                    if (isLast) {
                      setError('');
                      setConfirming(true);
                    } else {
                      goTo(stageIndex + 1);
                    }
                  }}
                />
              </View>
            </View>

            {/* The check before saving, over the card. */}
            {confirming ? (
              <Animated.View
                entering={FadeIn.duration(200)}
                style={[StyleSheet.absoluteFill, styles.confirmScene]}>
                <View style={styles.confirm} accessibilityViewIsModal accessibilityRole="alert">
                  <View style={styles.confirmPortrait}>
                    <AvatarFigure
                      avatar={avatar}
                      size={{ width: 114, height: 114 }}
                      framing="portrait"
                      loader
                    />
                  </View>
                  <Text style={styles.confirmTitle} accessibilityRole="header">
                    {COPY.confirmTitle}
                  </Text>
                  <Text style={styles.confirmText}>{COPY.confirmText}</Text>
                  {error ? (
                    <Text style={styles.confirmError} accessibilityRole="alert">
                      {error}
                    </Text>
                  ) : null}
                  <View style={styles.confirmActions}>
                    <NavButton
                      label={COPY.confirmBack}
                      tone="back"
                      disabled={saving}
                      onPress={() => {
                        setConfirming(false);
                        setError('');
                      }}
                    />
                    <NavButton
                      label={saving ? COPY.saving : COPY.confirmSave}
                      tone="next"
                      disabled={saving}
                      onPress={() => void save()}
                    />
                  </View>
                </View>
              </Animated.View>
            ) : null}
          </Animated.View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function NavButton({
  label,
  tone,
  disabled,
  onPress,
}: {
  label: string;
  tone: 'back' | 'next';
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.nav,
        tone === 'back' ? styles.navBack : styles.navNext,
        pressed && (tone === 'back' ? styles.navBackPressed : styles.navNextPressed),
        disabled && styles.navDisabled,
      ]}>
      <Text style={styles.navText}>{label}</Text>
    </Pressable>
  );
}

// --- A part's options: cards in a row that scrolls sideways --------------------------------

const ARROW = 33.6;
const ARROW_GAP = 4.8;
const CARD_GAP = 12;
/** Room past a card's corner for the tick on a chosen one. */
const TICK_ROOM = 14;

function StageOptions({
  partId,
  avatar,
  onChange,
  framing,
  compact,
  width,
}: {
  partId: string;
  avatar: Avatar;
  onChange: (update: (current: Avatar) => Avatar) => void;
  framing: string;
  compact: boolean;
  width: number;
}) {
  const part = getPart(CATALOG, partId)!;
  const full = isPartFull(CATALOG, avatar, partId);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  // Where the row is scrolled to. Kept in a ref: the row re-renders only when
  // an arrow turns on or off, not on every scroll event.
  const offsetRef = useRef(0);
  const [offset, setOffset] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);

  // Wide close-ups (the eyes) get fewer, wider cards; a stage with two rows
  // fits one more to each. At this width each row shows one fewer.
  const aspect = framingAspect(framing);
  const perView = (aspect > 1.6 ? 3 : 4) + (compact ? 1 : 0) - 1;
  const rowWidth = width - 2 * (ARROW + ARROW_GAP);
  const cardWidth = (rowWidth - (perView - 1) * CARD_GAP) / perView;
  const cardHeight = cardWidth / aspect;
  const step = cardWidth + CARD_GAP;

  const cards = useMemo(() => {
    const options = part.options.map((option) => ({
      id: option.id,
      label: option.label,
      none: false,
      selected: isOptionSelected(avatar, partId, option.id),
      preview: previewOption(CATALOG, avatar, partId, option.id),
      choose: (current: Avatar) => selectOption(CATALOG, current, partId, option.id),
    }));
    return part.multiple
      ? [
          {
            id: '__none',
            label: 'None',
            none: true,
            selected: getSelectedIds(avatar, partId).length === 0,
            preview: avatar,
            choose: (current: Avatar) => clearPart(CATALOG, current, partId),
          },
          ...options,
        ]
      : options;
  }, [part, avatar, partId]);

  // Opening a stage shows its chosen card, even one far along the row.
  const selectedIndex = cards.findIndex((card) => card.selected);
  // Just far enough that its right edge, and the tick on its corner, are in view.
  const [initialOffset] = useState(() =>
    Math.max(0, selectedIndex * step + cardWidth + TICK_ROOM - rowWidth)
  );

  const canPrev = offset > 1;
  const canNext = offset + rowWidth < contentWidth - 1;
  const page = (direction: number) =>
    scroller.current?.scrollTo({
      x: Math.max(0, offsetRef.current + direction * rowWidth),
      animated: true,
    });

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x;
    offsetRef.current = x;
    if (x > 1 !== canPrev || x + rowWidth < contentWidth - 1 !== canNext) setOffset(x);
  };

  return (
    <View style={styles.carousel}>
      <CarouselArrow direction="prev" disabled={!canPrev} onPress={() => page(-1)} />
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentOffset={{ x: initialOffset, y: 0 }}
        onScroll={onScroll}
        scrollEventThrottle={32}
        onContentSizeChange={(contentW) => setContentWidth(contentW)}
        style={{ width: rowWidth }}
        // Room above and to the right for a chosen card's tick, which pokes out of its corner.
        contentContainerStyle={{
          gap: CARD_GAP,
          paddingTop: TICK_ROOM,
          paddingBottom: 6,
          paddingRight: TICK_ROOM,
        }}>
        {cards.map((card) => (
          <Pressable
            key={card.id}
            onPress={() => onChange(card.choose)}
            disabled={full && !card.selected && !card.none}
            accessibilityRole="button"
            accessibilityLabel={card.label}
            accessibilityState={{ selected: card.selected }}
            style={({ pressed }) => [
              styles.option,
              { width: cardWidth, height: cardHeight },
              card.selected && styles.optionSelected,
              pressed && styles.optionPressed,
            ]}>
            {card.none ? (
              <Icon ios="nosign" android="block" size={cardWidth * 0.42} color={AC.select} />
            ) : (
              <AvatarFigure
                avatar={card.preview}
                framing={framing}
                size={{ width: cardWidth * 0.94 - 12, height: cardHeight * 0.94 - 12 }}
                loader
                loaderColor={AC.optionLoader}
                style={framing === 'head' ? styles.optionFigureHead : undefined}
              />
            )}
            {card.selected ? <Check /> : null}
          </Pressable>
        ))}
      </ScrollView>
      <CarouselArrow direction="next" disabled={!canNext} onPress={() => page(1)} />
    </View>
  );
}

function CarouselArrow({
  direction,
  disabled,
  onPress,
}: {
  direction: 'prev' | 'next';
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={direction === 'prev' ? 'Previous options' : 'More options'}
      style={[styles.arrow, disabled && styles.arrowDisabled]}>
      <Icon
        ios={direction === 'prev' ? 'chevron.left' : 'chevron.right'}
        android={direction === 'prev' ? 'chevron_left' : 'chevron_right'}
        size={16}
        color={AC.text}
      />
    </Pressable>
  );
}

function Check() {
  return (
    <View style={styles.check} pointerEvents="none">
      <Icon ios="checkmark" android="check" size={13} color={AC.selectText} />
    </View>
  );
}

// --- A colour's swatches -------------------------------------------------------------------

function StageColors({
  colorKey,
  avatar,
  onChange,
}: {
  colorKey: string;
  avatar: Avatar;
  onChange: (update: (current: Avatar) => Avatar) => void;
}) {
  return (
    <View style={styles.swatches}>
      {getPalette(CATALOG, colorKey).map((entry) => {
        const selected = avatar.colors[colorKey] === entry.value;
        return (
          <Pressable
            key={entry.value}
            onPress={() => onChange((current) => setColor(current, colorKey, entry.value))}
            accessibilityRole="button"
            accessibilityLabel={entry.label}
            accessibilityState={{ selected }}
            style={({ pressed }) => [
              styles.swatch,
              { backgroundColor: entry.value },
              selected && styles.optionSelected,
              pressed && styles.optionPressed,
            ]}>
            {selected ? <Check /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { flex: 1 },
  backdrop: { backgroundColor: 'rgba(3, 7, 18, 0.55)' },
  safe: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 12 },
  card: {
    gap: 16,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: AC.cardBorder,
    overflow: 'hidden',
    boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 30px 80px rgba(0, 0, 0, 0.45)',
  },
  cardGlass: { backgroundColor: AC.cardBg },

  header: { alignItems: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: fonts.semibold, fontSize: 20.8, letterSpacing: 0.2, color: AC.title },
  intro: {
    marginTop: 9.6,
    marginBottom: 5.6,
    fontFamily: fonts.regular,
    fontSize: 13.1,
    textAlign: 'center',
    color: AC.text,
  },

  tabs: { flexDirection: 'row', justifyContent: 'center', gap: 4.8 },
  tab: {
    flex: 1,
    maxWidth: 46.4,
    minHeight: 41.6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 3,
    borderColor: AC.pillBorder,
    backgroundColor: AC.pillBg,
  },
  tabCurrent: { borderColor: AC.accent, backgroundColor: AC.accent },

  showcase: { alignSelf: 'center', marginVertical: 8 },

  stage: { gap: 13.6 },
  section: { gap: 4 },
  sectionHeading: { fontFamily: fonts.medium, fontSize: 16, color: AC.title },

  carousel: { flexDirection: 'row', alignItems: 'center', gap: ARROW_GAP },
  arrow: {
    width: ARROW,
    height: ARROW,
    borderRadius: ARROW / 2,
    borderWidth: 2,
    borderColor: AC.pillBorder,
    backgroundColor: AC.pillBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowDisabled: { opacity: 0.35 },
  option: {
    borderRadius: 16,
    borderWidth: 6,
    borderColor: 'transparent',
    backgroundColor: AC.optionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionFigureHead: { position: 'absolute', bottom: 0 },
  optionSelected: { borderColor: AC.select },
  optionPressed: { transform: [{ translateY: -2 }] },
  check: {
    position: 'absolute',
    top: -12,
    right: -12,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 3,
    borderColor: AC.cardBgSolid,
    backgroundColor: AC.select,
    alignItems: 'center',
    justifyContent: 'center',
  },

  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 9.6, paddingTop: 10 },
  swatch: {
    width: 46.4,
    height: 46.4 / 1.15,
    borderRadius: 12,
    borderWidth: 6,
    borderColor: 'transparent',
  },

  footer: { gap: 16, paddingTop: 8 },
  progress: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  progressStep: { flexDirection: 'row', alignItems: 'center' },
  progressLine: { width: 16, height: 2, borderRadius: 2, backgroundColor: AC.progress },
  lit: { backgroundColor: AC.leaf, boxShadow: `0 0 6px ${AC.glow}` },
  progressDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: AC.progress,
  },
  progressDotLit: {
    borderColor: AC.leaf,
    backgroundColor: AC.leaf,
    boxShadow: `0 0 4px ${AC.glow}, 0 0 9px 1px rgba(124, 192, 140, 0.22)`,
  },
  progressDotCurrent: { transform: [{ scale: 1.25 }] },
  spark: {
    position: 'absolute',
    left: 4.5,
    top: 4.5,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: AC.leaf,
    boxShadow: `0 0 3px ${AC.glow}`,
    opacity: 0,
  },
  navRow: { flexDirection: 'row', gap: 16 },
  nav: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 17.6,
    borderRadius: 10,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBack: { borderColor: AC.backBorder, backgroundColor: AC.pillBg },
  navBackPressed: { backgroundColor: '#4c5360' },
  navNext: { borderColor: AC.accent, backgroundColor: AC.accent },
  navNextPressed: { borderColor: AC.accentPressed, backgroundColor: AC.accentPressed },
  navDisabled: { opacity: 0.45 },
  navText: { fontFamily: fonts.semibold, fontSize: 14.7, color: AC.accentText },

  confirmScene: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    backgroundColor: 'rgba(3, 7, 18, 0.55)',
  },
  confirm: {
    width: '100%',
    maxWidth: 352,
    alignItems: 'center',
    gap: 9.6,
    paddingTop: 28,
    paddingHorizontal: 24,
    paddingBottom: 24,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: AC.cardBorder,
    backgroundColor: AC.cardBgSolid,
    boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
  },
  confirmPortrait: {
    width: 120,
    height: 120,
    marginBottom: 6.4,
    borderRadius: 60,
    borderWidth: 3,
    borderColor: AC.select,
    backgroundColor: AC.optionBg,
    overflow: 'hidden',
  },
  confirmTitle: {
    fontFamily: fonts.semibold,
    fontSize: 20.8,
    textAlign: 'center',
    color: AC.title,
  },
  confirmText: { fontFamily: fonts.regular, fontSize: 14.7, textAlign: 'center', color: AC.text },
  confirmError: { fontFamily: fonts.regular, fontSize: 14, textAlign: 'center', color: AC.error },
  confirmActions: { flexDirection: 'row', gap: 12, marginTop: 9.6, alignSelf: 'stretch' },
});
