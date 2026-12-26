<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { getCurrentOwner } from '../services/auth-api.js';
import { getDashboard } from '../services/report-api.js';
import { listChatConversations } from '../services/chat-api.js';

const owner = ref(null);
const errorMessage = ref('');
const dashboard = ref(null);
const unreadMessageCount = ref(null);
const isLoadingSummary = ref(true);
const summaryError = ref('');
let summaryRefreshTimer = null;

const dashboardLinks = [
  {
    title: 'Properties',
    description: 'Manage your rental properties and locations.',
    to: '/properties',
    color: 'violet',
    icon: 'M3 21h18M5 21V7l7-4 7 4v14M9 10h1m4 0h1m-6 4h1m4 0h1M10 21v-4h4v4'
  },
  {
    title: 'Buildings',
    description: 'Organize buildings under each property.',
    to: '/buildings',
    color: 'blue',
    icon: 'M4 21V4h10v17M14 11h6v10M8 8h2m-2 4h2m-2 4h2m9-2h1m-1 4h1M2 21h20'
  },
  {
    title: 'Rooms',
    description: 'Track room numbers, rent, and availability.',
    to: '/units',
    color: 'cyan',
    icon: 'M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16M3 21h18M9 21v-5h6v5M9 8h.01M15 8h.01M9 12h.01M15 12h.01'
  },
  {
    title: 'Tenants',
    description: 'Manage tenants, leases, and link their Telegram accounts.',
    to: '/tenants',
    color: 'green',
    icon: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m12-13a4 4 0 1 1-8 0 4 4 0 0 1 8 0m2 5a4 4 0 0 1 4 4v2'
  },
  {
    title: 'Leases',
    description: 'Track tenancy terms, rent, and contract status.',
    to: '/leases',
    color: 'blue',
    icon: 'M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 0v5h5M9 13h6m-6 4h6'
  },
  {
    title: 'Billing periods',
    description: 'Set billing cycles and upcoming due dates.',
    to: '/billing-periods',
    color: 'cyan',
    icon: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 4h.01M12 14h.01M16 14h.01'
  },
  {
    title: 'Meter readings',
    description: 'Record water and electricity usage.',
    to: '/meter-readings',
    color: 'green',
    icon: 'M4 19a8 8 0 1 1 16 0M12 11l4 4m-4-4v.01M4 21h16'
  },
  {
    title: 'Invoices',
    description: 'Create rent and utility invoices in USD or KHR.',
    to: '/invoices',
    color: 'violet',
    icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6m-6 4h3'
  },
  {
    title: 'Payments',
    description: 'Review payment requests, receipts, and status.',
    to: '/payments',
    color: 'amber',
    icon: 'M3 6h18v12H3zM3 10h18m-14 4h4'
  },
  {
    title: 'Maintenance',
    description: 'Review tenant requests and track resolutions.',
    to: '/maintenance',
    color: 'orange',
    icon: 'm14.7 6.3 3-3a5 5 0 0 0-6.7 6.7l-7.5 7.5a2.1 2.1 0 0 0 3 3l7.5-7.5a5 5 0 0 0 6.7-6.7l-3 3z'
  },
  {
    title: 'Reports & insights',
    description: 'See occupancy, invoices, and rental income.',
    to: '/reports',
    color: 'rose',
    icon: 'M4 19V5m0 14h17M8 16v-4m5 4V8m5 8v-7'
  },
  {
    title: 'General Chat',
    description: 'View tenant messages, alerts, and communications.',
    to: '/messages',
    color: 'violet',
    icon: 'M4 5h16v11H8l-4 4V5Zm4 4h8m-8 4h5'
  }
];

function formatCurrencyAmount(amount, currency) {
  const value = Number(amount) || 0;
  if (currency === 'USD') {
    return `$${(value / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }
  if (currency === 'KHR') {
    return `KHR ${value.toLocaleString('en-US')}៛`;
  }
  return `${currency} ${value.toLocaleString('en-US')}`;
}

function monthlyIncomeValue() {
  if (!dashboard.value) return isLoadingSummary.value ? 'Loading...' : '—';
  if (!Array.isArray(dashboard.value.monthlyIncome)) return 'Unavailable';

  const income = dashboard.value.monthlyIncome;
  if (!income.length) return 'No payments';
  if (income.some((item) => !item.currency)) return 'Currency needed';
  if (income.length > 1) return 'Multiple currencies';
  return formatCurrencyAmount(income[0].totalAmount, income[0].currency);
}

function monthlyIncomeDetail() {
  if (!dashboard.value) {
    return isLoadingSummary.value
      ? 'Loading this month...'
      : 'Income data unavailable';
  }
  if (!Array.isArray(dashboard.value.monthlyIncome)) {
    return 'Income data unavailable';
  }
  if (!dashboard.value.monthlyIncome.length) {
    return 'No confirmed payments this month';
  }
  return dashboard.value.monthlyIncome.map((item) => (
    item.currency
      ? `${formatCurrencyAmount(item.totalAmount, item.currency)} · ${item.paymentCount} payments`
      : `${item.paymentCount} payments need a currency`
  )).join(' · ');
}

const summaryCards = computed(() => {
  const units = dashboard.value?.units;
  const invoices = dashboard.value?.invoices;
  const totalUnits = units
    ? units.occupied + units.vacant + units.inactive
    : null;
  const pendingInvoices = invoices?.pending ?? null;
  const overdueInvoices = invoices?.overdue ?? null;
  const unpaidInvoices =
    pendingInvoices === null || overdueInvoices === null
      ? null
      : pendingInvoices + overdueInvoices;
  const unavailable = isLoadingSummary.value ? 'Loading...' : '—';

  return [
    {
      title: 'Total Rooms',
      value: totalUnits === null
        ? unavailable
        : `${totalUnits} ${totalUnits === 1 ? 'Room' : 'Rooms'}`,
      detail: units
        ? `${units.vacant} vacant ${units.vacant === 1 ? 'room' : 'rooms'}`
        : 'Room data unavailable',
      color: 'blue',
      icon: 'M4 20V4h16v16M4 9h16M9 4v5m6-5v5M9 13h.01M15 13h.01M9 17h.01M15 17h.01'
    },
    {
      title: 'Monthly Income',
      value: monthlyIncomeValue(),
      detail: monthlyIncomeDetail(),
      color: 'green',
      icon: 'M12 3v18m5-14.5c0-1.4-1.4-2.5-5-2.5s-5 1.1-5 2.5 1.5 2.5 5 3.5 5 2 5 3.5-1.4 2.5-5 2.5-5-1.1-5-2.5'
    },
    {
      title: 'Unpaid Invoices',
      value: unpaidInvoices === null ? unavailable : `${unpaidInvoices} Total`,
      detail: invoices
        ? `${pendingInvoices} pending · ${overdueInvoices} overdue`
        : 'Invoice data unavailable',
      color: 'rose',
      icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6m-6 4h3'
    },
    {
      title: 'Unread Messages',
      value: unreadMessageCount.value === null
        ? unavailable
        : `${unreadMessageCount.value} New`,
      detail: 'Unread tenant messages',
      color: 'violet',
      icon: 'M4 5h16v11H8l-4 4V5Zm4 4h8m-8 4h5'
    }
  ];
});

async function loadSummary() {
  const errors = [];
  const [dashboardResult, conversationsResult] = await Promise.allSettled([
    getDashboard(),
    listChatConversations()
  ]);

  if (dashboardResult.status === 'fulfilled') {
    dashboard.value = dashboardResult.value;
  } else {
    errors.push(dashboardResult.reason.message || 'Unable to load dashboard metrics');
  }

  if (conversationsResult.status === 'fulfilled') {
    unreadMessageCount.value = conversationsResult.value.reduce(
      (total, conversation) => total + Number(conversation.unreadCount || 0),
      0
    );
  } else {
    errors.push(conversationsResult.reason.message || 'Unable to load unread messages');
  }

  summaryError.value = errors.join(' ');
  isLoadingSummary.value = false;
}

getCurrentOwner()
  .then((data) => {
    owner.value = data.owner;
  })
  .catch((error) => {
    errorMessage.value = error.message || 'Unable to load dashboard';
  });

onMounted(() => {
  void loadSummary();
  summaryRefreshTimer = window.setInterval(
    () => void loadSummary(),
    5000
  );
});

onUnmounted(() => {
  if (summaryRefreshTimer) {
    window.clearInterval(summaryRefreshTimer);
    summaryRefreshTimer = null;
  }
});
</script>

<template>
  <main class="owner-content">
      <section class="welcome-panel" aria-labelledby="dashboard-title">
        <div class="welcome-panel__copy">
          <p class="eyebrow">YOUR RENTAL WORKSPACE</p>
          <h1 id="dashboard-title">Owner dashboard</h1>
          <p v-if="owner" class="welcome-panel__greeting">
            Welcome, {{ owner.name }}.
          </p>
          <p v-else class="welcome-panel__greeting">
            Manage your rental portfolio in one place.
          </p>
        </div>
        <div class="welcome-panel__art" aria-hidden="true">
          <span class="welcome-panel__sun"></span>
          <svg viewBox="0 0 180 150" fill="none">
            <path d="M18 127h145M35 127V55l48-31 48 31v72" />
            <path d="M58 127V91h49v36M53 67h13m34 0h13M53 82h13m34 0h13" />
            <path d="m27 55 56-37 56 37M75 41h17" />
          </svg>
        </div>
      </section>

      <p v-if="errorMessage" class="alert alert-danger owner-error" role="alert">
        {{ errorMessage }}
      </p>

      <p v-if="summaryError" class="alert alert-warning owner-error" role="alert">
        {{ summaryError }}
      </p>

      <section class="dashboard-summary" aria-label="Portfolio summary">
        <article
          v-for="item in summaryCards"
          :key="item.title"
          class="dashboard-summary__card"
        >
          <span
            class="dashboard-summary__icon"
            :class="`is-${item.color}`"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" fill="none">
              <path :d="item.icon" />
            </svg>
          </span>
          <span class="dashboard-summary__content">
            <span class="dashboard-summary__title">{{ item.title }}</span>
            <strong class="dashboard-summary__value">{{ item.value }}</strong>
            <small class="dashboard-summary__detail">{{ item.detail }}</small>
          </span>
        </article>
      </section>

      <div class="section-heading">
        <div>
          <p class="eyebrow">QUICK ACCESS</p>
          <h2>Manage your portfolio</h2>
        </div>
        <p>Choose an area to view and manage.</p>
      </div>

      <div class="dashboard-grid">
        <RouterLink
          v-for="item in dashboardLinks"
          :key="item.title"
          class="dashboard-card"
          :to="item.to"
        >
          <span class="dashboard-card__icon" :class="`is-${item.color}`" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path :d="item.icon" />
            </svg>
          </span>
          <span class="dashboard-card__content">
            <strong>{{ item.title }}</strong>
            <span>{{ item.description }}</span>
          </span>
          <span class="dashboard-card__arrow" aria-hidden="true">→</span>
        </RouterLink>
      </div>
  </main>
</template>

<style scoped>
.owner-shell {
  min-height: 100vh;
  color: #172033;
  background:
    radial-gradient(ellipse at 92% 4%, rgba(216, 226, 255, 0.48), transparent 30rem),
    #f5f7fb;
}

.owner-topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  border-bottom: 1px solid #e8ecf3;
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(16px);
}

.owner-topbar__inner {
  display: flex;
  align-items: center;
  gap: 2rem;
  max-width: 1320px;
  min-height: 76px;
  margin: 0 auto;
  padding: 0 2rem;
}

.owner-brand {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 0.75rem;
  color: #172033;
  text-decoration: none;
}

.owner-brand__mark {
  display: grid;
  width: 42px;
  height: 42px;
  place-items: center;
  border-radius: 14px;
  background: linear-gradient(145deg, #5b65ed, #7778f5);
  box-shadow: 0 8px 18px rgba(91, 101, 237, 0.23);
}

.owner-brand__mark svg {
  width: 24px;
  stroke: #fff;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.owner-brand__copy {
  display: grid;
  gap: 0.1rem;
}

.owner-brand__copy strong {
  font-size: 0.98rem;
  letter-spacing: -0.02em;
}

.owner-brand__copy small {
  color: #8a93a5;
  font-size: 0.61rem;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.owner-navigation {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-right: auto;
}

.owner-navigation a {
  padding: 0.6rem 0.8rem;
  border-radius: 10px;
  color: #667085;
  font-size: 0.91rem;
  font-weight: 600;
  text-decoration: none;
  transition: color 160ms ease, background 160ms ease;
}

.owner-navigation a:hover,
.owner-navigation a.router-link-active {
  color: #4f46d8;
  background: #f0efff;
}

.owner-account {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.owner-account__avatar {
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  border: 1px solid #e4e6f5;
  border-radius: 50%;
  color: #514bd4;
  background: #f0efff;
  font-size: 0.88rem;
  font-weight: 700;
}

.owner-account__name {
  max-width: 150px;
  overflow: hidden;
  color: #4b5565;
  font-size: 0.88rem;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.owner-logout {
  margin-left: 0.35rem;
  padding: 0.48rem 0.8rem;
  border-color: #e2e6ef !important;
  border-radius: 10px;
  color: #4b5565 !important;
  font-weight: 600;
}

.owner-logout:hover {
  border-color: #d7d9f7 !important;
  color: #4f46d8 !important;
  background: #f0efff !important;
}

.owner-content {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: 2rem clamp(1.4rem, 3vw, 2.8rem) 3.5rem;
}

.welcome-panel {
  position: relative;
  display: flex;
  min-height: 232px;
  align-items: center;
  justify-content: space-between;
  overflow: hidden;
  padding: 2.5rem 3rem;
  border-radius: 24px;
  color: #fff;
  background: linear-gradient(115deg, #252b66 0%, #4546a4 56%, #625fe0 100%);
  box-shadow: 0 18px 40px rgba(49, 54, 133, 0.16);
}

.welcome-panel::after {
  position: absolute;
  top: -110px;
  right: 130px;
  width: 270px;
  height: 270px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 50%;
  content: '';
}

.welcome-panel__copy {
  position: relative;
  z-index: 1;
}

.eyebrow {
  margin: 0 0 0.65rem;
  color: #9299ac;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.14em;
}

.welcome-panel .eyebrow {
  color: #c5c6ff;
}

.welcome-panel h1 {
  margin: 0;
  font-size: clamp(1.8rem, 3vw, 2.4rem);
  font-weight: 700;
  letter-spacing: -0.045em;
}

.welcome-panel__greeting {
  margin: 0.65rem 0 0;
  color: rgba(255, 255, 255, 0.77);
  font-size: 1rem;
}

.welcome-panel__art {
  position: relative;
  display: grid;
  width: 220px;
  height: 175px;
  flex: 0 0 auto;
  place-items: center;
}

.welcome-panel__sun {
  position: absolute;
  top: 6px;
  right: 26px;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  background: rgba(198, 202, 255, 0.16);
}

.welcome-panel__art svg {
  position: relative;
  width: 190px;
  stroke: rgba(255, 255, 255, 0.8);
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

.dashboard-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.8rem;
  margin-top: 1.1rem;
}

.dashboard-summary__card {
  display: flex;
  min-width: 0;
  min-height: 100px;
  align-items: center;
  gap: 0.75rem;
  padding: 0.8rem;
  border: 1px solid #e8ebf2;
  border-radius: 15px;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 4px 12px rgba(31, 41, 65, 0.025);
}

.dashboard-summary__icon {
  display: grid;
  width: 40px;
  height: 40px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 50%;
}

.dashboard-summary__icon svg {
  width: 19px;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.dashboard-summary__content {
  display: grid;
  min-width: 0;
  gap: 0.12rem;
}

.dashboard-summary__title,
.dashboard-summary__detail {
  overflow: hidden;
  color: #788294;
  font-size: 0.7rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-summary__value {
  overflow: hidden;
  color: #202a3b;
  font-size: clamp(0.82rem, 1vw, 1rem);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-summary__detail {
  color: #7f8999;
  font-size: 0.63rem;
}

.section-heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  margin: 2.4rem 0 1rem;
}

.section-heading .eyebrow {
  margin-bottom: 0.35rem;
  color: #7772dc;
}

.section-heading h2 {
  margin: 0;
  font-size: 1.35rem;
  font-weight: 700;
  letter-spacing: -0.035em;
}

.section-heading > p {
  margin: 0 0 0.2rem;
  color: #8790a0;
  font-size: 0.9rem;
}

.dashboard-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}

.dashboard-card {
  display: flex;
  min-height: 132px;
  align-items: center;
  gap: 1rem;
  padding: 1.2rem;
  border: 1px solid #e8ebf2;
  border-radius: 17px;
  color: inherit;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 4px 12px rgba(31, 41, 65, 0.025);
  text-decoration: none;
  transition:
    transform 180ms ease,
    border-color 180ms ease,
    box-shadow 180ms ease;
}

.dashboard-card:hover {
  transform: translateY(-3px);
  border-color: #d7d8f8;
  color: inherit;
  box-shadow: 0 14px 28px rgba(38, 45, 93, 0.09);
}

.dashboard-card__icon {
  display: grid;
  width: 48px;
  height: 48px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 15px;
}

.dashboard-card__icon svg {
  width: 23px;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.is-violet { color: #6558d9; background: #f0edff; }
.is-blue { color: #3876d4; background: #eaf2ff; }
.is-cyan { color: #1689a7; background: #e5f7fa; }
.is-green { color: #218c69; background: #e6f6ef; }
.is-amber { color: #b87915; background: #fff4dc; }
.is-orange { color: #d06d36; background: #fff0e7; }
.is-rose { color: #c34e75; background: #ffedf2; }

.dashboard-card__content {
  display: grid;
  min-width: 0;
  gap: 0.35rem;
}

.dashboard-card__content strong {
  color: #202a3b;
  font-size: 0.98rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.dashboard-card__content > span {
  color: #818a9a;
  font-size: 0.83rem;
  line-height: 1.5;
}

.dashboard-card__arrow {
  margin-left: auto;
  color: #a4a9b5;
  font-size: 1.25rem;
  transition: color 180ms ease, transform 180ms ease;
}

.dashboard-card:hover .dashboard-card__arrow {
  transform: translateX(3px);
  color: #5b55d6;
}

.owner-error {
  margin-top: 1rem;
  border-radius: 12px;
}

@media (max-width: 900px) {
  .owner-topbar__inner {
    flex-wrap: wrap;
    gap: 0.75rem 1.25rem;
    padding: 0.8rem 1.5rem;
  }

  .owner-navigation {
    order: 3;
    width: 100%;
    overflow-x: auto;
  }

  .owner-navigation a {
    flex: 0 0 auto;
  }

  .owner-account {
    margin-left: auto;
  }

  .dashboard-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .dashboard-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .owner-topbar__inner {
    padding: 0.75rem 1rem;
  }

  .owner-brand__copy small,
  .owner-account__name {
    display: none;
  }

  .owner-content {
    padding: 1.25rem 0.8rem 2rem;
  }

  .welcome-panel {
    min-height: 200px;
    padding: 1.7rem 1.5rem;
    border-radius: 20px;
  }

  .welcome-panel__art {
    position: absolute;
    right: -60px;
    bottom: -34px;
    opacity: 0.4;
  }

  .welcome-panel__copy {
    max-width: 80%;
  }

  .section-heading {
    display: block;
    margin-top: 2rem;
  }

  .section-heading > p {
    margin-top: 0.4rem;
  }

  .dashboard-grid {
    grid-template-columns: 1fr;
    gap: 0.7rem;
  }

  .dashboard-summary {
    grid-template-columns: 1fr;
    gap: 0.65rem;
  }

  .dashboard-summary__card {
    min-height: 85px;
  }

  .dashboard-card {
    min-height: 108px;
  }
}
</style>
