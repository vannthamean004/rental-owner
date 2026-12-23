<script setup>
defineProps({
  currency: {
    type: String,
    required: true
  }
});
</script>

<template>
  <svg
    v-if="currency === 'KHR'"
    class="currency-flag"
    viewBox="0 0 24 16"
    role="img"
    aria-label="Cambodia flag"
  >
    <rect width="24" height="3.5" fill="#032ea1" />
    <rect y="3.5" width="24" height="9" fill="#e00025" />
    <rect y="12.5" width="24" height="3.5" fill="#032ea1" />
    <path
      d="M8.2 10.1h7.6l-.8-1.2v-1h-1.2L12 5.2l-1.8 2.7H9v1l-.8 1.2Zm1.1 1.1v.8h5.4v-.8M7.4 12.8h9.2"
      fill="#fff"
    />
  </svg>
  <svg
    v-else
    class="currency-flag"
    viewBox="0 0 24 16"
    role="img"
    aria-label="United States flag"
  >
    <rect width="24" height="16" fill="#fff" />
    <path
      fill="#b22234"
      d="M0 0h24v1.23H0zm0 2.46h24v1.23H0zm0 2.46h24v1.23H0zm0 2.46h24v1.23H0zm0 2.46h24v1.23H0zm0 2.46h24v1.23H0zm0 2.46h24V16H0z"
    />
    <rect width="10.4" height="8.62" fill="#3c3b6e" />
    <path
      fill="#fff"
      d="M1 1h.65v.65H1zm2 0h.65v.65H3zm2 0h.65v.65H5zm2 0h.65v.65H7zm-5 1.7h.65v.65H2zm2 0h.65v.65H4zm2 0h.65v.65H6zm2 0h.65v.65H8zM1 4.4h.65v.65H1zm2 0h.65v.65H3zm2 0h.65v.65H5zm2 0h.65v.65H7zM2 6.1h.65v.65H2zm2 0h.65v.65H4zm2 0h.65v.65H6zm2 0h.65v.65H8z"
    />
  </svg>
</template>

<style scoped>
.currency-flag {
  display: block;
  width: 30px;
  height: 20px;
  flex: 0 0 30px;
  overflow: hidden;
  border-radius: 3px;
  box-shadow: 0 0 0 1px rgba(32, 40, 58, 0.12);
}
</style>
