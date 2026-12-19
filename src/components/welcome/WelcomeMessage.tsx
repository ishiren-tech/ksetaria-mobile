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
import { AvatarCreator } from '@/components/avatar/AvatarCreator';
import { preloadAvatarSprites } from '@/components/avatar/AvatarFigure';
import { toProfileUpdate } from '@/lib/api';
import { AVATAR_CATALOG } from '@/lib/avatar/catalog';
import { createDefaultAvatar, hasAvatar } from '@/lib/avatar/model';
import { useProfile, useSaveAvatar, useSaveProfile } from '@/lib/queries';
import {
  WELCOME_AFTER_AVATAR,
  WELCOME_BEGIN_LABEL,
  WELCOME_INPUT_PLACEHOLDER,
  WELCOME_INTRO,
  WELCOME_NAME_TOO_LONG,
  WELCOME_OPEN_DELAY_MS,
  WELCOME_SAVE_ERROR,
  WELCOME_SAVING_LABEL,
  WELCOME_SUBMIT_LABEL,
  WELCOME_TITLE,
  WELCOME_TO_CREATOR_DELAY_MS,
  needsWelcome,
  registrationCompleteMessage,
  validateWelcomeName,
} from '@/lib/welcome';

/*
 * The Administrator's welcome, after ksetaria-web's WelcomeMessagePopup: the
 * same typed message card as the Ksetral Rift's notifications. For a new
 * adventurer it greets them and sends them to make their avatar, opens the
 * avatar creator, then comes back to admire it and ask for a nickname,
 * answering a name that won't do in the card itself. It saves the name and
 * closes only from Begin the Journey. Someone who left after making their
 * avatar starts again from the admiring line.
 */

const SPARKLE: MessageIcon = { ios: 'sparkle', android: 'auto_awesome' };

type Part = 'intro' | 'afterAvatar';
type Step = 'waiting' | 'intro' | 'toCreator' | 'creator' | 'afterAvatar' | 'finished';

/** Runs the welcome once the freshly fetched profile shows what is missing. */
export function WelcomeMessageGate() {
  const profileQuery = useProfile();
  const saveAvatar = useSaveAvatar();
  const [step, setStep] = useState<Step>('waiting');
  // The session's copy can be older than a profile changed on another device,
  // so only a fresh answer from the API decides.
  const fresh = profileQuery.isFetchedAfterMount;
  const profile = profileQuery.data;
  const opening: Step | null =
    step !== 'waiting' || !fresh
      ? null
      : !hasAvatar(profile?.avatar)
        ? 'intro'
        : needsWelcome(profile)
          ? 'afterAvatar'
          : null;

  useEffect(() => {
    if (!opening) return;
    // The creator shows nothing until its sprites are in, so loading starts now.
    if (opening === 'intro') void preloadAvatarSprites(createDefaultAvatar(AVATAR_CATALOG));
    const timer = setTimeout(() => setStep(opening), WELCOME_OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [opening]);

  // The message fades out before the creator fades in.
  useEffect(() => {
    if (step !== 'toCreator') return;
    const timer = setTimeout(() => setStep('creator'), WELCOME_TO_CREATOR_DELAY_MS);
    return () => clearTimeout(timer);
  }, [step]);

  // Which half of the message is on screen; kept while it fades out.
  const part: Part = step === 'afterAvatar' || step === 'finished' ? 'afterAvatar' : 'intro';

  return (
    <>
      <MessagePopupModal visible={step === 'intro' || step === 'afterAvatar'}>
        <WelcomeCard
          key={part}
          part={part}
          onToCreator={() => setStep('toCreator')}
          onBegin={() => setStep('finished')}
        />
      </MessagePopupModal>
      <AvatarCreator
        visible={step === 'creator'}
        onSave={async (avatar) => {
          await saveAvatar.mutateAsync(avatar);
          // The saved avatar is in the profile now, so waiting opens the rest.
          setStep('waiting');
        }}
      />
    </>
  );
}

function WelcomeCard({
  part,
  onToCreator,
  onBegin,
}: {
  part: Part;
  /** The intro's last line is read: on to the avatar creator. */
  onToCreator: () => void;
  onBegin: () => void;
}) {
  const lines = part === 'intro' ? WELCOME_INTRO : WELCOME_AFTER_AVATAR;
  const lastLine = lines.length - 1;
  const profileQuery = useProfile();
  const save = useSaveProfile();
  const [introIndex, setIntroIndex] = useState(0);
  // The Administrator's answers to a reply; a new nonce types it afresh.
  const [answer, setAnswer] = useState<{ text: string; nonce: number } | null>(null);
  const [name, setName] = useState('');
  const [registered, setRegistered] = useState(false);

  const text = answer?.text ?? lines[introIndex];
  const { shown, done } = useTypedText(
    text,
    answer ? `answer-${answer.nonce}` : `intro-${introIndex}`
  );
  const asksForName = part === 'afterAvatar' && introIndex === lastLine && (done || answer != null);

  function say(next: string) {
    setAnswer((current) => ({ text: next, nonce: (current?.nonce ?? 0) + 1 }));
  }

  function changeName(next: string) {
    setName(next);
    // Said once as the name runs over, not again for every extra letter.
    if (
      validateWelcomeName(next) === WELCOME_NAME_TOO_LONG &&
      answer?.text !== WELCOME_NAME_TOO_LONG
    ) {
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
        onPress={() =>
          introIndex === lastLine ? onToCreator() : setIntroIndex((current) => current + 1)
        }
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
    <MessageCard
      title={WELCOME_TITLE}
      icon={SPARKLE}
      size={registered ? 'complete' : 'tall'}
      footer={footer}>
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
