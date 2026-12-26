import { Gauge, HStack, Rectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  lineLimit,
  multilineTextAlignment,
  offset,
  opacity,
  scaleEffect,
  strikethrough,
  tint,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

/*
 * "Today's Tasks" on the Home Screen and the Lock Screen: today's daily logs, how many are done,
 * and the familiar beside them. The app sends what it shows (widgets/sync);
 * tapping it opens Daily Logs.
 *
 * The layout runs in the widget's own JavaScript engine, as a string: it can
 * use only what it declares inside itself (no outside helpers or constants),
 * and the @expo/ui views and modifiers, which are its globals.
 */

export type TodayTasksProps = {
  /** Whose: false when signed out, or before the app has sent anything. */
  signedIn: boolean;
  /** "Sunday, Dec 20" */
  day: string;
  total: number;
  done: number;
  /** In the order shown: unfinished first. Status as stored (1 to 4). */
  tasks: { title: string; status: number }[];
  /** The unfinished one due first, or '' when there is none. */
  next: string;
};

function TodayTasks(props: TodayTasksProps, environment: WidgetEnvironment) {
  'widget';
  const family = environment.widgetFamily ?? 'systemSmall';
  const STATUS = ['#a3b1c6', '#a3b1c6', '#38d9fc', '#34e07f', '#ff6b81'];
  const MUTED = '#a7b0c8';
  const ACCENT = '#93c5fd';
  const background = containerBackground('#000000', 'widget');
  const open = widgetURL('ksetaria://daily-logs');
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
    [1, 1, 1, 7],
    [6, 1, 1, 7],
    [2, 1, 4, 2],
    [2, 4, 4, 1],
    [2, 6, 4, 2],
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
      const count = props.signedIn ? `${props.done}/${props.total}` : '-';
      return (
        <VStack spacing={2} modifiers={[clear, open, frame({ height: BLOCK, alignment: 'top' })]}>
          {icon('#ffffff')}
          {/* Two figures each side are too wide for the big size. */}
          <Text
            modifiers={[px(count.length > 4 ? 'heading' : 'number', true), white, lineLimit(1)]}>
            {count}
          </Text>
        </VStack>
      );
    }
    const line = !props.signedIn
      ? 'Open Ksetaria'
      : props.next
        ? props.next
        : props.total > 0
          ? 'All done'
          : 'A clear day';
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
              {props.signedIn ? `Tasks ${props.done}/${props.total}` : 'Tasks'}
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
          <Text modifiers={[px('title', true), foregroundStyle('#ffffff')]}>{"Today's Tasks"}</Text>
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

  const allDone = props.total > 0 && props.done === props.total;

  // The system ring has one size; it is scaled up, with the count drawn over it.
  // Scaling doesn't grow its layout box, so it is framed to the size it is drawn at.
  const ring = (scale: number) => (
    <ZStack modifiers={[frame({ width: FEATURE, height: FEATURE })]}>
      <Gauge
        value={props.total ? props.done / props.total : 0}
        modifiers={[
          gaugeStyle('circularCapacity'),
          tint(allDone ? '#34e07f' : ACCENT),
          scaleEffect(scale),
        ]}
      />
      <Text modifiers={[px('number', true), foregroundStyle('#ffffff')]}>
        {`${props.done}/${props.total}`}
      </Text>
    </ZStack>
  );

  const row = (task: { title: string; status: number }, index: number) => (
    <HStack key={`${index}`} spacing={7}>
      <Rectangle
        modifiers={[foregroundStyle(STATUS[task.status] ?? MUTED), frame({ width: 6, height: 6 })]}
      />
      <Text
        modifiers={[
          px('body'),
          foregroundStyle('#ffffff'),
          opacity(task.status === 3 ? 0.5 : 1),
          strikethrough({
            isActive: task.status === 3,
            pattern: 'solid',
            color: MUTED,
          }),
          lineLimit(1),
        ]}>
        {task.title}
      </Text>
      <Spacer />
    </HStack>
  );

  const list = (count: number) =>
    props.tasks.length === 0 ? (
      <VStack alignment="leading" spacing={4}>
        <Text modifiers={[px('title', true), foregroundStyle('#ffffff')]}>A clear day</Text>
        <Text modifiers={[px('caption'), foregroundStyle(MUTED), lineLimit(2)]}>
          Tap to plan something for today
        </Text>
      </VStack>
    ) : (
      <VStack alignment="leading" spacing={6}>
        {props.tasks.slice(0, count).map(row)}
        {props.tasks.length > count ? (
          <Text modifiers={[px('caption'), foregroundStyle(MUTED)]}>
            {`+${props.tasks.length - count} more`}
          </Text>
        ) : null}
      </VStack>
    );

  if (family === 'systemSmall') {
    return (
      <ZStack alignment="topTrailing" modifiers={[background, open]}>
        <VStack spacing={10} modifiers={[fill, offset({ x: 0, y: 10 })]}>
          {ring(1.5)}
          <Text modifiers={[px('title', true), foregroundStyle('#ffffff')]}>{"Today's Tasks"}</Text>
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
            {"Today's Tasks"}
          </Text>
        </HStack>
        <Text modifiers={[px('heading'), foregroundStyle(allDone ? '#34e07f' : ACCENT)]}>
          {`${props.done}/${props.total}`}
        </Text>
        <Spacer />
        {familiar()}
      </HStack>
      {list(4)}
      <Spacer />
    </VStack>
  );
}

const TodayTasksWidget = createWidget<TodayTasksProps>('TodayTasks', TodayTasks, {
  signedIn: false,
  day: '',
  total: 0,
  done: 0,
  tasks: [],
  next: '',
});

export default TodayTasksWidget;
