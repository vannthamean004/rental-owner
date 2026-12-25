<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({
  modelValue: {
    type: [String, Number],
    default: ''
  },
  options: {
    type: Array,
    default: () => []
  },
  placeholder: {
    type: String,
    default: 'Select'
  },
  emptyMessage: {
    type: String,
    default: 'No options available'
  },
  label: {
    type: String,
    default: ''
  },
  disabled: {
    type: Boolean,
    default: false
  },
  id: {
    type: String,
    default: ''
  },
  dots: {
    type: Boolean,
    default: false
  },
  compact: {
    type: Boolean,
    default: false
  },
  prefix: {
    type: String,
    default: ''
  },
  searchable: {
    type: Boolean,
    default: false
  },
  searchPlaceholder: {
    type: String,
    default: 'Search...'
  },
  searchLabel: {
    type: String,
    default: 'Search options'
  }
});

const emit = defineEmits(['update:modelValue', 'change']);
const open = ref(false);
const root = ref(null);
const searchQuery = ref('');

const normalizedOptions = computed(() =>
  props.options.map((option) =>
    typeof option === 'object'
      ? option
      : { value: option, label: String(option) }
  )
);

const selectedOption = computed(() =>
  normalizedOptions.value.find((option) =>
    String(option.value) === String(props.modelValue)
  ) || null
);
const visibleOptions = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  if (!props.searchable || !query) return normalizedOptions.value;
  return normalizedOptions.value.filter((option) =>
    String(option.label).toLowerCase().includes(query)
  );
});

function choose(option) {
  if (props.disabled || option.disabled) return;
  emit('update:modelValue', option.value);
  emit('change', option.value);
  open.value = false;
  searchQuery.value = '';
}

function toggle() {
  if (props.disabled) return;
  open.value = !open.value;
  searchQuery.value = '';
  if (open.value && props.searchable) {
    nextTick(() => root.value?.querySelector('.styled-select__search-input')?.focus());
  }
}

function closeFromOutside(event) {
  if (root.value && !root.value.contains(event.target)) {
    open.value = false;
    searchQuery.value = '';
  }
}

function closeFromKeydown(event) {
  if (event.key === 'Escape') {
    open.value = false;
    searchQuery.value = '';
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', closeFromOutside);
  document.addEventListener('keydown', closeFromKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', closeFromOutside);
  document.removeEventListener('keydown', closeFromKeydown);
});
</script>

<template>
  <div
    ref="root"
    class="styled-select"
    :class="{ 'is-open': open, 'is-disabled': disabled, 'is-compact': compact }"
  >
    <button
      :id="id"
      type="button"
      class="styled-select__trigger"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-label="label || placeholder"
      :disabled="disabled"
      @click="toggle"
    >
      <span
        v-if="dots && selectedOption?.color"
        class="styled-select__dot"
        :style="{ backgroundColor: selectedOption.color }"
        aria-hidden="true"
      ></span>
      <slot name="selected" :option="selectedOption">
        <span :class="{ 'is-placeholder': !selectedOption }">
          {{ prefix }}{{ selectedOption?.label || placeholder }}
        </span>
      </slot>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m7 10 5 5 5-5" />
      </svg>
    </button>
    <div
      v-if="open"
      class="styled-select__menu"
      :class="{ 'is-searchable': searchable }"
    >
      <label v-if="searchable" class="styled-select__search">
        <span class="visually-hidden">{{ searchLabel }}</span>
        <input
          v-model="searchQuery"
          class="styled-select__search-input"
          type="search"
          :aria-label="searchLabel"
          :placeholder="searchPlaceholder"
        >
      </label>
      <div
        class="styled-select__options"
        role="listbox"
        :aria-label="label || placeholder"
      >
        <div
          v-if="!visibleOptions.length"
          class="styled-select__empty"
          role="option"
          aria-disabled="true"
        >
          {{ searchQuery ? 'No matching options' : emptyMessage }}
        </div>
        <button
          v-for="option in visibleOptions"
          :key="String(option.value)"
          type="button"
          role="option"
          class="styled-select__option"
          :class="{
            'is-selected':
              String(option.value) === String(modelValue),
            'is-disabled': option.disabled
          }"
          :disabled="option.disabled"
          :aria-selected="String(option.value) === String(modelValue)"
          @click="choose(option)"
        >
          <span
            v-if="dots && option.color"
            class="styled-select__dot"
            :style="{ backgroundColor: option.color }"
            aria-hidden="true"
          ></span>
          <slot
            name="option"
            :option="option"
            :selected="String(option.value) === String(modelValue)"
          >
            <span>{{ option.label }}</span>
          </slot>
          <svg
            v-if="String(option.value) === String(modelValue)"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="m5 12 4 4 10-10" />
          </svg>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.styled-select {
  position: relative;
  width: 100%;
  min-width: 0;
}

.styled-select.is-compact {
  min-width: 118px;
}

.styled-select__trigger,
.styled-select__option {
  border: 0;
  background: #fff;
  color: #30394a;
  font-family: inherit;
  cursor: pointer;
}

.styled-select__trigger {
  display: flex;
  width: 100%;
  min-height: 38px;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.6rem 0.7rem;
  border: 1px solid #cfd5df;
  border-radius: 7px;
  font-size: 0.78rem;
  text-align: left;
}

.styled-select.is-open .styled-select__trigger,
.styled-select__trigger:focus-visible {
  border-color: #7256df;
  box-shadow: 0 0 0 3px rgba(114, 86, 223, 0.11);
  outline: 0;
}

.styled-select.is-disabled .styled-select__trigger {
  background: #f3f5f8;
  color: #8b94a3;
  cursor: not-allowed;
}

.styled-select__trigger .is-placeholder {
  color: #8b94a3;
}

.styled-select__dot {
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border-radius: 50%;
  box-shadow: 0 0 0 2px #fff;
}

.styled-select__trigger > svg {
  width: 14px;
  height: 14px;
  flex: 0 0 14px;
  fill: none;
  stroke: #667185;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
  transition: transform 0.16s ease;
}

.styled-select.is-open .styled-select__trigger > svg {
  transform: rotate(180deg);
}

.styled-select__menu {
  position: absolute;
  z-index: 80;
  top: calc(100% + 6px);
  right: 0;
  left: 0;
  max-height: 220px;
  overflow-y: auto;
  padding: 0.35rem;
  border: 1px solid #e2e5ec;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 14px 34px rgba(55, 64, 85, 0.18);
}

.styled-select__menu.is-searchable {
  overflow: hidden;
}

.styled-select__search {
  display: block;
  padding: 0.25rem 0.3rem 0.4rem;
}

.styled-select__search-input {
  width: 100%;
  min-height: 34px;
  padding: 0.4rem 0.55rem;
  border: 1px solid #dce1e9;
  border-radius: 7px;
  outline: 0;
  color: #30394a;
  font: inherit;
  font-size: 0.76rem;
}

.styled-select__search-input:focus {
  border-color: #7256df;
  box-shadow: 0 0 0 2px rgba(114, 86, 223, 0.1);
}

.styled-select__options {
  max-height: 220px;
  overflow-y: auto;
}

.styled-select__menu.is-searchable .styled-select__options {
  max-height: 175px;
}

.styled-select__option {
  display: flex;
  width: 100%;
  min-height: 40px;
  align-items: center;
  justify-content: flex-start;
  gap: 0.75rem;
  padding: 0.55rem 0.65rem;
  border-radius: 7px;
  font-size: 0.78rem;
  text-align: left;
}

.styled-select__empty {
  padding: 0.65rem;
  color: #858da0;
  font-size: 0.78rem;
  text-align: left;
}

.styled-select__option:hover,
.styled-select__option.is-selected {
  background: #f6f7fb;
}

.styled-select__option.is-disabled {
  color: #a1a8b3;
  cursor: not-allowed;
  opacity: 0.72;
}

.styled-select__option > svg {
  width: 15px;
  height: 15px;
  margin-left: auto;
  flex: 0 0 15px;
  fill: none;
  stroke: #7256df;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2.2;
}
</style>
