import { computed } from 'vue';
import { useNow } from './useNow.js';
import { useDailyLogStore } from '../stores/dailyLogStore.js';
import { useChoreStore } from '../stores/choreStore.js';
import { toDateKey } from '../utils/recurrence.js';
import { computeMood, computeNeeds, isTired, moodletsFor } from '../utils/needs.js';

// Today's needs and the mood they add up to, recomputed as the clock moves.
// Shared by the needs panel and the avatar so they always agree.
export function useMood() {
  const now = useNow();
  const dailyLogStore = useDailyLogStore();
  const choreStore = useChoreStore();

  const todayKey = computed(() => toDateKey(now.value));
  const minute = computed(() => now.value.getHours() * 60 + now.value.getMinutes());

  const needs = computed(() => computeNeeds(dailyLogStore.days, todayKey.value, minute.value));

  const choresAllDone = computed(() => {
    const chores = choreStore.choresByDate[todayKey.value] ?? [];
    return chores.length > 0 && chores.every((chore) => chore.isDone);
  });

  const mood = computed(() => computeMood(needs.value.levels, { choresAllDone: choresAllDone.value }));
  const tired = computed(() => isTired(needs.value.levels, minute.value));
  const moodlets = computed(() =>
    moodletsFor(needs.value, minute.value, {
      choresAllDone: choresAllDone.value,
    }),
  );

  return { todayKey, minute, needs, mood, tired, moodlets, choresAllDone };
}
