import { useContext, type ComponentProps } from 'react';
import { Pressable as NativePressable, type AccessibilityRole } from 'react-native';

import { selectionHaptic, tapHaptic } from '@/lib/haptics';
import { PressSoundContext, waterDropSound } from '@/lib/sounds';

/** Controls that change a choice, rather than do something. */
const CHOICES: AccessibilityRole[] = ['switch', 'checkbox', 'radio', 'tab', 'menuitem'];
/** Controls that do something: these are heard too. */
const ACTIONS: AccessibilityRole[] = ['button', 'link'];

/**
 * React Native's Pressable, felt as it is pressed: a tick for a choice, a
 * light tap for anything else, with a water drop for a button or link (so not
 * for the space around a popup), but where PressSoundContext turns it off. Use
 * it for everything that can be tapped.
 */
export function Pressable({ onPress, ...props }: ComponentProps<typeof NativePressable>) {
  const role = props.accessibilityRole;
  const isChoice = role != null && CHOICES.includes(role);
  const isHeard = useContext(PressSoundContext) && role != null && ACTIONS.includes(role);
  return (
    <NativePressable
      {...props}
      onPress={
        onPress
          ? (event) => {
              if (isChoice) selectionHaptic();
              else tapHaptic();
              if (isHeard) waterDropSound();
              onPress(event);
            }
          : onPress
      }
    />
  );
}
