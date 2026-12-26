<script setup lang="ts">
import { withBase } from 'vitepress';

defineProps<{ name: string; alt: string; eager?: boolean }>();
</script>

<template>
  <figure class="shot">
    <a :href="withBase(`/screenshots/${name}.jpg`)" target="_blank">
      <img
        :src="withBase(`/screenshots/${name}.jpg`)"
        :alt="alt"
        width="1920"
        height="1200"
        :loading="eager ? 'eager' : 'lazy'"
      />
    </a>
    <figcaption v-if="$slots.default"><slot /></figcaption>
  </figure>
</template>
