<script setup>
import { computed } from 'vue';
import { Dumbbell, GlassWater, Minus, Moon, Pill, Plus, Utensils } from '@lucide/vue';
import { useMood } from '../../composables/useMood.js';
import { useDailyLogStore } from '../../stores/dailyLogStore.js';
import { MAX_SNACKS, MEALS, VITAMINS, WATER_GOAL_ML, bandFor } from '../../utils/needs.js';

// The Sims-style needs panel: one bar per need, draining through the day,
// with the buttons that fill it right next to it. What's logged is saved per
// day (stores/dailyLogStore.js); the bars and mood are worked out from it.

const dailyLogStore = useDailyLogStore();
const { todayKey, minute, needs, mood, moodlets } = useMood();

// Half hours from 3 to 12.
const SLEEP_CHOICES = Array.from({ length: 19 }, (_, i) => 3 + i / 2);
const formatHours = (hours) => `${String(hours).replace('.5', '½')} h`;

function describeNutrition({ mealsHad, snacks, tooManySnacks }) {
  const meals = `${mealsHad.length} of ${MEALS.length} meals`;
  if (snacks === 0) return meals;
  return `${meals}, ${snacks} snack${snacks === 1 ? '' : 's'}${tooManySnacks ? ' (too many)' : ''}`;
}

function describeGym({ gymToday, gymHoursAgo }) {
  if (gymToday) return 'Gym today';
  if (gymHoursAgo === null) return 'No gym in the last 3 days';
  const days = Math.max(1, Math.round(gymHoursAgo / 24));
  return days === 1 ? 'Last gym yesterday' : `Last gym ${days} days ago`;
}

const rows = computed(() => {
  const { levels, facts } = needs.value;
  return [
    {
      key: 'sleep',
      label: 'Sleep',
      icon: Moon,
      fact: facts.sleepHours === null ? 'Log last night' : `${formatHours(facts.sleepHours)} last night`,
    },
    {
      key: 'hydration',
      label: 'Hydration',
      icon: GlassWater,
      fact: `${facts.waterMl.toLocaleString('en')} of ${WATER_GOAL_ML.toLocaleString('en')} ml`,
    },
    {
      key: 'nutrition',
      label: 'Nutrition',
      icon: Utensils,
      fact: describeNutrition(facts),
    },
    {
      key: 'fitness',
      label: 'Fitness',
      icon: Dumbbell,
      fact: describeGym(facts),
    },
    {
      key: 'vitamins',
      label: 'Vitamins',
      icon: Pill,
      fact: `${facts.vitaminsTaken.length} of ${VITAMINS.length} taken`,
    },
  ].map((row) => {
    const level = levels[row.key];
    return { ...row, percent: Math.round(level * 100), band: bandFor(level) };
  });
});

const sleepValue = computed(() => needs.value.facts.sleepHours ?? '');
const taken = computed(() => new Set(needs.value.facts.vitaminsTaken));
const mealsHad = computed(() => new Set(needs.value.facts.mealsHad));

function onSleepChange(event) {
  const { value } = event.target;
  dailyLogStore.setSleep(todayKey.value, value === '' ? null : Number(value), minute.value);
}
const add = (kind) => dailyLogStore.addEntry(todayKey.value, kind, minute.value);
const removeLast = (kind) => dailyLogStore.removeLastEntry(todayKey.value, kind);
const toggleMeal = (key) => dailyLogStore.toggleMeal(todayKey.value, key, minute.value);
const toggleVitamin = (key) => dailyLogStore.toggleVitamin(todayKey.value, key, minute.value);
</script>

<template>
  <section class="needs-panel" aria-labelledby="needs-panel-title">
    <div class="needs-panel__header">
      <h2 id="needs-panel-title" class="needs-panel__title">Needs</h2>
      <span class="needs-panel__mood" :class="`needs-panel__mood--${mood.band.key}`">
        <span class="needs-panel__mood-dot" aria-hidden="true"></span>
        Mood: {{ mood.band.label }}
      </span>
    </div>

    <p v-if="dailyLogStore.loadFailed" class="needs-panel__error">
      Couldn't load your daily log, so nothing can be logged right now. Reload the page to try again.
    </p>

    <ul class="needs-panel__list">
      <li v-for="row in rows" :key="row.key" class="needs-panel__row">
        <div class="needs-panel__label">
          <component :is="row.icon" :size="16" class="needs-panel__icon" aria-hidden="true" />
          <div>
            <div class="needs-panel__name">{{ row.label }}</div>
            <div class="needs-panel__fact">{{ row.fact }}</div>
          </div>
        </div>

        <div
          class="needs-panel__track"
          role="meter"
          :aria-label="row.label"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="row.percent"
          :aria-valuetext="`${row.percent}%, ${row.band.label.toLowerCase()}`"
        >
          <div
            class="needs-panel__fill"
            :class="`needs-panel__fill--${row.band.key}`"
            :style="{ width: `${row.percent}%` }"
          ></div>
        </div>

        <div class="needs-panel__controls">
          <select
            v-if="row.key === 'sleep'"
            class="needs-panel__select"
            aria-label="Hours slept last night"
            :value="sleepValue"
            @change="onSleepChange"
          >
            <option value="">Not logged</option>
            <option v-for="hours in SLEEP_CHOICES" :key="hours" :value="hours">{{ formatHours(hours) }} slept</option>
          </select>

          <template v-else-if="row.key === 'hydration'">
            <button
              v-if="needs.facts.waterMl > 0"
              type="button"
              class="needs-panel__btn needs-panel__btn--icon"
              aria-label="Remove the last glass"
              @click="removeLast('water')"
            >
              <Minus :size="14" />
            </button>
            <button type="button" class="needs-panel__btn" @click="add('water')">
              <Plus :size="14" aria-hidden="true" /> Glass, 250 ml
            </button>
          </template>

          <template v-else-if="row.key === 'nutrition'">
            <div class="needs-panel__chips" role="group" aria-label="Meals had today">
              <button
                v-for="meal in MEALS"
                :key="meal.key"
                type="button"
                class="needs-panel__chip"
                :class="{ 'needs-panel__chip--on': mealsHad.has(meal.key) }"
                :aria-pressed="mealsHad.has(meal.key)"
                @click="toggleMeal(meal.key)"
              >
                {{ meal.label }}
              </button>
            </div>
            <div
              class="needs-panel__stepper"
              :class="{ 'needs-panel__stepper--over': needs.facts.tooManySnacks }"
              role="group"
              aria-label="Snacks today"
            >
              <button
                type="button"
                class="needs-panel__btn needs-panel__btn--icon"
                aria-label="Remove the last snack"
                :disabled="needs.facts.snacks === 0"
                @click="removeLast('snacks')"
              >
                <Minus :size="14" />
              </button>
              <span class="needs-panel__count" aria-live="polite">{{ needs.facts.snacks }} snack{{ needs.facts.snacks === 1 ? '' : 's' }}</span>
              <button
                type="button"
                class="needs-panel__btn needs-panel__btn--icon"
                aria-label="Add a snack"
                :disabled="needs.facts.snacks >= MAX_SNACKS"
                @click="add('snacks')"
              >
                <Plus :size="14" />
              </button>
            </div>
          </template>

          <template v-else-if="row.key === 'fitness'">
            <button
              v-if="needs.facts.gymToday"
              type="button"
              class="needs-panel__btn needs-panel__btn--icon"
              aria-label="Remove today's last gym session"
              @click="removeLast('gym')"
            >
              <Minus :size="14" />
            </button>
            <button type="button" class="needs-panel__btn" @click="add('gym')">
              <Plus :size="14" aria-hidden="true" /> Gym session
            </button>
          </template>

          <div v-else class="needs-panel__chips" role="group" aria-label="Vitamins taken today">
            <button
              v-for="vitamin in VITAMINS"
              :key="vitamin.key"
              type="button"
              class="needs-panel__chip"
              :class="{ 'needs-panel__chip--on': taken.has(vitamin.key) }"
              :aria-pressed="taken.has(vitamin.key)"
              @click="toggleVitamin(vitamin.key)"
            >
              {{ vitamin.label }}
            </button>
          </div>
        </div>
      </li>
    </ul>

    <ul v-if="moodlets.length" class="needs-panel__moodlets" aria-label="Why the mood is what it is">
      <li
        v-for="moodlet in moodlets"
        :key="moodlet.key"
        class="needs-panel__moodlet"
        :class="`needs-panel__moodlet--${moodlet.tone}`"
      >
        {{ moodlet.label }}
      </li>
    </ul>
  </section>
</template>

<style scoped>
.needs-panel {
  @apply card mx-auto mt-8 max-w-5xl bg-white p-5;
}
.needs-panel__header {
  @apply mb-3 flex items-center justify-between gap-3;
}
.needs-panel__title {
  @apply text-sm font-semibold text-slate-600;
}
.needs-panel__mood {
  @apply inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium;
}
.needs-panel__mood-dot {
  @apply h-2 w-2 rounded-full bg-current;
}
.needs-panel__mood--super {
  @apply bg-teal-50 text-teal-700;
}
.needs-panel__mood--content {
  @apply bg-emerald-50 text-emerald-700;
}
.needs-panel__mood--fine {
  @apply bg-amber-50 text-amber-700;
}
.needs-panel__mood--uneasy {
  @apply bg-orange-50 text-orange-700;
}
.needs-panel__mood--miserable {
  @apply bg-rose-50 text-rose-700;
}
.needs-panel__error {
  @apply mb-3 rounded-lg bg-rose-50 p-2 text-sm text-rose-600;
}
.needs-panel__list {
  @apply flex flex-col;
}
/* Stacks on narrow screens; label, bar and buttons side by side from sm. */
.needs-panel__row {
  @apply grid grid-cols-1 items-center gap-2 border-b border-slate-50 py-2.5 last:border-b-0 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:gap-4;
}
.needs-panel__label {
  @apply flex items-center gap-2.5;
}
.needs-panel__icon {
  @apply shrink-0 text-indigo-500;
}
.needs-panel__name {
  @apply text-sm font-medium text-slate-700;
}
.needs-panel__fact {
  @apply text-xs text-slate-400;
}
.needs-panel__track {
  @apply h-2.5 overflow-hidden rounded-full bg-slate-100;
}
.needs-panel__fill {
  @apply h-full rounded-full transition-[width,background-color] duration-500;
}
.needs-panel__fill--content {
  @apply bg-emerald-500;
}
.needs-panel__fill--fine {
  @apply bg-amber-400;
}
.needs-panel__fill--uneasy {
  @apply bg-orange-500;
}
.needs-panel__fill--miserable {
  @apply bg-rose-500;
}
.needs-panel__controls {
  @apply flex flex-wrap items-center gap-1.5 sm:justify-end;
}
.needs-panel__btn {
  @apply inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:bg-white disabled:hover:text-slate-600;
}
.needs-panel__btn--icon {
  @apply px-1.5;
}
.needs-panel__select {
  @apply rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 focus:border-indigo-300 focus:outline-none;
}
.needs-panel__chips {
  @apply flex flex-wrap gap-1;
}
.needs-panel__stepper {
  @apply inline-flex items-center gap-1.5;
}
.needs-panel__count {
  @apply min-w-[4.5rem] text-center text-xs font-medium tabular-nums text-slate-600;
}
.needs-panel__stepper--over .needs-panel__count {
  @apply text-rose-600;
}
.needs-panel__chip {
  @apply rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-500 transition hover:border-indigo-300;
}
.needs-panel__chip--on {
  @apply border-indigo-400 bg-indigo-50 text-indigo-700;
}
.needs-panel__moodlets {
  @apply mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3;
}
.needs-panel__moodlet {
  @apply rounded-full px-2.5 py-1 text-xs font-medium;
}
.needs-panel__moodlet--good {
  @apply bg-emerald-50 text-emerald-700;
}
.needs-panel__moodlet--bad {
  @apply bg-rose-50 text-rose-700;
}
.needs-panel__moodlet--neutral {
  @apply bg-slate-100 text-slate-600;
}
@media (prefers-reduced-motion: reduce) {
  .needs-panel__fill {
    transition: none;
  }
}
</style>
