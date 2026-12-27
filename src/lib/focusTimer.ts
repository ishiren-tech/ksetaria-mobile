import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Vibration } from 'react-native';

import { createFocusAlarms } from '@/lib/focusAlarms';

/*
 * The Focus page's countdown. Nothing is saved: a session lives only while the
 * page is open. It counts toward a fixed end time, so it stays right while the
 * app is in the background, and keeps the screen awake while it runs. A
 * finished round starts the next one straight away with Repeat on (with no
 * end), or until the circles asked for are done; one or the other, never both.
 * Each circle's end rings as a system alarm, as reminders do (lib/focusAlarms);
 * without one, the phone buzzes as the reminder alarm screen does.
 */

export type FocusPhase = 'idle' | 'running' | 'paused';

export const FOCUS_MAX_HOURS = 12;
/** The most circles (rounds) a session can be set to. */
export const FOCUS_MAX_ROUNDS = 10;
const TICK_MS = 250;
const KEEP_AWAKE_TAG = 'ksetaria-focus';
/** The reminder alarm's buzz, pause, buzz (ReminderAlarm), once. */
const DONE_VIBRATION = [0, 600, 250, 600];

/** 25:00, or 1:05:00 once there is an hour in it. */
export function formatFocusTime(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/** "25 minutes", "1 hour 30 minutes", "45 seconds", for what is shown and read out. */
export function describeFocusLength(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const part = (value: number, unit: string) =>
    value ? `${value} ${unit}${value === 1 ? '' : 's'}` : '';
  return [part(hours, 'hour'), part(minutes, 'minute'), part(seconds, 'second')]
    .filter(Boolean)
    .join(' ');
}

export function useFocusTimer({
  durationMs,
  repeat,
  rounds,
  onRoundEnd,
  onFinish,
}: {
  durationMs: number;
  /** Round after round, until stopped. */
  repeat: boolean;
  /** How many rounds in all; 0 for one, unless repeating. */
  rounds: number;
  /** After each finished round, whether or not another follows. */
  onRoundEnd?: () => void;
  /** Once the last round has ended: the session is over and back to idle. */
  onFinish?: () => void;
}) {
  const [phase, setPhase] = useState<FocusPhase>('idle');
  const [round, setRound] = useState(1);
  const [remainingMs, setRemainingMs] = useState(durationMs);
  const endAt = useRef(0);
  const pausedLeft = useRef(0);
  const roundNow = useRef(1);
  const [alarms] = useState(createFocusAlarms);
  useEffect(() => () => alarms.clear(), [alarms]);
  const latest = useRef({ durationMs, repeat, rounds, onRoundEnd, onFinish });
  useEffect(() => {
    latest.current = { durationMs, repeat, rounds, onRoundEnd, onFinish };
  }, [durationMs, repeat, rounds, onRoundEnd, onFinish]);

  // The round set up from the time it began, not from now, so the alarms set
  // ahead (and the rounds caught up after a while away) stay in step.
  const startAlarms = useCallback(() => {
    alarms.start({
      firstEnd: endAt.current,
      durationMs: latest.current.durationMs,
      fromRound: roundNow.current,
      rounds: latest.current.rounds,
      repeat: latest.current.repeat,
    });
  }, [alarms]);

  const finishRound = useCallback(() => {
    // The system alarm rings and buzzes it; without one, the phone buzzes here.
    if (!alarms.ringing) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Vibration.vibrate(DONE_VIBRATION);
    }
    latest.current.onRoundEnd?.();
    if (latest.current.repeat || roundNow.current < latest.current.rounds) {
      endAt.current += latest.current.durationMs;
      roundNow.current += 1;
      alarms.roundEnded(roundNow.current);
      setRemainingMs(Math.max(0, endAt.current - Date.now()));
      setRound(roundNow.current);
      return;
    }
    // The last circle: over, and back to the start.
    setPhase('idle');
    roundNow.current = 1;
    setRound(1);
    latest.current.onFinish?.();
  }, [alarms]);

  useEffect(() => {
    if (phase !== 'running') return;
    const tick = () => {
      const left = endAt.current - Date.now();
      if (left <= 0) finishRound();
      else setRemainingMs(left);
    };
    const timer = setInterval(tick, TICK_MS);
    // Back from the background: catch up at once rather than on the next tick.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
    });
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      clearInterval(timer);
      appState.remove();
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [phase, finishRound]);

  const start = useCallback(() => {
    const ms = latest.current.durationMs;
    if (ms <= 0) return;
    endAt.current = Date.now() + ms;
    setRemainingMs(ms);
    roundNow.current = 1;
    setRound(1);
    setPhase('running');
    startAlarms();
  }, [startAlarms]);

  const pause = useCallback(() => {
    pausedLeft.current = Math.max(0, endAt.current - Date.now());
    setRemainingMs(pausedLeft.current);
    setPhase('paused');
    alarms.clear();
  }, [alarms]);

  const resume = useCallback(() => {
    endAt.current = Date.now() + pausedLeft.current;
    setPhase('running');
    startAlarms();
  }, [startAlarms]);

  const reset = useCallback(() => {
    alarms.clear();
    setPhase('idle');
    roundNow.current = 1;
    setRound(1);
    setRemainingMs(latest.current.durationMs);
  }, [alarms]);

  // Before it starts, the time shown is the length being picked.
  return {
    phase,
    round,
    remainingMs: phase === 'idle' ? durationMs : remainingMs,
    start,
    pause,
    resume,
    reset,
  };
}
