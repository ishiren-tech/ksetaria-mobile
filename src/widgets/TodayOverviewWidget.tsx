import { HStack, Rectangle, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  clipShape,
  clipped,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  multilineTextAlignment,
  offset,
  opacity,
  padding,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { ReactNode } from 'react';

/*
 * "Today" on the Home Screen (medium only): the familiar, big; beside her a
 * 12-hour pixel clock, the day, and two framed cards, today's tasks
 * (done / total) and today's reminders. The cards only show their counts: a
 * tap anywhere opens the app. The app sends what it shows (widgets/sync), with
 * an entry whenever the clock's timer must start again.
 *
 * The layout runs in the widget's own JavaScript engine, as a string: it can
 * use only what it declares inside itself, and the @expo/ui views and
 * modifiers, which are its globals.
 */

export type TodayOverviewProps = {
  /** Whose: false when signed out, or before the app has sent anything. */
  signedIn: boolean;
  /** The day shown, such as "Tue, Dec 16". */
  day: string;
  /**
   * The clock for this hour. A widget can only show a ticking time as a timer,
   * so `start` is set back from now by the hour to show (12-hour), and the
   * seconds are cut off: `digits` is how many the hour has.
   */
  clock: { start: number; digits: number; period: string };
  tasks: { total: number; done: number };
  reminders: { count: number };
};

function TodayOverview(props: TodayOverviewProps, _environment: WidgetEnvironment) {
  'widget';
  const CREAM = '#f4ecd8';
  const MINT = '#b9dcd2';
  const GOLD = '#f6e7a1';
  const background = containerBackground('#000000', 'widget');
  const open = widgetURL('ksetaria://');
  // Pixel type, bundled into the widget (plugins/withWidgetFonts.js), on one
  // size scale shared by every widget: keep TYPE the same in each file.
  const TYPE = { hero: 44, clock: 28, number: 22, heading: 16, title: 13, body: 12, caption: 11 };
  const px = (role: keyof typeof TYPE, bold: boolean = false) =>
    font({ family: bold ? 'KsetariaPixel-Bold' : 'KsetariaPixel-Regular', size: TYPE[role] });
  const wide = frame({ maxWidth: 1000 });

  // Pixel art as blocks, later ones over earlier ones: [colour, x, y, width,
  // height] in pixels. Few and large, as each is a view in every timeline entry.
  type Block = [string, number, number, number, number];
  const pixelArt = (blocks: Block[], columns: number, rows: number, cell: number) => (
    <ZStack
      alignment="topLeading"
      modifiers={[frame({ width: columns * cell, height: rows * cell, alignment: 'topLeading' })]}>
      {blocks.map(([colour, x, y, width, height], index) => (
        <Rectangle
          key={`${index}`}
          modifiers={[
            foregroundStyle(colour),
            frame({ width: width * cell, height: height * cell }),
            offset({ x: x * cell, y: y * cell }),
          ]}
        />
      ))}
    </ZStack>
  );

  // A card's label and count (11 pt + 15 pt) take about 31 pt: STAT_HEIGHT.
  // Its icon, 11 pixels of ICON_PIXEL, sits a little shorter, centred beside them.
  const COUNT = 15;
  const STAT_HEIGHT = 31;
  const ICON_PIXEL = 2.4;
  const clipboard = pixelArt(
    [
      ['#c9733a', 3, 0, 4, 1],
      ['#c9733a', 2, 1, 6, 1],
      ['#c9733a', 0, 2, 10, 9],
      ['#e7b36a', 3, 1, 4, 2],
      ['#f6e6c8', 1, 3, 8, 7],
      ['#3b4a5c', 2, 4, 1, 1],
      ['#3b4a5c', 4, 4, 4, 1],
      ['#3b4a5c', 2, 6, 1, 1],
      ['#3b4a5c', 4, 6, 4, 1],
      ['#3b4a5c', 2, 8, 1, 1],
      ['#3b4a5c', 4, 8, 4, 1],
    ],
    10,
    11,
    ICON_PIXEL
  );
  const bell = pixelArt(
    [
      ['#b7791f', 4, 0, 2, 11],
      ['#b7791f', 3, 1, 4, 1],
      ['#b7791f', 2, 2, 6, 1],
      ['#b7791f', 1, 3, 8, 4],
      ['#b7791f', 0, 7, 10, 2],
      ['#facc15', 4, 1, 2, 1],
      ['#facc15', 3, 2, 4, 1],
      ['#facc15', 2, 3, 6, 4],
      ['#facc15', 1, 7, 8, 1],
      ['#fff3b0', 3, 3, 1, 2],
    ],
    10,
    11,
    ICON_PIXEL
  );
  const sparkle = pixelArt(
    [
      [GOLD, 3, 0, 1, 7],
      [GOLD, 0, 3, 7, 1],
      [GOLD, 2, 2, 3, 3],
      ['#ffffff', 3, 3, 1, 1],
    ],
    7,
    7,
    1.25
  );

  // Floating and blinking, 54 of her pixels high with her float. Drawn natively
  // over an empty view (plugins/widgetFamiliar.swift). Whole screen pixels at 3x.
  const familiar = (
    <Rectangle
      modifiers={[
        { $type: 'familiar', pixel: 5 / 3 },
        frame({ width: 84, height: 90 }),
      ]}
    />
  );

  // The time: a timer counting up from `start`, which reads as the hour and
  // minutes. The clock's font has square characters, so "h:mm" is exactly
  // digits + 3 characters wide, and the seconds after it are clipped off. AM or
  // PM is the same size, so "12:59 PM" (7 characters and a gap) sets that size.
  const { start, digits, period } = props.clock;
  const clock = (
    <HStack spacing={8}>
      <Text
        timerInterval={{
          lower: new Date(start),
          // To the last second with this many digits, so it needs room for no more.
          upper: new Date(start + (digits === 1 ? 10 : 13) * 60 * 60 * 1000 - 1000),
        }}
        countsDown={false}
        modifiers={[
          font({ family: 'KsetariaClock-Regular', size: TYPE.clock }),
          foregroundStyle(CREAM),
          // A timer's text spreads over the width it is given. Centre it in a line
          // with a character to spare on each side, so it never wraps, move it
          // back by that character, and show only the width of "h:mm".
          multilineTextAlignment('center'),
          frame({ width: (digits + 8) * TYPE.clock, height: TYPE.clock, alignment: 'top' }),
          offset({ x: -TYPE.clock }),
          frame({ width: (digits + 3) * TYPE.clock, alignment: 'leading' }),
          clipped(),
        ]}
      />
      <Text
        modifiers={[
          font({ family: 'KsetariaClock-Regular', size: TYPE.clock }),
          foregroundStyle(CREAM),
          lineLimit(1),
        ]}>
        {period}
      </Text>
    </HStack>
  );

  const rule = (
    <Rectangle
      modifiers={[foregroundStyle(GOLD), opacity(0.45), frame({ width: 16, height: 1 })]}
    />
  );
  const date = (
    <HStack spacing={5}>
      {rule}
      {sparkle}
      {/* The clock's font, so its digits match the clock's (Pixelify's 2 reads as 8). */}
      <Text
        modifiers={[
          font({ family: 'KsetariaClock-Regular', size: TYPE.caption }),
          foregroundStyle(MINT),
          lineLimit(1),
        ]}>
        {props.day}
      </Text>
      {sparkle}
      {rule}
    </HStack>
  );

  // A card with a pixel frame: straight 2 pt edges and stepped corners.
  const CARD = 48;
  const edge = (vertical: boolean, alignment: 'top' | 'bottom' | 'leading' | 'trailing') => (
    <Rectangle
      modifiers={[
        foregroundStyle(CREAM),
        // A shape fills what it is offered, so one fixed side is enough.
        frame(vertical ? { width: 2 } : { height: 2 }),
        padding(vertical ? { vertical: CURVE } : { horizontal: CURVE }),
        frame({ maxWidth: 1000, maxHeight: 1000, alignment }),
      ]}
    />
  );
  // The corners' curve is 3 pixels of 2 pt across. The edges draw its ends, so
  // each corner adds only the two steps between them.
  const CURVE = 6;
  const corner = (alignment: 'topLeading' | 'topTrailing' | 'bottomLeading' | 'bottomTrailing') => {
    const right = alignment.endsWith('Trailing');
    const bottom = alignment.startsWith('bottom');
    return (
      <VStack modifiers={[frame({ maxWidth: 1000, maxHeight: 1000, alignment })]}>
        {pixelArt(
          [
            [CREAM, right ? 0 : 1, 1, 2, 1],
            [CREAM, 1, bottom ? 0 : 2, 1, 1],
          ],
          3,
          3,
          2
        )}
      </VStack>
    );
  };
  const card = (icon: ReactNode, label: string, value: string, colour: string) => (
    <ZStack modifiers={[wide, frame({ height: CARD })]}>
      <Rectangle
        modifiers={[
          foregroundStyle('#0f1d2e'),
          opacity(0.85),
          clipShape('roundedRectangle', 8),
          padding({ all: 2 }),
        ]}
      />
      <HStack spacing={5} modifiers={[padding({ horizontal: 8 })]}>
        {icon}
        <VStack spacing={0} modifiers={[wide, frame({ height: STAT_HEIGHT })]}>
          <Text
            modifiers={[
              px('caption', true),
              foregroundStyle(CREAM),
              lineLimit(1),
              minimumScaleFactor(0.85),
            ]}>
            {label}
          </Text>
          <Text
            modifiers={[
              font({ family: 'KsetariaPixel-Bold', size: COUNT }),
              foregroundStyle(colour),
              lineLimit(1),
            ]}>
            {value}
          </Text>
        </VStack>
      </HStack>
      {edge(false, 'top')}
      {edge(false, 'bottom')}
      {edge(true, 'leading')}
      {edge(true, 'trailing')}
      {corner('topLeading')}
      {corner('topTrailing')}
      {corner('bottomLeading')}
      {corner('bottomTrailing')}
    </ZStack>
  );

  const { total, done } = props.tasks;
  return (
    <HStack spacing={6} modifiers={[background, open]}>
      {familiar}
      <VStack spacing={6} modifiers={[wide]}>
        {clock}
        {date}
        {props.signedIn ? (
          <HStack spacing={5} modifiers={[padding({ top: 10 })]}>
            {card(clipboard, 'Daily Tasks', `${done} / ${total}`, '#4ade80')}
            {card(bell, 'Reminders', `${props.reminders.count}`, '#facc15')}
          </HStack>
        ) : (
          <Text
            modifiers={[px('caption'), foregroundStyle(MINT), lineLimit(1), padding({ top: 4 })]}>
            Open Ksetaria to see your day
          </Text>
        )}
      </VStack>
    </HStack>
  );
}

const TodayOverviewWidget = createWidget<TodayOverviewProps>('TodayOverview', TodayOverview, {
  signedIn: false,
  day: '',
  clock: { start: Date.now() - 12 * 60 * 60 * 1000, digits: 2, period: '' },
  tasks: { total: 0, done: 0 },
  reminders: { count: 0 },
});

export default TodayOverviewWidget;
