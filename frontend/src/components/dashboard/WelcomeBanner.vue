<script setup>
import { computed } from 'vue';
import { House } from '@lucide/vue';
import { useUserStore } from '../../stores/userStore.js';
import { useTaskStore } from '../../stores/taskStore.js';
import { useCalendarStore } from '../../stores/calendarStore.js';
import { useChoreStore } from '../../stores/choreStore.js';
import MoodAvatar from './MoodAvatar.vue';

defineProps({
  choresOpen: { type: Boolean, default: false },
});
defineEmits(['toggle-chores']);

const userStore = useUserStore();
const taskStore = useTaskStore();
const calendarStore = useCalendarStore();
const choreStore = useChoreStore();

const greeting = computed(() => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
});

function isToday(date) {
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

const todayDateOnly = computed(() => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
});

const eventsToday = computed(() => calendarStore.events.filter((event) => isToday(new Date(event.startTime))).length);

const todosToday = computed(
  () => taskStore.tasks.filter((task) => task.dueDate === todayDateOnly.value && task.status !== 'done').length
);

const todaysChores = computed(() => choreStore.choresByDate[todayDateOnly.value] || []);
const doneChoresCount = computed(() => todaysChores.value.filter((chore) => chore.isDone).length);
</script>

<template>
  <div class="welcome-banner">
    <!-- A toggle button: the name stays the same and aria-pressed says
         whether the widget is showing; the tooltip says what a click does. -->
    <button
      type="button"
      class="welcome-banner__chores-toggle"
      aria-label="House Chores widget"
      :aria-pressed="choresOpen"
      :title="choresOpen ? 'Hide House Chores widget' : 'Show House Chores widget'"
      @click="$emit('toggle-chores')"
    >
      <House :size="18" aria-hidden="true" />
    </button>

    <div class="welcome-banner__body">
      <MoodAvatar />

      <div class="welcome-banner__text">
        <h1 class="welcome-banner__title">{{ greeting }}, {{ userStore.name }}</h1>
        <p class="welcome-banner__subtitle">Here's what's happening today.</p>

        <div class="welcome-banner__stats">
          <!-- The emojis are decoration, so screen readers skip them; "2/3"
               is read as "2 of 3" instead of a fraction or a date. -->
          <span class="welcome-banner__stat">
            <span aria-hidden="true">📅</span> {{ eventsToday }} event{{ eventsToday === 1 ? '' : 's' }}
          </span>
          <span class="welcome-banner__stat">
            <span aria-hidden="true">✓</span> {{ todosToday }} todo{{ todosToday === 1 ? '' : 's' }}
          </span>
          <span v-if="todaysChores.length" class="welcome-banner__stat welcome-banner__stat--chores">
            <span aria-hidden="true">🧹 {{ doneChoresCount }}/{{ todaysChores.length }}</span>
            <span class="sr-only">{{ doneChoresCount }} of {{ todaysChores.length }}</span>
            house dut{{ todaysChores.length === 1 ? 'y' : 'ies' }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.welcome-banner {
  @apply relative z-10 flex-1 rounded-2xl border border-white/70 bg-white/60 p-6 shadow-[0_8px_30px_-10px_rgba(30,41,59,0.25)] backdrop-blur-xl backdrop-saturate-150 transition duration-200 hover:-translate-y-0.5 hover:border-indigo-300/60 hover:shadow-[0_14px_34px_-10px_rgba(79,70,229,0.35)] sm:min-w-[260px];
}
/* The critter (plumbob above its head) sits above the greeting while the card
   is narrow, so the greeting keeps its width, and beside it from lg up. */
.welcome-banner__body {
  @apply flex flex-col items-start gap-2 lg:flex-row lg:gap-4;
}
.welcome-banner__text {
  @apply min-w-0 flex-1;
}
/* pr-12 keeps the greeting clear of the absolutely positioned chores toggle
   (h-9 w-9 at the card's top-right corner); break-words wraps an unusually
   long single word instead of letting it spill out of the card. */
.welcome-banner__title {
  @apply break-words pr-12 text-2xl font-semibold text-slate-800;
}
.welcome-banner__subtitle {
  @apply mt-1 text-slate-500;
}
.welcome-banner__stats {
  @apply mt-3 flex flex-wrap gap-2;
}
.welcome-banner__stat {
  @apply inline-flex w-fit items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-sm font-medium text-indigo-600;
}
.welcome-banner__stat--chores {
  @apply bg-amber-50 text-amber-700;
}
.welcome-banner__chores-toggle {
  @apply absolute right-6 top-6 flex h-9 w-9 items-center justify-center rounded-full border border-amber-400/30 bg-amber-400/10 text-amber-700 transition duration-200 hover:scale-110 hover:bg-amber-400/20;
  box-shadow: 0 0 0 rgba(251, 191, 36, 0);
}
.welcome-banner__chores-toggle:hover {
  box-shadow: 0 0 14px rgba(251, 191, 36, 0.55);
}
.welcome-banner__chores-row {
  @apply mt-3 flex flex-wrap items-center gap-2;
}
</style>
