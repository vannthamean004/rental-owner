<script setup>
defineProps({
  eyebrow: {
    type: String,
    default: 'WORKSPACE'
  },
  title: {
    type: String,
    required: true
  },
  description: {
    type: String,
    required: true
  }
});
</script>

<template>
  <header class="page-heading">
    <p class="page-heading__eyebrow">{{ eyebrow }}</p>
    <h1 class="page-heading__title">{{ title }}</h1>
    <p class="page-heading__description">{{ description }}</p>
  </header>
</template>
