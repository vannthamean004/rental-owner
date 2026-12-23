<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({
  modelValue: {
    type: String,
    default: ''
  },
  id: {
    type: String,
    required: true
  },
  label: {
    type: String,
    required: true
  },
  placeholder: {
    type: String,
    default: 'Select date'
  }
});

const emit = defineEmits(['update:modelValue']);
const root = ref(null);
const isOpen = ref(false);

function parseDate(value) {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : null;
}

function toDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

const today = new Date();
const visibleMonth = ref(
  startOfMonth(parseDate(props.modelValue) || today)
);
const selectedDate = computed(() => parseDate(props.modelValue));
const formattedValue = computed(() => {
  if (!selectedDate.value) return '';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(selectedDate.value);
});
const monthLabel = computed(() =>
  new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric'
  }).format(visibleMonth.value)
);
const monthValue = computed(() => {
  const year = visibleMonth.value.getFullYear();
  const month = String(visibleMonth.value.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
});
const currentDateString = computed(() => toDateString(today));
const weekdays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const calendarWeeks = computed(() => {
  const firstDay = startOfMonth(visibleMonth.value);
  const offset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(
    firstDay.getFullYear(),
    firstDay.getMonth(),
    firstDay.getDate() - offset
  );
  const days = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + index
    );
    return {
      date,
      value: toDateString(date),
      inVisibleMonth: date.getMonth() === visibleMonth.value.getMonth(),
      isSelected: toDateString(date) === props.modelValue,
      isToday: toDateString(date) === currentDateString.value,
      label: new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric'
      }).format(date)
    };
  });
  return Array.from({ length: 6 }, (_, index) =>
    days.slice(index * 7, index * 7 + 7)
  );
});

function focusDate(value) {
  root.value?.querySelector(`[data-date="${value}"]`)?.focus();
}

function openPicker() {
  if (isOpen.value) {
    isOpen.value = false;
    return;
  }
  visibleMonth.value = startOfMonth(selectedDate.value || today);
  isOpen.value = true;
  nextTick(() => focusDate(props.modelValue || currentDateString.value));
}

function closePicker(restoreFocus = false) {
  isOpen.value = false;
  if (restoreFocus) {
    nextTick(() => root.value?.querySelector('.date-picker__trigger')?.focus());
  }
}

function moveMonth(offset) {
  visibleMonth.value = new Date(
    visibleMonth.value.getFullYear(),
    visibleMonth.value.getMonth() + offset,
    1
  );
}

function chooseDate(value) {
  emit('update:modelValue', value);
  closePicker(true);
}

function clearDate() {
  emit('update:modelValue', '');
  closePicker(true);
}

function handleDayKeydown(event, day) {
  const offsets = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7
  };
  if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault();
    const weekdayOffset = (day.date.getDay() + 6) % 7;
    const offset = event.key === 'Home'
      ? -weekdayOffset
      : 6 - weekdayOffset;
    const targetDate = new Date(
      day.date.getFullYear(),
      day.date.getMonth(),
      day.date.getDate() + offset
    );
    moveToDate(targetDate);
    return;
  }
  const offset = offsets[event.key];
  if (!offset) return;
  event.preventDefault();
  moveToDate(new Date(
    day.date.getFullYear(),
    day.date.getMonth(),
    day.date.getDate() + offset
  ));
}

function moveToDate(date) {
  if (date.getMonth() !== visibleMonth.value.getMonth()) {
    visibleMonth.value = startOfMonth(date);
  }
  nextTick(() => focusDate(toDateString(date)));
}

function closeFromOutside(event) {
  if (root.value && !root.value.contains(event.target)) {
    isOpen.value = false;
  }
}

watch(
  () => props.modelValue,
  (value) => {
    const date = parseDate(value);
    if (date) visibleMonth.value = startOfMonth(date);
  }
);

onMounted(() => {
  document.addEventListener('pointerdown', closeFromOutside);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', closeFromOutside);
});
</script>

<template>
  <div
    ref="root"
    class="date-picker"
    @keydown.esc.stop.prevent="closePicker(true)"
  >
    <button
      :id="id"
      type="button"
      class="date-picker__trigger"
      :aria-label="`${label}: ${formattedValue || placeholder}`"
      aria-haspopup="dialog"
      :aria-expanded="isOpen"
      @click="openPicker"
    >
      <span :class="{ 'is-placeholder': !formattedValue }">
        {{ formattedValue || placeholder }}
      </span>
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3.5" y="5" width="17" height="16" rx="2" />
        <path d="M7.5 3v4m9-4v4M3.5 9.5h17" />
      </svg>
    </button>

    <section
      v-if="isOpen"
      class="date-picker__popover"
      role="dialog"
      :aria-label="`Choose ${label.toLowerCase()}`"
    >
      <header class="date-picker__header">
        <div class="date-picker__month-label">
          <strong>{{ monthLabel }}</strong>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m7 10 5 5 5-5" />
          </svg>
        </div>
        <div class="date-picker__month-navigation">
          <button
            type="button"
            class="date-picker__month-button"
            aria-label="Previous month"
            @click="moveMonth(-1)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <button
            type="button"
            class="date-picker__month-button"
            aria-label="Next month"
            @click="moveMonth(1)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </div>
      </header>

      <div class="date-picker__weekdays" aria-hidden="true">
        <span v-for="weekday in weekdays" :key="weekday">{{ weekday }}</span>
      </div>
      <div
        class="date-picker__grid"
        role="grid"
        :aria-label="monthLabel"
        :data-calendar-month="monthValue"
      >
        <div
          v-for="(week, weekIndex) in calendarWeeks"
          :key="weekIndex"
          class="date-picker__week"
          role="row"
        >
          <div
            v-for="day in week"
            :key="day.value"
            class="date-picker__cell"
            role="gridcell"
            :aria-selected="day.isSelected"
          >
            <button
              type="button"
              class="date-picker__day"
              :class="{
                'is-outside-month': !day.inVisibleMonth,
                'is-selected': day.isSelected,
                'is-today': day.isToday
              }"
              :aria-label="day.label"
              :aria-pressed="day.isSelected"
              :tabindex="
                day.isSelected || (!selectedDate && day.isToday) ? 0 : -1
              "
              :data-date="day.value"
              @click="chooseDate(day.value)"
              @keydown="handleDayKeydown($event, day)"
            >
              {{ day.date.getDate() }}
            </button>
          </div>
        </div>
      </div>

      <footer class="date-picker__footer">
        <button type="button" @click="clearDate">Clear</button>
        <button type="button" @click="chooseDate(currentDateString)">Today</button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.date-picker {
  position: relative;
  width: 100%;
}

.date-picker__trigger {
  display: flex;
  width: 100%;
  min-height: 48px;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 0.8rem;
  border: 1px solid #dce1e9;
  border-radius: 8px;
  background: #fff;
  color: #252e43;
  font: inherit;
  font-size: 0.85rem;
  text-align: left;
  cursor: pointer;
}

.date-picker__trigger:hover,
.date-picker__trigger:focus-visible,
.date-picker__trigger[aria-expanded="true"] {
  border-color: #7256df;
  box-shadow: 0 0 0 3px rgba(114, 86, 223, 0.11);
  outline: 0;
}

.date-picker__trigger .is-placeholder {
  color: #8992a3;
}

.date-picker__trigger > svg {
  width: 19px;
  height: 19px;
  flex: 0 0 19px;
  stroke: #778198;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.date-picker__popover {
  position: absolute;
  z-index: 80;
  top: calc(100% + 8px);
  right: 0;
  width: min(440px, calc(100vw - 24px));
  padding: 1rem 1rem 0;
  border: 1px solid #e2e5ec;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 14px 34px rgba(55, 64, 85, 0.18);
}

.date-picker__header,
.date-picker__month-navigation,
.date-picker__month-label {
  display: flex;
  align-items: center;
}

.date-picker__header {
  justify-content: space-between;
  margin-bottom: 0.85rem;
}

.date-picker__month-label {
  gap: 0.35rem;
  color: #20283a;
  font-size: 0.93rem;
}

.date-picker__month-label > svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: #667185;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}

.date-picker__month-navigation {
  gap: 0.4rem;
}

.date-picker__month-button {
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  border: 1px solid #dce1e9;
  border-radius: 7px;
  background: #fff;
  color: #667185;
  cursor: pointer;
}

.date-picker__month-button:hover {
  background: #f6f7fb;
}

.date-picker__month-button svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

.date-picker__weekdays,
.date-picker__week {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  justify-items: center;
}

.date-picker__weekdays {
  margin-bottom: 0.25rem;
  color: #687286;
  font-size: 0.78rem;
}

.date-picker__week {
  min-height: 40px;
  align-items: center;
}

.date-picker__cell {
  display: grid;
  width: 100%;
  place-items: center;
}

.date-picker__day {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #20283a;
  font: inherit;
  font-size: 0.82rem;
  cursor: pointer;
}

.date-picker__day:hover {
  background: #f3f0ff;
}

.date-picker__day.is-outside-month {
  color: #9aa2b0;
}

.date-picker__day.is-today:not(.is-selected) {
  box-shadow: inset 0 0 0 1px #7256df;
}

.date-picker__day.is-selected {
  background: #5b45d6;
  color: #fff;
  font-weight: 700;
}

.date-picker__day:focus-visible {
  outline: 2px solid #7256df;
  outline-offset: 2px;
}

.date-picker__footer {
  display: flex;
  justify-content: space-between;
  margin: 0 -1rem;
  padding: 0.7rem 1rem;
  border-top: 1px solid #e6e9ef;
}

.date-picker__footer button {
  padding: 0.2rem 0;
  border: 0;
  background: transparent;
  color: #5b45b8;
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}

.date-picker__footer button:first-child {
  color: #687286;
}

@media (max-width: 480px) {
  .date-picker__popover {
    right: auto;
    left: 0;
  }
}
</style>
