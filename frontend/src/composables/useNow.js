import { onMounted, onUnmounted, ref } from 'vue';

// One shared "now" for everything that changes with the time of day (the
// needs bars drain by the minute). It ticks only while something uses it.
const TICK_MS = 30 * 1000;

const now = ref(new Date());
let timer = null;
let users = 0;

export function useNow() {
  onMounted(() => {
    users += 1;
    if (users === 1) {
      now.value = new Date();
      timer = setInterval(() => {
        now.value = new Date();
      }, TICK_MS);
    }
  });
  onUnmounted(() => {
    users -= 1;
    if (users === 0) {
      clearInterval(timer);
      timer = null;
    }
  });
  return now;
}
