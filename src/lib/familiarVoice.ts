import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { getIdToken } from 'firebase/auth';

import { Speech } from '../../modules/ksetaria-speech';
import { API_BASE_URL } from '@/config/env';
import type { FamiliarExpression } from '@/lib/familiar';
import { auth } from '@/lib/firebase';

/*
 * The familiar's voice: each line it says, read aloud. The API turns the words
 * into speech in the familiar's own voice (POST .../familiar/speech, MP3); the
 * audio is kept in the cache folder, so a line heard before plays at once and
 * costs nothing, and one player plays it, the newest line cutting off the last.
 */

/**
 * Each line is filed under the familiar's voice key, so a changed voice is never
 * served from old audio. Folders from before that are cleared out.
 */
const VOICE_FOLDER = new Directory(Paths.cache, 'familiar-voice-4');
const OLD_VOICE_FOLDERS = ['familiar-voice', 'familiar-voice-2', 'familiar-voice-3'];

/** Who is speaking: the familiar, and the key of the voice it has now. */
export type FamiliarSpeaker = { id: string; voiceKey?: string };

/** A short, stable name for a line's words: its audio file is named after it. */
function lineKey(text: string) {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${hash.toString(36)}-${text.length.toString(36)}`;
}

/** The line in the familiar's voice, from the cache or else from the API. */
async function speechFile(
  userId: string,
  speaker: FamiliarSpeaker,
  text: string,
  expression: FamiliarExpression
) {
  // The same words in another voice, or said with another face, are another recording.
  const voice = speaker.voiceKey ?? 'voice';
  const file = new File(VOICE_FOLDER, `${speaker.id}-${voice}-${expression}-${lineKey(text)}.mp3`);
  if (file.exists) return file;

  const user = auth.currentUser;
  const token = user ? await getIdToken(user) : null;
  const response = await fetch(`${API_BASE_URL}/api/users/${userId}/familiar/speech`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ text, expression }),
  });
  if (!response.ok) throw new Error(`Familiar speech failed (${response.status}).`);
  const audio = await response.arrayBuffer();

  if (!VOICE_FOLDER.exists) {
    VOICE_FOLDER.create({ intermediates: true, idempotent: true });
    for (const name of OLD_VOICE_FOLDERS) {
      const old = new Directory(Paths.cache, name);
      if (old.exists) old.delete();
    }
  }
  await file.write(new Uint8Array(audio));
  return file;
}

/**
 * How much the voice is played up: 1.28 lifts the pitch about four semitones
 * (and the pace by over a quarter), from the highest voice OpenAI has to a
 * small child's. Less loses the child; the familiar is asked to speak slowly instead.
 */
const VOICE_LIFT = 1.28;

let player: AudioPlayer | null = null;
/**
 * The player used while listening for "Qurinoa": it leaves the audio session
 * on when a line ends. The usual one switches it off (so music comes back up),
 * which would cut the microphone off too.
 */
let listeningPlayer: AudioPlayer | null = null;

function playerFor(listening: boolean) {
  if (listening) {
    listeningPlayer ??= createAudioPlayer(null, { keepAudioSessionActive: true });
    listeningPlayer.shouldCorrectPitch = false;
    return listeningPlayer;
  }
  // Played without pitch correction, a faster rate raises the voice too.
  player ??= createAudioPlayer();
  player.shouldCorrectPitch = false;
  return player;
}

/** Stops whichever is playing. Only then: pausing switches the session off, mid-listen too. */
function pauseAll() {
  if (player?.playing) player.pause();
  if (listeningPlayer?.playing) listeningPlayer.pause();
}
let audioModeReady: Promise<void> | null = null;
/** Bumped by every new line and every stop: a line still loading checks it before playing. */
let latestLine = 0;
/** When the line playing now ends (ms since 1970); 0 when she is quiet. */
let speakingUntil = 0;

/**
 * Until when the familiar is talking, or 0: listening for "Qurinoa" leaves
 * her own voice out (it would hear itself).
 */
export function familiarSpeakingUntil() {
  return speakingUntil > Date.now() ? speakingUntil : 0;
}

/**
 * Listening sets up the audio session itself (play and record, through the
 * speaker); once it stops, the next line sets the voice's own mode again.
 */
export function resetFamiliarAudioMode() {
  audioModeReady = null;
}

/** Fetches a line's audio ahead of time, so it can be said at once when it comes. */
export async function prepareFamiliarLine(
  userId: string,
  speaker: FamiliarSpeaker,
  text: string,
  expression: FamiliarExpression = 'normal'
) {
  try {
    await speechFile(userId, speaker, text, expression);
  } catch {
    // Fetched when it is said instead.
  }
}

/** How long a just-loaded line may take to report its length before it plays regardless. */
const LOAD_WAIT_MS = 1500;
const LOAD_POLL_MS = 16;

const pause = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));

/** The loaded line's length in seconds, once the player knows it; null if it doesn't in time. */
async function loadedSeconds(audio: AudioPlayer, line: number) {
  for (let waited = 0; waited < LOAD_WAIT_MS; waited += LOAD_POLL_MS) {
    if (line !== latestLine) return null;
    if (audio.isLoaded && audio.duration > 0) return audio.duration;
    await pause(LOAD_POLL_MS);
  }
  return null;
}

/**
 * Says the line aloud, cutting off whatever the familiar was saying, and
 * resolves the moment it starts with how long it will take to say (ms), so
 * the words and the face can start with it and last as long. Resolves null
 * when it isn't said: the voice couldn't be had (offline, the plan, the
 * allowance), took longer than `waitMs` to arrive, or a newer line came first.
 */
export async function speakFamiliarLine(
  userId: string,
  speaker: FamiliarSpeaker,
  text: string,
  expression: FamiliarExpression = 'normal',
  { waitMs = Infinity }: { waitMs?: number } = {}
): Promise<number | null> {
  const line = ++latestLine;
  speakingUntil = 0;
  pauseAll();
  if (!text.trim()) return null;
  try {
    // Too slow, and it is shown without its voice; the audio is still kept for next time.
    const file = await Promise.race([
      speechFile(userId, speaker, text, expression),
      Number.isFinite(waitMs) ? pause(waitMs) : new Promise<never>(() => {}),
    ]);
    if (!file || line !== latestLine) return null;
    // Its voice is heard even with the ringer on silent, like a voice assistant
    // (the chat's speaker switch is how to quiet her), and music dips under it.
    // iOS refuses ducking for audio that keeps to the silent switch.
    // While listening, the session is already set for her to be heard (and
    // switching it would cut the microphone off).
    if (!Speech.isActive()) {
      audioModeReady ??= setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'duckOthers',
      }).catch((error) => {
        // Tried again with the next line, rather than failing every line after.
        audioModeReady = null;
        throw error;
      });
      await audioModeReady;
    }
    if (line !== latestLine) return null;
    const audio = playerFor(Speech.isActive());
    audio.replace({ uri: file.uri });
    // Set again for each line, as each one is a new item for the player.
    audio.setPlaybackRate(VOICE_LIFT);
    // Loaded first, so it starts the instant the words are shown, and its length is known.
    const seconds = await loadedSeconds(audio, line);
    if (line !== latestLine) return null;
    audio.play();
    const ms = seconds ? (seconds * 1000) / VOICE_LIFT : null;
    speakingUntil = Date.now() + (ms ?? 4000);
    return ms;
  } catch (error) {
    if (__DEV__) console.warn('Familiar voice:', error);
    // The words are still shown; going without the voice is fine.
    return null;
  }
}

/** Stops the familiar mid-word, and any line still on its way. */
export function stopFamiliarVoice() {
  latestLine += 1;
  speakingUntil = 0;
  pauseAll();
}

const VOICE_SETTING_KEY = 'ksetaria.familiarVoice';

/** Whether the familiar speaks aloud on this device: on unless turned off. */
export async function loadFamiliarVoiceOn() {
  try {
    return (await AsyncStorage.getItem(VOICE_SETTING_KEY)) !== 'off';
  } catch {
    return true;
  }
}

export function saveFamiliarVoiceOn(on: boolean) {
  return AsyncStorage.setItem(VOICE_SETTING_KEY, on ? 'on' : 'off').catch(() => {});
}
