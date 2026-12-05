import { computed } from 'vue';
import { useNow } from './useNow.js';
import { useDailyLogStore } from '../stores/dailyLogStore.js';
import { useChoreStore } from '../stores/choreStore.js';
import { computeMood, computeNeeds, isTired, moodletsFor, needsDay } from '../utils/needs.js';

// Today's needs and the mood they add up to, recomputed as the clock moves.
// Shared by the needs panel and the avatar so they always agree. "Today" is
// the needs day, which turns over at 04:00 rather than midnight; that goes
// for the chores bonus too, while the chores card itself still turns over at
// midnight.
export function useMood() {
  const now = useNow();
  const dailyLogStore = useDailyLogStore();
  const choreStore = useChoreStore();

  const day = computed(() => needsDay(now.value));
  const todayKey = computed(() => day.value.dateKey);
  const minute = computed(() => day.value.minute);

  const needs = computed(() => computeNeeds(dailyLogStore.days, todayKey.value, minute.value));

  const choresAllDone = computed(() => {
    const chores = choreStore.choresByDate[todayKey.value] ?? [];
    return chores.length > 0 && chores.every((chore) => chore.isDone);
  });

  const mood = computed(() =>
    computeMood(needs.value.levels, {
      choresAllDone: choresAllDone.value,
      tooManySnacks: needs.value.facts.tooManySnacks,
    }),
  );
  const tired = computed(() => isTired(needs.value.levels, minute.value));
  const moodlets = computed(() =>
    moodletsFor(needs.value, minute.value, {
      choresAllDone: choresAllDone.value,
    }),
  );

  return { todayKey, minute, needs, mood, tired, moodlets, choresAllDone };
}
