import { Rectangle, ZStack } from '@expo/ui/swift-ui';
import { containerBackground, frame, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

/*
 * The familiar by herself on the Lock Screen, floating and blinking, with
 * nothing behind her. Tapping her opens the app. She shows nobody's data, so
 * the app only has to send her once (widgets/sync).
 *
 * The layout runs in the widget's own JavaScript engine, as a string: it can
 * use only what it declares inside itself, and the @expo/ui views and
 * modifiers, which are its globals.
 */

export type QurinoaProps = Record<string, never>;

function Qurinoa(_props: QurinoaProps, environment: WidgetEnvironment) {
  'widget';
  // Whole screen pixels at 3x. The round one's edge would cut her ears off any bigger.
  const pixel = environment.widgetFamily === 'accessoryCircular' ? 1 : 4 / 3;
  return (
    <ZStack
      modifiers={[
        containerBackground('#00000000', 'widget'),
        widgetURL('ksetaria://'),
        frame({ maxWidth: 1000, maxHeight: 1000 }),
      ]}>
      {/* Drawn natively over an empty view (plugins/widgetFamiliar.swift). */}
      <Rectangle
        modifiers={[
          { $type: 'familiar', pixel },
          frame({ width: 38 * pixel, height: 54 * pixel }),
        ]}
      />
    </ZStack>
  );
}

const QurinoaWidget = createWidget<QurinoaProps>('Qurinoa', Qurinoa, {});

export default QurinoaWidget;
