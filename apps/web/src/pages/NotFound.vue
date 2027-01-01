<script setup lang="ts">
import { usePageTitle } from "../lib/title.ts";
usePageTitle(() => ["404"]);
</script>

<template>
  <section class="py-10 text-center">
    <h1 class="mono">404</h1>
    <RouterLink to="/">← zugx</RouterLink>
  </section>
</template>
