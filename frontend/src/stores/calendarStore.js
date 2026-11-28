import { defineStore } from 'pinia';
import { calendarService } from '../services/calendarService.js';
import { useToast } from '../composables/useToast.js';

// Mirrors taskStore.js so calendar events are shared reactive state instead
// of a ref local to CalendarView - anything reading calendarStore.events
// (e.g. WelcomeBanner's "today" counts, a task's linked-event badge) stays
// in sync with edits/links made from the calendar UI without a page refresh.
// Bumped by every load() and reset(), so a response that arrives after the
// user signed out (or another sign-in began) is ignored instead of applied.
let generation = 0;

export const useCalendarStore = defineStore('calendar', {
  state: () => ({
    events: [],
    loading: false,
    error: null,
  }),

  actions: {
    // Fetches the signed-in user's events. Called once per sign-in (see
    // userStore.loadUserData), not by the components that show them.
    async load() {
      const mine = ++generation;
      this.loading = true;
      this.error = null;
      try {
        const events = await calendarService.list();
        if (mine !== generation) return;
        this.events = events;
      } catch (err) {
        if (mine !== generation) return;
        this.error = 'Could not load calendar events. Is the backend running?';
        console.error(err);
      } finally {
        if (mine === generation) this.loading = false;
      }
    },

    // Forgets the previous user's events when the session ends.
    reset() {
      generation += 1;
      this.$reset();
    },

    async addEvent(payload) {
      const event = await calendarService.create(payload);
      this.events.push(event);
      return event;
    },

    async updateEvent(id, payload) {
      const event = await calendarService.update(id, payload);
      const index = this.events.findIndex((e) => e.id === id);
      if (index !== -1) this.events[index] = event;
      return event;
    },

    async removeEvent(id) {
      const previous = this.events;
      this.events = this.events.filter((e) => e.id !== id);
      try {
        await calendarService.remove(id);
        useToast().success('Event deleted.');
      } catch (err) {
        this.events = previous;
        console.error(err);
        useToast().error("Couldn't delete the event, so it was put back.", { key: 'event-delete-failed' });
      }
    },
  },
});
