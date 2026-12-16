<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  getCurrentOwner,
  logoutOwner
} from '../services/auth-api.js';

const router = useRouter();
const owner = ref(null);
const errorMessage = ref('');
const isLoggingOut = ref(false);
const ownerInitial = computed(() => {
  const name = owner.value?.name?.trim();
  return name ? name.charAt(0).toUpperCase() : 'O';
});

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
    title: 'Units',
    description: 'Track unit numbers, rent, and availability.',
    to: '/units',
    color: 'cyan',
    icon: 'M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16M3 21h18M9 21v-5h6v5M9 8h.01M15 8h.01M9 12h.01M15 12h.01'
  },
  {
    title: 'Tenants & leases',
    description: 'Manage tenants, leases, and link their Telegram accounts.',
    to: '/tenants',
    color: 'green',
    icon: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m12-13a4 4 0 1 1-8 0 4 4 0 0 1 8 0m2 5a4 4 0 0 1 4 4v2'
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
  }
];

getCurrentOwner()
  .then((data) => {
    owner.value = data.owner;
  })
  .catch((error) => {
    errorMessage.value = error.message || 'Unable to load dashboard';
  });

async function logout() {
  isLoggingOut.value = true;

  try {
    await logoutOwner();
    await router.push('/login');
  } catch (error) {
    errorMessage.value = error.message || 'Unable to logout';
  } finally {
    isLoggingOut.value = false;
  }
}
</script>

<template>
  <div class="owner-shell">
    <header class="owner-topbar">
      <div class="owner-topbar__inner">
        <RouterLink class="owner-brand" to="/dashboard">
          <span class="owner-brand__mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3V10.5Z" />
              <path d="M8 10h.01M16 10h.01" />
            </svg>
          </span>
          <span class="owner-brand__copy">
            <strong>Rental Owner</strong>
            <small>PROPERTY MANAGEMENT</small>
          </span>
        </RouterLink>

        <nav class="owner-navigation" aria-label="Main navigation">
          <RouterLink to="/properties">Properties</RouterLink>
          <RouterLink to="/buildings">Buildings</RouterLink>
          <RouterLink to="/units">Units</RouterLink>
          <RouterLink to="/tenants">Tenants</RouterLink>
        </nav>

        <div class="owner-account">
          <span class="owner-account__avatar" aria-hidden="true">
            {{ ownerInitial }}
          </span>
          <span class="owner-account__name">
            {{ owner?.name || 'Owner account' }}
          </span>
          <button
            class="btn btn-outline-light btn-sm owner-logout"
            type="button"
            :disabled="isLoggingOut"
            @click="logout"
          >
            {{ isLoggingOut ? 'Logging out...' : 'Log out' }}
          </button>
        </div>
      </div>
    </header>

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
  </div>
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
  width: min(100% - 4rem, 1220px);
  margin: 0 auto;
  padding: 2.5rem 0 4rem;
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
    width: min(100% - 2rem, 1220px);
    padding-top: 1.25rem;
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

  .dashboard-card {
    min-height: 108px;
  }
}
</style>
