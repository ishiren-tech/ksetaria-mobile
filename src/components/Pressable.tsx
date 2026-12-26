import type { ComponentProps } from 'react';
import { Pressable as NativePressable, type AccessibilityRole } from 'react-native';

import { selectionHaptic, tapHaptic } from '@/lib/haptics';

/** Controls that change a choice, rather than do something. */
const CHOICES: AccessibilityRole[] = ['switch', 'checkbox', 'radio', 'tab', 'menuitem'];

/**
 * React Native's Pressable, felt as it is pressed: a tick for a choice, a
 * light tap for anything else. Use it for everything that can be tapped.
 */
export function Pressable({ onPress, ...props }: ComponentProps<typeof NativePressable>) {
  const isChoice = props.accessibilityRole != null && CHOICES.includes(props.accessibilityRole);
  return (
    <NativePressable
      {...props}
      onPress={
        onPress
          ? (event) => {
              if (isChoice) selectionHaptic();
              else tapHaptic();
              onPress(event);
            }
          : onPress
      }
    />
  );
}
