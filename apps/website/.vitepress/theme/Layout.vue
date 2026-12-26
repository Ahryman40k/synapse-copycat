<script setup lang="ts">
import { useData, useRoute, withBase } from 'vitepress';

const { page, frontmatter } = useData();
const route = useRoute();
const REPOSITORY = 'https://github.com/Ahryman40k/synapse-copycat';
const LINKS = [
  { text: 'Features', path: '/features' },
  { text: 'Screenshots', path: '/gallery' },
  { text: 'Devices', path: '/devices' },
  { text: 'Download', path: '/download' },
];
const here = (path: string) =>
  route.path.replace(/\.html$/, '') === withBase(path) ? 'page' : undefined;
</script>

<template>
  <a class="skip" href="#content">Skip to content</a>
  <header class="top">
    <a class="top__home" :href="withBase('/')">
      <img
        :src="withBase('/mark.svg')"
        alt=""
        width="30"
        height="30"
      />Moodlight
    </a>
    <nav aria-label="Main">
      <a
        v-for="link in LINKS"
        :key="link.path"
        :href="withBase(link.path)"
        :aria-current="here(link.path)"
        >{{ link.text }}</a
      >
      <!-- Another site under the same address: a real navigation, not a route. -->
      <a :href="withBase('/docs/')" target="_self">Docs</a>
    </nav>
  </header>

  <main id="content">
    <article v-if="page.isNotFound" class="page">
      <h1>Nothing is lit here</h1>
      <p>
        This page does not exist. <a :href="withBase('/')">Back to the start</a>
      </p>
    </article>
    <Content v-else-if="frontmatter.home" />
    <article v-else class="page"><Content /></article>
  </main>

  <footer class="foot">
    <p>
      Moodlight is free software under the MIT licence.
      <a :href="REPOSITORY">Source on GitHub</a>
      <a :href="`${REPOSITORY}/issues`">Report a problem</a>
    </p>
    <p class="foot__legal">
      Moodlight is an independent project. It is not affiliated with, endorsed
      by or supported by Razer Inc. or Ledworks (Twinkly). Razer, Chroma and
      Synapse are trademarks of Razer Inc. Linux® is the registered trademark of
      Linus Torvalds in the U.S. and other countries.
    </p>
  </footer>
</template>
