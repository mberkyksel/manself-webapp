<script setup>
import { ref } from 'vue';
import WelcomeBanner from '../components/dashboard/WelcomeBanner.vue';
import WeatherWidget from '../components/dashboard/WeatherWidget.vue';
import ClockWidget from '../components/dashboard/ClockWidget.vue';
import ChoresWidget from '../components/dashboard/ChoresWidget.vue';
import CalendarView from '../components/calendar/CalendarView.vue';
import KanbanBoard from '../components/kanban/KanbanBoard.vue';
import StickyNotesManager from '../components/dashboard/StickyNotesManager.vue';
import TodayTodoTable from '../components/dashboard/TodayTodoTable.vue';
import TodayChores from '../components/dashboard/TodayChores.vue';
import NeedsPanel from '../components/dashboard/NeedsPanel.vue';
import ChoresCelebration from '../components/dashboard/ChoresCelebration.vue';

// WelcomeBanner and ChoresWidget are siblings here, so the open/closed state
// lives in this common parent and flows down as a prop / up as an event.
const isChoresWidgetOpen = ref(true);
</script>

<template>
  <main class="dashboard-view" :class="{ 'dashboard-view--widget-docked': isChoresWidgetOpen }">
    <Transition
      enter-active-class="transition ease-out duration-200"
      enter-from-class="transform opacity-0 scale-95"
      enter-to-class="transform opacity-100 scale-100"
      leave-active-class="transition ease-in duration-150"
      leave-from-class="transform opacity-100 scale-100"
      leave-to-class="transform opacity-0 scale-95"
    >
      <ChoresWidget v-if="isChoresWidgetOpen" />
    </Transition>

    <div class="dashboard-view__calendar">
      <CalendarView />
    </div>

    <div class="dashboard-view__widgets">
      <div class="dashboard-view__blob dashboard-view__blob--1" aria-hidden="true"></div>
      <div class="dashboard-view__blob dashboard-view__blob--2" aria-hidden="true"></div>
      <div class="dashboard-view__blob dashboard-view__blob--3" aria-hidden="true"></div>

      <WelcomeBanner :chores-open="isChoresWidgetOpen" @toggle-chores="isChoresWidgetOpen = !isChoresWidgetOpen" />
      <WeatherWidget />
      <ClockWidget />
    </div>

    <NeedsPanel />
    <TodayTodoTable />
    <TodayChores />

    <div class="dashboard-view__board">
      <KanbanBoard />
    </div>

    <StickyNotesManager />
    <ChoresCelebration />
  </main>
</template>

<style scoped>
.dashboard-view {
  @apply flex-1 px-6 py-8;
}
/* From xl the chores widget floats at the right edge (16rem wide, 1rem from
   the edge), so the content gets a matching gutter and slides left of it
   instead of sitting underneath. Wide screens already have that space on
   either side of the centred content, so the gutter goes away there. */
.dashboard-view--widget-docked {
  @apply xl:pr-[18.5rem] min-[1600px]:pr-6;
}
.dashboard-view__calendar {
  @apply mx-auto max-w-5xl;
}
.dashboard-view__widgets {
  @apply relative mx-auto mt-8 flex max-w-5xl flex-col gap-5 overflow-hidden rounded-3xl p-7 sm:flex-row sm:items-stretch;
}
.dashboard-view__blob {
  @apply pointer-events-none absolute rounded-full opacity-50 blur-2xl;
}
.dashboard-view__blob--1 {
  @apply -top-16 -left-6 h-64 w-64 bg-indigo-400;
  animation: dashboard-drift-a 16s ease-in-out infinite;
}
.dashboard-view__blob--2 {
  @apply -bottom-16 left-56 h-56 w-56 bg-sky-400;
  animation: dashboard-drift-b 18s ease-in-out infinite;
}
.dashboard-view__blob--3 {
  @apply -top-14 right-10 h-52 w-52 bg-purple-400;
  animation: dashboard-drift-a 20s ease-in-out infinite reverse;
}
@keyframes dashboard-drift-a {
  0%, 100% { transform: translate(0, 0); }
  50% { transform: translate(24px, 18px); }
}
@keyframes dashboard-drift-b {
  0%, 100% { transform: translate(0, 0); }
  50% { transform: translate(-20px, -14px); }
}
@media (prefers-reduced-motion: reduce) {
  .dashboard-view__blob {
    animation: none;
  }
}
.dashboard-view__board {
  @apply mx-auto mt-8 max-w-5xl;
}
</style>
