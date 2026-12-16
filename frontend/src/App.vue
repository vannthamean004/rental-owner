<template>
  <RouterView v-slot="{ Component, route }">
    <WorkspaceLayout v-if="route.meta.requiresAuth">
      <component :is="Component" />
    </WorkspaceLayout>
    <component :is="Component" v-else />
  </RouterView>
</template>

<script setup>
import { RouterView } from 'vue-router';
import WorkspaceLayout from './components/WorkspaceLayout.vue';
</script>
