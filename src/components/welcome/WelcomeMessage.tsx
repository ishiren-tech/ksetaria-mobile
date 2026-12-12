import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { CardTextInput } from '@/components/app/GlassCard';
import {
  MESSAGE_NEXT_LABEL,
  MessageButton,
  MessageCard,
  MessageParagraph,
  MessagePopupModal,
  MessagePrimaryButton,
  useTypedText,
  type MessageIcon,
} from '@/components/app/TypewriterMessagePopup';
import { toProfileUpdate } from '@/lib/api';
import { useProfile, useSaveProfile } from '@/lib/queries';
import {
  WELCOME_BEGIN_LABEL,
  WELCOME_INPUT_PLACEHOLDER,
  WELCOME_NAME_TOO_LONG,
  WELCOME_OPEN_DELAY_MS,
  WELCOME_PARAGRAPHS,
  WELCOME_SAVE_ERROR,
  WELCOME_SAVING_LABEL,
  WELCOME_SUBMIT_LABEL,
  WELCOME_TITLE,
  needsWelcome,
  registrationCompleteMessage,
  validateWelcomeName,
} from '@/lib/welcome';

/*
 * The Administrator's welcome, after ksetaria-web's WelcomeMessagePopup: the
 * same typed message card as the Ksetral Rift's notifications, opened once
 * for someone with an avatar but no name. It types three paragraphs, asks for
 * a nickname, answers a name that won't do in the card itself, saves it, and
 * closes only from Begin the Journey.
 */

const SPARKLE: MessageIcon = { ios: 'sparkle', android: 'auto_awesome' };
const LAST_INTRO = WELCOME_PARAGRAPHS.length - 1;

/** Opens the welcome when the freshly fetched profile has no name yet. */
export function WelcomeMessageGate() {
  const profileQuery = useProfile();
  const [open, setOpen] = useState(false);
  const [finished, setFinished] = useState(false);
  // As for the avatar, only a fresh answer from the API decides.
  const shouldOpen =
    !finished && profileQuery.isFetchedAfterMount && needsWelcome(profileQuery.data);

  useEffect(() => {
    if (!shouldOpen) return;
    const timer = setTimeout(() => setOpen(true), WELCOME_OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [shouldOpen]);

  // Saving the name ends shouldOpen; the card stays until Begin the Journey.
  return (
    <MessagePopupModal visible={open}>
      <WelcomeCard
        onBegin={() => {
          setFinished(true);
          setOpen(false);
        }}
      />
    </MessagePopupModal>
  );
}

function WelcomeCard({ onBegin }: { onBegin: () => void }) {
  const profileQuery = useProfile();
  const save = useSaveProfile();
  const [introIndex, setIntroIndex] = useState(0);
  // The Administrator's answers to a reply; a new nonce types it afresh.
  const [answer, setAnswer] = useState<{ text: string; nonce: number } | null>(null);
  const [name, setName] = useState('');
  const [registered, setRegistered] = useState(false);

  const text = answer?.text ?? WELCOME_PARAGRAPHS[introIndex];
  const { shown, done } = useTypedText(
    text,
    answer ? `answer-${answer.nonce}` : `intro-${introIndex}`
  );
  const asksForName = introIndex === LAST_INTRO && (done || answer != null);

  function say(next: string) {
    setAnswer((current) => ({ text: next, nonce: (current?.nonce ?? 0) + 1 }));
  }

  function changeName(next: string) {
    setName(next);
    // Said once as the name runs over, not again for every extra letter.
    if (validateWelcomeName(next) === WELCOME_NAME_TOO_LONG && answer?.text !== WELCOME_NAME_TOO_LONG) {
      say(WELCOME_NAME_TOO_LONG);
    }
  }

  async function reply() {
    if (save.isPending || registered) return;
    const problem = validateWelcomeName(name);
    if (problem) return say(problem);
    const nickname = name.trim();
    const profile = profileQuery.data;
    try {
      await save.mutateAsync({
        ...toProfileUpdate(profile),
        fullname: String(profile?.fullname ?? '').trim() || nickname,
        nickname,
      });
      setRegistered(true);
      say(registrationCompleteMessage(nickname));
    } catch {
      say(WELCOME_SAVE_ERROR);
    }
  }

  // Next waits for the line on screen to finish; the messages never move on
  // by themselves.
  const waitingNext = <MessageButton label={MESSAGE_NEXT_LABEL} onPress={() => {}} disabled />;

  let footer;
  if (registered) {
    footer = done ? (
      <MessagePrimaryButton label={WELCOME_BEGIN_LABEL} onPress={onBegin} wide />
    ) : (
      waitingNext
    );
  } else if (!asksForName) {
    footer = (
      <MessageButton
        label={MESSAGE_NEXT_LABEL}
        onPress={() => setIntroIndex((current) => Math.min(current + 1, LAST_INTRO))}
        disabled={!done}
      />
    );
  } else {
    footer = (
      <>
        <CardTextInput
          value={name}
          onChangeText={changeName}
          placeholder={WELCOME_INPUT_PLACEHOLDER}
          accessibilityLabel={WELCOME_INPUT_PLACEHOLDER}
          autoComplete="nickname"
          autoCorrect={false}
          returnKeyType="send"
          onSubmitEditing={() => void reply()}
          editable={!save.isPending}
          style={styles.input}
        />
        {answer && !done ? (
          waitingNext
        ) : (
          <MessagePrimaryButton
            label={save.isPending ? WELCOME_SAVING_LABEL : WELCOME_SUBMIT_LABEL}
            onPress={() => void reply()}
            disabled={save.isPending}
          />
        )}
      </>
    );
  }

  return (
    <MessageCard title={WELCOME_TITLE} icon={SPARKLE} size={registered ? 'complete' : 'tall'} footer={footer}>
      <MessageParagraph
        key={answer ? `answer-${answer.nonce}` : introIndex}
        text={text}
        shown={shown}
        done={done}
      />
    </MessageCard>
  );
}

const styles = StyleSheet.create({
  input: { flex: 1, minWidth: 0, minHeight: 40, paddingVertical: 8 },
});
