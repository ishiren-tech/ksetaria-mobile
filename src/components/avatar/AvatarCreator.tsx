import { BlurView } from 'expo-blur';
import { useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, { FadeIn, css, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Pressable } from '@/components/Pressable';
import { PrimaryButton, SecondaryButton } from '@/components/auth/AuthUi';
import { Icon, Text } from '@/components/ui';
import { AVATAR_CATALOG, AVATAR_CREATOR_COPY } from '@/lib/avatar/catalog';
import {
  clearPart,
  createDefaultAvatar,
  getPalette,
  getPart,
  getSelectedIds,
  isOptionSelected,
  isPartFull,
  normalizeAvatar,
  previewOption,
  selectOption,
  setColor,
  type Avatar,
  type AvatarStage,
} from '@/lib/avatar/model';
import { fonts } from '@/theme';

import { AvatarFigure } from './AvatarFigure';
import { AC, CardCorners, PreviewHalo, StageIcon, StarDivider, TitleLeaf } from './AvatarOrnaments';

/*
 * The avatar creator, after ksetaria-web's AvatarCreator and the avatar
 * engine's AvatarEditor at phone width (avatar-creator.css max-width 600px).
 * The welcome (WelcomeMessageGate) opens it for someone with no avatar yet,
 * after the Administrator's greeting, and it saves to their profile. It fills the screen: the title, a tab per stage, the
 * avatar turning in its halo, the stage's choices (rows of cards, then of
 * colours, each between its own back and next arrows), and Back / Next with
 * the steps between them at the foot. Save on the last stage asks first.
 */

const CATALOG = AVATAR_CATALOG;
/** The smallest the avatar preview gets, on a short screen. */
const PREVIEW_MIN = 120;
/** The preview's share of the screen's height. */
const PREVIEW_SHARE = 0.2;
const COPY = AVATAR_CREATOR_COPY;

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
  const { width, height } = useWindowDimensions();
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

  // The whole screen is the creator; its content keeps to a readable width.
  const padding = 20;
  const inner = Math.min(width, 560) - padding * 2;
  // One size on every stage, small enough that the busiest (three rows) still
  // fits on screen with the buttons.
  const previewSize = Math.max(PREVIEW_MIN, Math.min(inner, 240, height * PREVIEW_SHARE));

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
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(450)}
      style={styles.scene}
      accessibilityViewIsModal
      accessibilityLabel={COPY.title}>
      {/* Frosted glass over the app, as the profile page. */}
      <BlurView style={StyleSheet.absoluteFill} intensity={40} tint="dark" />
      <View style={[StyleSheet.absoluteFill, styles.frost]} pointerEvents="none" />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.safe}>
          <CardCorners size={44} />
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[styles.scroll, { paddingHorizontal: padding }]}
            showsVerticalScrollIndicator={false}
            scrollEnabled={!confirming}>
            <View style={[styles.card, { width: inner }]}>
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

              {/* The avatar, turning in its halo: the same place and size on every stage. */}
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
                    <StageColors
                      colorKey={colorKey}
                      avatar={avatar}
                      onChange={change}
                      width={inner}
                    />
                  </View>
                ))}
              </Animated.View>

              {/* The steps, then Back and Next (Save on the last), at the foot of the screen. */}
              <View style={styles.grow} />
              <View style={styles.footer}>
                <View
                  style={styles.progress}
                  accessibilityLabel={`Step ${stageIndex + 1} of ${stages.length}`}>
                  {stages.map((item, index) => {
                    const current = index === stageIndex;
                    const lit = index <= stageIndex;
                    return (
                      <View key={item.id} style={styles.progressStep}>
                        {index > 0 ? (
                          <View style={[styles.progressLine, lit && styles.lit]} />
                        ) : null}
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
                  <View style={styles.navCell}>
                    <SecondaryButton
                      label={COPY.back}
                      disabled={isFirst || saving}
                      onPress={() => goTo(stageIndex - 1)}
                    />
                  </View>
                  <View style={styles.navCell}>
                    <PrimaryButton
                      label={isLast ? COPY.save : COPY.next}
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
                        dressed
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
                      <View style={styles.navCell}>
                        <SecondaryButton
                          label={COPY.confirmBack}
                          disabled={saving}
                          onPress={() => {
                            setConfirming(false);
                            setError('');
                          }}
                        />
                      </View>
                      <View style={styles.navCell}>
                        <PrimaryButton
                          label={saving ? COPY.saving : COPY.confirmSave}
                          disabled={saving}
                          onPress={() => void save()}
                        />
                      </View>
                    </View>
                  </View>
                </Animated.View>
              ) : null}
            </View>
          </ScrollView>
        </View>
      </SafeAreaView>
    </Animated.View>
  );
}

// --- A row of choices between two arrows ---------------------------------------------------

const ARROW = 33.6;
const ARROW_GAP = 4.8;
const CARD_GAP = 12;

/**
 * Choices in a row between a back and a next arrow, sized so exactly
 * `perView` whole ones fill the gap: never a sliced one at the edge. The
 * arrows page a viewful at a time, and a swipe snaps to whole items.
 */
function Carousel({
  count,
  perView,
  aspect,
  width,
  initialIndex,
  label,
  renderItem,
}: {
  count: number;
  perView: number;
  /** Each item's width over its height. */
  aspect: number;
  width: number;
  /** Opens on the viewful holding this item. */
  initialIndex: number;
  label: string;
  renderItem: (index: number, size: { width: number; height: number }) => ReactNode;
}) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const rowWidth = width - 2 * (ARROW + ARROW_GAP);
  const itemWidth = (rowWidth - (perView - 1) * CARD_GAP) / perView;
  const itemHeight = itemWidth / aspect;
  const step = itemWidth + CARD_GAP;
  // The last offset: the final viewful, flush with the row's right edge.
  const maxOffset = Math.max(0, (count - perView) * step);

  const [initialOffset] = useState(() =>
    Math.min(maxOffset, Math.floor(Math.max(0, initialIndex) / perView) * perView * step)
  );
  // Where the row is scrolled to. Kept in a ref: the row re-renders only when
  // an arrow turns on or off, not on every scroll event.
  const offsetRef = useRef(initialOffset);
  const [offset, setOffset] = useState(initialOffset);

  const canPrev = offset > 1;
  const canNext = offset < maxOffset - 1;
  const page = (direction: number) => {
    const target = Math.round(offsetRef.current / step) * step + direction * perView * step;
    scroller.current?.scrollTo({ x: Math.min(maxOffset, Math.max(0, target)), animated: true });
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x;
    offsetRef.current = x;
    if (x > 1 !== canPrev || x < maxOffset - 1 !== canNext) setOffset(x);
  };

  return (
    <View style={styles.carousel}>
      <CarouselArrow direction="prev" label={label} disabled={!canPrev} onPress={() => page(-1)} />
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentOffset={{ x: initialOffset, y: 0 }}
        onScroll={onScroll}
        scrollEventThrottle={32}
        style={{ width: rowWidth }}
        // Room above for a pressed item's lift.
        contentContainerStyle={{ gap: CARD_GAP, paddingTop: 3, paddingBottom: 3 }}>
        {Array.from({ length: count }, (_, index) => (
          <View key={index}>{renderItem(index, { width: itemWidth, height: itemHeight })}</View>
        ))}
      </ScrollView>
      <CarouselArrow direction="next" label={label} disabled={!canNext} onPress={() => page(1)} />
    </View>
  );
}

// --- A part's options ----------------------------------------------------------------------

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

  // Wide close-ups (the eyes) get fewer, wider cards; a stage with two rows
  // fits one more to each. At this width each row shows one fewer.
  const aspect = framingAspect(framing);
  const perView = (aspect > 1.6 ? 3 : 4) + (compact ? 1 : 0) - 1;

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

  return (
    <Carousel
      count={cards.length}
      perView={perView}
      aspect={aspect}
      width={width}
      initialIndex={cards.findIndex((card) => card.selected)}
      label={part.label}
      renderItem={(index, size) => {
        const card = cards[index];
        return (
          <Pressable
            onPress={() => onChange(card.choose)}
            disabled={full && !card.selected && !card.none}
            accessibilityRole="button"
            accessibilityLabel={card.label}
            accessibilityState={{ selected: card.selected }}
            style={({ pressed }) => [
              styles.option,
              size,
              card.selected && styles.optionSelected,
              pressed && styles.optionPressed,
            ]}>
            {card.none ? (
              <Icon ios="nosign" android="block" size={size.width * 0.42} color={AC.select} />
            ) : (
              <AvatarFigure
                avatar={card.preview}
                framing={framing}
                size={{ width: size.width * 0.94 - 12, height: size.height * 0.94 - 12 }}
                loader
                loaderColor={AC.optionLoader}
                style={framing === 'head' ? styles.optionFigureHead : undefined}
              />
            )}
            {card.selected ? <Check /> : null}
          </Pressable>
        );
      }}
    />
  );
}

function CarouselArrow({
  direction,
  label,
  disabled,
  onPress,
}: {
  direction: 'prev' | 'next';
  /** What the row holds, for the arrow's spoken name. */
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${direction === 'prev' ? 'Previous' : 'More'} ${label.toLowerCase()}`}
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

/** Swatches a viewful at a time, between their own back and next arrows. */
const SWATCHES_PER_VIEW = 5;
const SWATCH_ASPECT = 1.15;

function StageColors({
  colorKey,
  avatar,
  onChange,
  width,
}: {
  colorKey: string;
  avatar: Avatar;
  onChange: (update: (current: Avatar) => Avatar) => void;
  width: number;
}) {
  const palette = getPalette(CATALOG, colorKey);
  return (
    <Carousel
      count={palette.length}
      perView={SWATCHES_PER_VIEW}
      aspect={SWATCH_ASPECT}
      width={width}
      initialIndex={palette.findIndex((entry) => avatar.colors[colorKey] === entry.value)}
      label={CATALOG.colors[colorKey].label}
      renderItem={(index, size) => {
        const entry = palette[index];
        const selected = avatar.colors[colorKey] === entry.value;
        return (
          <Pressable
            onPress={() => onChange((current) => setColor(current, colorKey, entry.value))}
            accessibilityRole="button"
            accessibilityLabel={entry.label}
            accessibilityState={{ selected }}
            style={({ pressed }) => [
              styles.swatch,
              size,
              { backgroundColor: entry.value },
              selected && styles.optionSelected,
              pressed && styles.optionPressed,
            ]}>
            {selected ? <Check /> : null}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  scene: { flex: 1 },
  // The profile page's dark frost (FullPage), so white text holds in either theme.
  frost: {
    experimental_backgroundImage:
      'linear-gradient(180deg, rgba(30, 33, 48, 0.55) 0%, rgba(18, 20, 30, 0.62) 55%, rgba(10, 11, 18, 0.72) 100%)',
  },
  safe: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center', paddingTop: 20, paddingBottom: 12 },
  card: { flexGrow: 1, gap: 16 },
  showcase: { alignSelf: 'center' },
  // The spare height on a stage with fewer rows, above the buttons.
  grow: { flexGrow: 1 },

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
  // Inside the chosen item's corner, so nothing pokes out of the row.
  check: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2.5,
    borderColor: AC.cardBgSolid,
    backgroundColor: AC.select,
    alignItems: 'center',
    justifyContent: 'center',
  },

  swatch: {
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
  // The Sign In pair (AuthUi), half the row each: the cell has no padding or
  // border of its own to count against its share.
  navCell: { flex: 1 },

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
