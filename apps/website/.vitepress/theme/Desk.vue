<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { average, COLOURS, css, level, type Motion, paint } from './ambience';

const MOTIONS: { value: Motion; label: string }[] = [
  { value: 'still', label: 'Still' },
  { value: 'wave', label: 'Wave' },
  { value: 'pulse', label: 'Pulse' },
];
const WIDTH = 1200;

// ── what stands on the desk ─────────────────────────────────────────────────
const ROWS = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
  [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5],
  [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.25],
  [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.75],
  [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25],
];
const UNIT = 28;
const keys = ROWS.flatMap((row, r) => {
  let x = 300;
  return row.map((units) => {
    const key = { x: x + 1.5, y: 455 + r * 23, w: units * UNIT - 3 };
    x += units * UNIT;
    return key;
  });
});

// Past both edges of the drawing: a wide window shows more wall and more desk.
const STRINGS = [
  { from: -920, to: -470, top: 40, sag: 105 },
  { from: -470, to: -20, top: 40, sag: 105 },
  { from: -20, to: 430, top: 40, sag: 105 },
  { from: 430, to: 770, top: 40, sag: 26 },
  { from: 770, to: 1220, top: 40, sag: 105 },
  { from: 1220, to: 1670, top: 40, sag: 105 },
  { from: 1670, to: 2120, top: 40, sag: 105 },
];
const wire = STRINGS.map(
  (s) =>
    `M${s.from} ${s.top}Q${(s.from + s.to) / 2} ${s.top + s.sag * 2} ${s.to} ${s.top}`,
).join('');
const bulbs = STRINGS.flatMap((s) => {
  const count = s.sag > 50 ? 11 : 7;
  return Array.from({ length: count }, (_, n) => {
    const t = (n + 0.5) / count;
    return {
      x: s.from + (s.to - s.from) * t,
      y: s.top + 4 * s.sag * t * (1 - t) + 9,
    };
  });
});

// ── the ambience ────────────────────────────────────────────────────────────
const chosen = ref(0);
const motion = ref<Motion>('wave');
const brightness = ref(100);
const seconds = ref(0);

const colours = computed(() => COLOURS[chosen.value]);
const lit = computed(
  () => (brightness.value / 100) * level(motion.value, seconds.value),
);
const at = (x: number) =>
  css(paint(colours.value, motion.value, x / WIDTH, seconds.value), lit.value);
const mat = computed(() => css(average(colours.value), lit.value));

// The page takes the colour, never the motion: a pulsing ambience must not
// make the text around it breathe.
function dress() {
  const root = document.documentElement.style;
  root.setProperty('--accent', colours.value.accent);
  root.setProperty('--wall', colours.value.wall);
  root.setProperty(
    '--picture',
    `linear-gradient(90deg, ${colours.value.stops.map((s) => css(s)).join(', ')})`,
  );
  root.setProperty('--average', css(average(colours.value)));
}
watch(chosen, dress);

const scene = ref<SVGSVGElement>();
let frame = 0;
let last = 0;
let seen = true;
let calm: MediaQueryList | undefined;
let observer: IntersectionObserver | undefined;

function tick(now: number) {
  frame = requestAnimationFrame(tick);
  // Thirty a second, the application's own default.
  if (now - last < 32) return;
  const step = Math.min(now - last, 100) / 1000;
  last = now;
  if (seen && !calm?.matches && motion.value !== 'still') seconds.value += step;
}

onMounted(() => {
  calm = matchMedia('(prefers-reduced-motion: reduce)');
  observer = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
  });
  if (scene.value) observer.observe(scene.value);
  frame = requestAnimationFrame(tick);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  observer?.disconnect();
});
</script>

<template>
  <div class="desk">
    <svg
      ref="scene"
      class="desk__scene"
      viewBox="0 0 1200 620"
      role="img"
      aria-label="A desk at night: a string of lights on the wall, a screen, and a keyboard and mouse on a mat, all lit by the same ambience."
    >
      <defs>
        <radialGradient id="glow">
          <stop offset="0" :stop-color="mat" stop-opacity=".5" />
          <stop offset="1" :stop-color="mat" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" :stop-color="css(colours.stops[0], 0.45)" />
          <stop offset="1" :stop-color="css(colours.stops[1], 0.95)" />
        </linearGradient>
        <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#6d4637" />
          <stop offset="1" stop-color="#4a2d27" />
        </linearGradient>
        <clipPath id="screen">
          <rect x="412" y="112" width="376" height="212" rx="4" />
        </clipPath>
      </defs>

      <!-- the wall, lit from the desk -->
      <ellipse cx="600" cy="400" rx="760" ry="330" fill="url(#glow)" />

      <path :d="wire" fill="none" stroke="#120a10" stroke-width="3" />
      <g v-for="(bulb, i) in bulbs" :key="i">
        <circle
          :cx="bulb.x"
          :cy="bulb.y"
          r="20"
          :fill="at(bulb.x)"
          opacity=".18"
        />
        <circle :cx="bulb.x" :cy="bulb.y" r="7.5" :fill="at(bulb.x)" />
      </g>

      <!-- the desk -->
      <rect x="-1200" y="398" width="3600" height="240" fill="url(#wood)" />
      <rect x="-1200" y="398" width="3600" height="4" fill="#a9705a" />
      <ellipse cx="600" cy="520" rx="640" ry="130" fill="url(#glow)" />

      <!-- the screen, wearing the same colours -->
      <path d="M560 336h80l10 66h-100z" fill="#17131a" />
      <path d="M600 336h40l10 66h-50z" fill="#0d0a0f" />
      <rect x="500" y="400" width="200" height="9" rx="4.5" fill="#241d27" />
      <rect x="400" y="100" width="400" height="238" rx="12" fill="#17131a" />
      <path
        d="M412 100h376a12 12 0 0 1 12 12H400a12 12 0 0 1 12-12z"
        fill="#332a37"
      />
      <g clip-path="url(#screen)">
        <rect x="412" y="112" width="376" height="212" fill="url(#sky)" />
        <circle cx="662" cy="222" r="42" :fill="css(colours.stops[2])" />
        <path
          d="M412 262q70-62 150-22t130-6 110 8v90H412z"
          :fill="css(colours.stops[0], 0.5)"
        />
        <path
          d="M412 296q90-46 190-12t190-20v70H412z"
          :fill="css(colours.stops[0], 0.26)"
        />
      </g>

      <!-- a mug and a plant, which are not in the group -->
      <ellipse cx="176" cy="482" rx="62" ry="10" fill="#2f1b18" opacity=".7" />
      <path
        d="M122 400h72v66a14 14 0 0 1-14 14h-44a14 14 0 0 1-14-14z"
        fill="#d8cdc4"
      />
      <path d="M122 400h26v80h-12a14 14 0 0 1-14-14z" fill="#9c8f8b" />
      <path
        d="M194 414h12a16 16 0 0 1 0 40h-12"
        fill="none"
        stroke="#d8cdc4"
        stroke-width="9"
      />
      <ellipse cx="158" cy="400" rx="36" ry="8" fill="#3a221c" />

      <ellipse cx="1052" cy="492" rx="76" ry="11" fill="#2f1b18" opacity=".7" />
      <g fill="#3f6b4c">
        <path d="M1040 410q-70-40-66-126 62 34 66 126z" />
        <path d="M1050 410q66-26 84-108-72 16-84 108z" />
      </g>
      <path d="M1044 412q-34-90 8-176 38 92-8 176z" fill="#5b8f63" />
      <path d="M1000 406h88l-11 84h-66z" fill="#b9694c" />
      <path d="M1056 406h32l-11 84h-32z" fill="#874634" />
      <rect x="994" y="398" width="100" height="16" rx="4" fill="#cd7c5c" />

      <!-- the mat: one light, so one colour -->
      <rect
        x="262"
        y="432"
        width="692"
        height="160"
        rx="16"
        fill="#130e14"
        :stroke="mat"
        stroke-width="5"
      />

      <!-- the keyboard: a light per key, so the whole picture -->
      <rect x="288" y="447" width="444" height="130" rx="10" fill="#2a232d" />
      <rect x="288" y="569" width="444" height="8" rx="4" fill="#0c080d" />
      <rect
        v-for="(key, i) in keys"
        :key="i"
        :x="key.x"
        :y="key.y"
        :width="key.w"
        height="20"
        rx="3.5"
        :fill="at(key.x + key.w / 2)"
      />

      <!-- the mouse -->
      <ellipse cx="842" cy="574" rx="44" ry="8" fill="#050305" />
      <path
        d="M800 500c0-34 16-50 42-50s42 16 42 50v26c0 32-16 48-42 48s-42-16-42-48z"
        fill="#332b36"
      />
      <path d="M842 450c26 0 42 16 42 50v26c0 32-16 48-42 48z" fill="#241d27" />
      <path d="M842 452v44" stroke="#0c080d" stroke-width="2" />
      <rect x="836" y="462" width="12" height="26" rx="6" :fill="at(842)" />
      <path
        d="M822 540q20 16 40 0"
        fill="none"
        :stroke="at(842)"
        stroke-width="6"
        stroke-linecap="round"
      />
    </svg>

    <form class="desk__controls" aria-label="Try an ambience" @submit.prevent>
      <fieldset>
        <legend>Colour</legend>
        <label v-for="(option, i) in COLOURS" :key="option.name" class="chip">
          <input v-model="chosen" type="radio" name="colour" :value="i" />
          <span>
            <i
              :style="{
                background: `linear-gradient(90deg, ${option.stops.map((s) => css(s)).join(', ')})`,
              }"
            />{{ option.name }}
          </span>
        </label>
      </fieldset>
      <fieldset>
        <legend>Motion</legend>
        <label v-for="option in MOTIONS" :key="option.value" class="chip">
          <input
            v-model="motion"
            type="radio"
            name="motion"
            :value="option.value"
          />
          <span>{{ option.label }}</span>
        </label>
      </fieldset>
      <fieldset>
        <legend><label for="brightness">Brightness</label></legend>
        <input
          id="brightness"
          v-model.number="brightness"
          type="range"
          min="20"
          max="100"
        />
      </fieldset>
    </form>
  </div>
</template>
