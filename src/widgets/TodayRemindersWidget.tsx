import { HStack, Rectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  multilineTextAlignment,
  offset,
  opacity,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

/*
 * "Today's Reminders" on the Home Screen and the Lock Screen: what is due today, the next one,
 * and the familiar beside them. The app sends a timeline (widgets/sync), so
 * "next" moves on at each due time without the app open; tapping it opens
 * Reminders.
 *
 * The layout runs in the widget's own JavaScript engine, as a string: it can
 * use only what it declares inside itself, and the @expo/ui views and
 * modifiers, which are its globals.
 */

export type TodayRemindersProps = {
  /** Whose: false when signed out, or before the app has sent anything. */
  signedIn: boolean;
  /** "Sunday, Dec 20" */
  day: string;
  /** Today's, in time order; `past` once its time has come. */
  items: { time: string; title: string; past: boolean }[];
};

function TodayReminders(props: TodayRemindersProps, environment: WidgetEnvironment) {
  'widget';
  const family = environment.widgetFamily ?? 'systemSmall';
  const MUTED = '#a7b0c8';
  const ACCENT = '#93c5fd';
  const background = containerBackground('#000000', 'widget');
  const open = widgetURL('ksetaria://reminders');
  // 8-bit pixel type, bundled into the widget (plugins/withWidgetFonts.js), on
  // one size scale shared by every widget: keep TYPE the same in each file.
  const TYPE = {
    hero: 44,
    clock: 28,
    number: 22,
    heading: 16,
    title: 13,
    body: 12,
    caption: 11,
  };
  // Small widgets: the big ring or count sits in a box of this height, so the
  // name under it is at the same place in every small widget.
  const FEATURE = 88;
  const px = (role: keyof typeof TYPE, bold: boolean = false) =>
    font({
      family: bold ? 'KsetariaPixel-Bold' : 'KsetariaPixel-Regular',
      size: TYPE[role],
    });

  // Pixel-art icon, 8 by 8 pixels of 2 pt, as blocks: [x, y, width, height].
  // Few and large, as each is a view in every timeline entry.
  const ICON = [
    [3, 0, 2, 1],
    [2, 1, 4, 1],
    [1, 2, 6, 3],
    [0, 5, 8, 1],
    [3, 7, 2, 1],
  ];
  const icon = (color: string) => (
    <ZStack
      alignment="topLeading"
      modifiers={[frame({ width: 16, height: 16, alignment: 'topLeading' })]}>
      {ICON.map(([x, y, width, height], index) => (
        <Rectangle
          key={`${index}`}
          modifiers={[
            foregroundStyle(color),
            frame({ width: width * 2, height: height * 2 }),
            offset({ x: x * 2, y: y * 2 }),
          ]}
        />
      ))}
    </ZStack>
  );

  // The Lock Screen, which draws everything in one colour over the wallpaper:
  // no background, and white, fainter for what matters less.
  if (family === 'accessoryCircular' || family === 'accessoryRectangular') {
    const clear = containerBackground('#00000000', 'widget');
    const white = foregroundStyle('#ffffff');
    // Centred in the widget and filled from its top, so the icon and label are at
    // the same height in every widget, round or wide.
    const BLOCK = 58;
    if (family === 'accessoryCircular') {
      return (
        <VStack spacing={2} modifiers={[clear, open, frame({ height: BLOCK, alignment: 'top' })]}>
          {icon('#ffffff')}
          <Text modifiers={[px('number', true), white, lineLimit(1)]}>
            {props.signedIn ? `${props.items.length}` : '-'}
          </Text>
        </VStack>
      );
    }
    // The one due next: they come by time.
    const next = props.items.find((item) => !item.past);
    const line = !props.signedIn
      ? 'Open Ksetaria'
      : next
        ? `${next.time} ${next.title}`
        : props.items.length > 0
          ? 'All done for today'
          : 'Nothing due today';
    return (
      // The familiar rises above the block, clear of the line under the label.
      <ZStack
        alignment="topTrailing"
        modifiers={[clear, open, frame({ maxWidth: 1000, maxHeight: 1000 })]}>
        <VStack
          alignment="leading"
          spacing={9}
          modifiers={[
            frame({ height: BLOCK, alignment: 'topLeading' }),
            frame({ maxWidth: 1000, alignment: 'leading' }),
          ]}>
          <HStack spacing={6}>
            {icon('#ffffff')}
            <Text modifiers={[px('title', true), white, lineLimit(1)]}>
              {props.signedIn ? `Reminders ${props.items.length}` : 'Reminders'}
            </Text>
          </HStack>
          <Text modifiers={[px('body'), white, opacity(0.8), lineLimit(1)]}>{line}</Text>
        </VStack>
        <Rectangle
          modifiers={[
            { $type: 'familiar', pixel: 1 / 2 },
            frame({ width: 19, height: 27 }),
            offset({ x: 0, y: -3 }),
          ]}
        />
      </ZStack>
    );
  }

  // The familiar sits small in the top corner, the same size in every layout.
  const FAMILIAR = 30;
  // Floating and blinking, drawn natively over an empty view
  // (plugins/widgetFamiliar.swift). Whole screen pixels at 3x.
  const familiar = () => (
    <Rectangle
      modifiers={[
        { $type: 'familiar', pixel: 2 / 3 },
        frame({ width: FAMILIAR, height: FAMILIAR }),
        offset({ x: 6, y: -6 }),
      ]}
    />
  );
  const fill = frame({ maxWidth: 1000, maxHeight: 1000 });

  if (!props.signedIn) {
    return (
      <ZStack alignment="topTrailing" modifiers={[background, open]}>
        <VStack spacing={6} modifiers={[fill]}>
          <Text
            modifiers={[
              px('title', true),
              foregroundStyle('#ffffff'),
              multilineTextAlignment('center'),
            ]}>
            {"Today's Reminders"}
          </Text>
          <Text
            modifiers={[
              px('caption'),
              foregroundStyle(MUTED),
              multilineTextAlignment('center'),
              lineLimit(2),
            ]}>
            Open Ksetaria to see your day
          </Text>
        </VStack>
        {familiar()}
      </ZStack>
    );
  }

  const count = props.items.length;
  const upcoming = props.items.filter((item) => !item.past);

  const row = (item: { time: string; title: string; past: boolean }, index: number) => (
    <HStack key={`${index}`} spacing={8} modifiers={[opacity(item.past ? 0.45 : 1)]}>
      <Text
        modifiers={[
          px('body'),
          foregroundStyle(item.past ? MUTED : ACCENT),
          frame({ width: 62, alignment: 'leading' }),
        ]}>
        {item.time}
      </Text>
      <Text modifiers={[px('body'), foregroundStyle('#ffffff'), lineLimit(1)]}>{item.title}</Text>
      <Spacer />
    </HStack>
  );

  // The ones still to come first in view: drop the earliest past ones if they do not fit.
  const shown = (room: number) => {
    const hidden = Math.max(0, Math.min(count - upcoming.length, count - room));
    return props.items.slice(hidden, hidden + room);
  };

  const list = (room: number) =>
    count === 0 ? (
      <VStack alignment="leading" spacing={4}>
        <Text modifiers={[px('title', true), foregroundStyle('#ffffff')]}>Nothing due today</Text>
        <Text modifiers={[px('caption'), foregroundStyle(MUTED), lineLimit(2)]}>
          Enjoy the quiet
        </Text>
      </VStack>
    ) : (
      <VStack alignment="leading" spacing={6}>
        {shown(room).map(row)}
        {count > room ? (
          <Text modifiers={[px('caption'), foregroundStyle(MUTED)]}>{`${count} today`}</Text>
        ) : null}
      </VStack>
    );

  if (family === 'systemSmall') {
    return (
      <ZStack alignment="topTrailing" modifiers={[background, open]}>
        <VStack spacing={10} modifiers={[fill, offset({ x: 0, y: 10 })]}>
          <Text
            modifiers={[
              px('hero', true),
              foregroundStyle(count === 0 ? '#ffffff' : ACCENT),
              frame({ height: FEATURE }),
            ]}>
            {`${count}`}
          </Text>
          <Text
            modifiers={[
              px('title', true),
              foregroundStyle('#ffffff'),
              multilineTextAlignment('center'),
              lineLimit(1),
            ]}>
            {"Today's Reminders"}
          </Text>
        </VStack>
        {familiar()}
      </ZStack>
    );
  }

  return (
    <VStack
      alignment="leading"
      spacing={8}
      modifiers={[
        background,
        open,
        frame({ maxWidth: 1000, maxHeight: 1000, alignment: 'topLeading' }),
      ]}>
      <HStack alignment="top" spacing={8}>
        <HStack spacing={6}>
          {icon(ACCENT)}
          <Text modifiers={[px('heading', true), foregroundStyle('#ffffff')]}>
            {"Today's Reminders"}
          </Text>
        </HStack>
        <Text modifiers={[px('heading'), foregroundStyle(ACCENT)]}>{`${count}`}</Text>
        <Spacer />
        {familiar()}
      </HStack>
      {list(4)}
      <Spacer />
    </VStack>
  );
}

const TodayRemindersWidget = createWidget<TodayRemindersProps>('TodayReminders', TodayReminders, {
  signedIn: false,
  day: '',
  items: [],
});

export default TodayRemindersWidget;
