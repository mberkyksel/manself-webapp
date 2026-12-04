<script setup>
import { computed, onMounted, shallowRef } from 'vue';
import { useMood } from '../../composables/useMood.js';
import { useUserStore } from '../../stores/userStore.js';

// The user's critter with a plumbob over its head, Sims style: the plumbob's
// colour is the overall mood (a glowing mint one for Super), the face follows the mood too, and it looks
// sleepy when Sleep is low or it's getting late.
//
// The critter comes from DiceBear's "Critters" style (CC0). It is drawn here
// in the browser, so no request ever goes to a DiceBear server. The library
// is loaded on demand to keep it out of the first page load.

const EXPRESSIONS = {
  super: {
    eyesVariant: 'happy',
    mouthVariant: 'laugh',
    cheeksProbability: 100,
    cheeksVariant: 'blush',
  },
  content: { eyesVariant: 'happy', mouthVariant: 'smile', cheeksProbability: 0 },
  fine: { eyesVariant: 'round', mouthVariant: 'smile', cheeksProbability: 0 },
  uneasy: {
    eyesVariant: 'sideeye',
    mouthVariant: 'wavy',
    cheeksProbability: 0,
  },
  miserable: {
    eyesVariant: 'squint',
    mouthVariant: 'sad',
    cheeksProbability: 0,
  },
};

let crittersPromise = null;
function loadCritters() {
  crittersPromise ??= Promise.all([import('@dicebear/core'), import('@dicebear/styles/critters.json')]).then(
    ([core, definition]) => ({
      Avatar: core.Avatar,
      style: new core.Style(definition.default ?? definition),
    }),
  );
  return crittersPromise;
}

const userStore = useUserStore();
const { mood, tired, moodlets } = useMood();
const critters = shallowRef(null);

onMounted(async () => {
  try {
    critters.value = await loadCritters();
  } catch (err) {
    // The plumbob and the text alternative still work without the drawing.
    console.error(err);
  }
});

// The same user always gets the same critter.
const seed = computed(() => (userStore.user?.id ? `manself-user-${userStore.user.id}` : 'manself'));

const src = computed(() => {
  if (!critters.value) return null;
  const { Avatar, style } = critters.value;
  return new Avatar(style, {
    seed: seed.value,
    ...EXPRESSIONS[mood.value.band.key],
    ...(tired.value ? { eyesVariant: 'sleepy' } : {}),
    // A gentle idle bob and blink; the style itself turns it off for anyone
    // who prefers reduced motion.
    animationVariant: 'slow',
    // No square behind it: the critter stands on the welcome card's glass.
    backgroundColor: [],
    bodyVariant: ['block', 'chimney', 'steps', 'squat'],
  }).toDataUri();
});

const label = computed(() => {
  const reasons = moodlets.value.filter((m) => m.tone !== 'neutral').map((m) => m.label);
  return `Your critter feels ${mood.value.band.label.toLowerCase()}${tired.value ? ' and tired' : ''}${reasons.length ? `: ${reasons.join(', ')}` : ''}.`;
});
</script>

<template>
  <div class="mood-avatar" :class="`mood-avatar--${mood.band.key}`" role="img" :aria-label="label" :title="label">
    <svg class="mood-avatar__plumbob" viewBox="0 0 22 30" aria-hidden="true">
      <polygon class="mood-avatar__plumbob-top" points="11,1 21,13 1,13" />
      <polygon class="mood-avatar__plumbob-bottom" points="1,13 21,13 11,29" />
    </svg>
    <img v-if="src" class="mood-avatar__critter" :src="src" alt="" />
    <span v-else class="mood-avatar__placeholder"></span>
  </div>
</template>

<style scoped>
.mood-avatar {
  @apply flex shrink-0 flex-col items-center gap-1;
  --plumbob-top: theme('colors.emerald.400');
  --plumbob-bottom: theme('colors.emerald.500');
}
.mood-avatar--super {
  --plumbob-top: theme('colors.teal.300');
  --plumbob-bottom: theme('colors.teal.500');
}
.mood-avatar--super .mood-avatar__plumbob {
  filter: drop-shadow(0 0 5px theme('colors.teal.300'));
  animation:
    mood-avatar-bob 2.4s ease-in-out infinite,
    mood-avatar-glow 2.4s ease-in-out infinite;
}
.mood-avatar--fine {
  --plumbob-top: theme('colors.amber.300');
  --plumbob-bottom: theme('colors.amber.400');
}
.mood-avatar--uneasy {
  --plumbob-top: theme('colors.orange.400');
  --plumbob-bottom: theme('colors.orange.500');
}
.mood-avatar--miserable {
  --plumbob-top: theme('colors.rose.400');
  --plumbob-bottom: theme('colors.rose.500');
}
.mood-avatar__plumbob {
  @apply h-6 w-[18px];
  filter: drop-shadow(0 2px 4px rgba(30, 41, 59, 0.2));
  animation: mood-avatar-bob 2.4s ease-in-out infinite;
}
.mood-avatar__plumbob-top {
  fill: var(--plumbob-top);
  transition: fill 0.4s;
}
.mood-avatar__plumbob-bottom {
  fill: var(--plumbob-bottom);
  transition: fill 0.4s;
}
.mood-avatar__critter,
.mood-avatar__placeholder {
  @apply h-20 w-20;
}
.mood-avatar__placeholder {
  @apply rounded-full bg-indigo-100/70;
}
@keyframes mood-avatar-bob {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-3px);
  }
}
@keyframes mood-avatar-glow {
  0%,
  100% {
    filter: drop-shadow(0 0 3px theme('colors.teal.300'));
  }
  50% {
    filter: drop-shadow(0 0 8px theme('colors.teal.300'));
  }
}
/* No bob and no pulsing glow; Super keeps a steady glow. */
@media (prefers-reduced-motion: reduce) {
  .mood-avatar__plumbob,
  .mood-avatar--super .mood-avatar__plumbob {
    animation: none;
  }
}
</style>
