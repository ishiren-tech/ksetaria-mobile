import { useSaveUserSettings, useUserSettings } from '@/lib/queries';

/*
 * Leave to use OpenAI, the third-party AI that writes the familiar's replies
 * and makes her voice. Nothing is sent there until the user agrees, in the chat
 * (FamiliarConsent) or in Settings > System, where it can be withdrawn. It is
 * kept with the account's settings, so it is asked once, not on every phone.
 */

export const FAMILIAR_CONSENT_TITLE = 'Your Familiar uses OpenAI';
export const FAMILIAR_CONSENT_BODY =
  'To chat and speak, we send OpenAI, an AI company, your messages, your nickname, and the tasks, reminders, routines, notes, and holidays your Familiar needs to help you.';
export const FAMILIAR_CONSENT_CHANGE = 'You can change this any time in Settings, under System.';

export function useFamiliarConsent() {
  const settings = useUserSettings();
  const save = useSaveUserSettings();
  return {
    /** Whether the user has agreed. False until their settings are known. */
    isGiven: Boolean(settings.data?.familiarAiConsentOn),
    /** Whether their settings have been read (or could not be). */
    isKnown: !settings.isPending,
    isSaving: save.isPending,
    set: (given: boolean) => save.mutateAsync({ familiarAiConsent: given }),
  };
}
