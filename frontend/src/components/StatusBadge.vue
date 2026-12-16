<script setup>
import { computed } from 'vue';

const props = defineProps({
  status: {
    type: String,
    required: true
  }
});

const tone = computed(() => {
  const status = props.status.toLowerCase();
  if (['active', 'occupied', 'paid', 'resolved', 'closed'].includes(status)) {
    return 'success';
  }
  if (['pending', 'draft', 'processing', 'open', 'assigned', 'in_progress'].includes(status)) {
    return 'warning';
  }
  if (['overdue', 'failed', 'cancelled', 'canceled', 'expired'].includes(status)) {
    return 'danger';
  }
  if (status === 'vacant') {
    return 'info';
  }
  return 'neutral';
});
</script>

<template>
  <span class="status-badge" :class="`status-badge--${tone}`">
    {{ status }}
  </span>
</template>
