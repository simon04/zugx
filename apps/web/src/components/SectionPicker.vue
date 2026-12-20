<script setup lang="ts">
// Section of a line or corridor: first and last station (pickers in display order), swap of the
// direction and back to the whole route. The pages keep the section in their URL and decide what
// a section means (Bildfahrplan: corridor stations; VzG-Grafik: km range of the track).
defineProps<{
  /** all stations in display order */
  stations: { id: string; name: string }[];
  /** first and last station as shown */
  first?: string;
  last?: string;
  /** a section or direction other than the whole route is set (shows the reset button) */
  modified?: boolean;
}>();
defineEmits<{ section: [first: string, last: string]; swap: []; reset: [] }>();
</script>

<template>
  <span class="inline-flex flex-wrap items-center gap-1 text-xs">
    <label class="flex items-center gap-1">
      {{ $t("search.from") }}
      <select
        class="input max-w-56 text-xs"
        :value="first"
        @change="$emit('section', ($event.target as HTMLSelectElement).value, last!)"
      >
        <option v-for="st in stations" :key="st.id" :value="st.id">{{ st.name }}</option>
      </select>
    </label>
    <button class="btn" v-tip="$t('bf.swap')" :aria-label="$t('bf.swap')" @click="$emit('swap')">
      ⇄
    </button>
    <label class="flex items-center gap-1">
      {{ $t("search.to") }}
      <select
        class="input max-w-56 text-xs"
        :value="last"
        @change="$emit('section', first!, ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="st in stations" :key="st.id" :value="st.id">{{ st.name }}</option>
      </select>
    </label>
    <button v-if="modified" class="btn" @click="$emit('reset')">{{ $t("bf.fullRoute") }}</button>
    <slot />
  </span>
</template>
