import { ReminderAlarms } from '../../modules/ksetaria-alarms';

/*
 * Each Focus circle's end rung as a system alarm, as reminders ring
 * (modules/ksetaria-alarms, AlarmKit): through silent mode and on the lock
 * screen, whether or not the app is open, with no Snooze. Set circles get all
 * their alarms at once; Repeat keeps a few ahead and tops them up as circles
 * end. Pausing, stopping or leaving takes them all away (a ringing one too).
 * Where there are no system alarms (or they are not allowed), `ringing` stays
 * false and the timer buzzes the phone itself instead.
 */

/** How many circle ends are set at a time while repeating. */
const AHEAD = 5;

type Plan = {
  /** When the first of these circles ends, in milliseconds since 1970. */
  firstEnd: number;
  durationMs: number;
  /** The circle that ends at firstEnd. */
  fromRound: number;
  /** The last circle; Infinity while repeating. */
  lastRound: number;
  /** The last circle with an alarm set. */
  setUpTo: number;
};

function titleFor(round: number, lastRound: number) {
  if (round === lastRound) return 'Focus done';
  return Number.isFinite(lastRound)
    ? `Circle ${round} of ${lastRound} done`
    : `Circle ${round} done`;
}

export function createFocusAlarms() {
  // Bumped by clear(): an alarm still being set for an earlier plan is taken away.
  let generation = 0;
  let ids: string[] = [];
  let plan: Plan | null = null;
  let ringing = false;

  const add = (current: Plan, round: number) => {
    const fireDate = current.firstEnd + (round - current.fromRound) * current.durationMs;
    const asked = generation;
    ReminderAlarms.scheduleFocus(titleFor(round, current.lastRound), fireDate)
      .then((id) => {
        if (asked !== generation) return ReminderAlarms.stop(id);
        ids.push(id);
        ringing = true;
      })
      .catch(() => {
        // Not allowed or not available: the timer buzzes instead.
      });
  };

  const fill = (upTo: number) => {
    const current = plan;
    if (!current) return;
    while (current.setUpTo < Math.min(upTo, current.lastRound)) {
      current.setUpTo += 1;
      add(current, current.setUpTo);
    }
  };

  const clear = () => {
    generation += 1;
    for (const id of ids) ReminderAlarms.stop(id);
    ids = [];
    plan = null;
    ringing = false;
  };

  return {
    /** Sets the alarms from `fromRound` on, its end at `firstEnd`; any earlier ones go. */
    start(options: {
      firstEnd: number;
      durationMs: number;
      fromRound: number;
      rounds: number;
      repeat: boolean;
    }) {
      clear();
      if (!ReminderAlarms.isSupported() || options.durationMs <= 0) return;
      plan = {
        firstEnd: options.firstEnd,
        durationMs: options.durationMs,
        fromRound: options.fromRound,
        lastRound: options.repeat ? Infinity : Math.max(1, options.rounds),
        setUpTo: options.fromRound - 1,
      };
      // Set circles: every end now, as the app may not run again before they
      // come (locked, or in the background). Repeating: a few ahead.
      fill(options.repeat ? options.fromRound + AHEAD - 1 : plan.lastRound);
    },
    /** A circle has ended and `nextRound` is under way: keep enough set ahead. */
    roundEnded(nextRound: number) {
      fill(nextRound + AHEAD - 1);
    },
    clear,
    /** Whether the system alarm rings the circles' ends. */
    get ringing() {
      return ringing;
    },
  };
}
