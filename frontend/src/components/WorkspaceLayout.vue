<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { logoutOwner } from '../services/auth-api.js';

const router = useRouter();
const isLoggingOut = ref(false);
const isSidebarOpen = ref(true);
const errorMessage = ref('');

const navigationSections = [
  {
    label: 'Workspace',
    links: [
      {
        label: 'Dashboard',
        to: '/dashboard',
        icon: 'M3 3h7v7H3zM14 3h7v4h-7zM14 10h7v11h-7zM3 14h7v7H3z'
      }
    ]
  },
  {
    label: 'Portfolio',
    links: [
      {
        label: 'Properties',
        to: '/properties',
        icon: 'M3 21h18M5 21V7l7-4 7 4v14M9 10h1m4 0h1m-6 4h1m4 0h1M10 21v-4h4v4'
      },
      {
        label: 'Buildings',
        to: '/buildings',
        icon: 'M4 21V4h10v17M14 11h6v10M8 8h2m-2 4h2m-2 4h2m9-2h1m-1 4h1M2 21h20'
      },
      {
        label: 'Units',
        to: '/units',
        icon: 'M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16M3 21h18M9 21v-5h6v5M9 8h.01M15 8h.01M9 12h.01M15 12h.01'
      }
    ]
  },
  {
    label: 'People',
    links: [
      {
        label: 'Tenants',
        to: '/tenants',
        icon: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m12-13a4 4 0 1 1-8 0 4 4 0 0 1 8 0m2 5a4 4 0 0 1 4 4v2'
      },
      {
        label: 'Leases',
        to: '/leases',
        icon: 'M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 0v5h5M9 13h6m-6 4h6'
      }
    ]
  },
  {
    label: 'Billing',
    links: [
      {
        label: 'Billing periods',
        to: '/billing-periods',
        icon: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 4h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01'
      },
      {
        label: 'Meter readings',
        to: '/meter-readings',
        icon: 'M4 19a8 8 0 1 1 16 0M12 11l4 4m-4-4v.01M4 21h16'
      },
      {
        label: 'Invoices',
        to: '/invoices',
        icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6m-6 4h3'
      },
      {
        label: 'Payments',
        to: '/payments',
        icon: 'M3 6h18v12H3zM3 10h18m-14 4h4'
      }
    ]
  },
  {
    label: 'Operations',
    links: [
      {
        label: 'Maintenance',
        to: '/maintenance',
        icon: 'm14.7 6.3 3-3a5 5 0 0 0-6.7 6.7l-7.5 7.5a2.1 2.1 0 0 0 3 3l7.5-7.5a5 5 0 0 0 6.7-6.7l-3 3z'
      },
      {
        label: 'General Chat',
        to: '/messages',
        icon: 'M4 5h16v11H8l-4 4V5Zm4 4h8m-8 4h5'
      },
      {
        label: 'Reports',
        to: '/reports',
        icon: 'M4 19V5m0 14h17M8 16v-4m5 4V8m5 8v-7'
      }
    ]
  }
];

async function logout() {
  isLoggingOut.value = true;
  errorMessage.value = '';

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
  <div class="workspace-shell" :class="{ 'workspace-shell--sidebar-collapsed': !isSidebarOpen }">
    <aside id="workspace-sidebar" class="workspace-sidebar">
      <RouterLink class="workspace-brand" to="/dashboard">
        <span class="workspace-brand__mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3V10.5Z" />
          </svg>
        </span>
        <span class="workspace-brand__copy">
          <strong>Rental Owner</strong>
          <small>PROPERTY WORKSPACE</small>
        </span>
      </RouterLink>

      <nav class="workspace-navigation" aria-label="Main navigation">
        <section
          v-for="section in navigationSections"
          :key="section.label"
          class="workspace-navigation__section"
        >
          <p class="workspace-navigation__label">{{ section.label }}</p>
          <RouterLink
            v-for="link in section.links"
            :key="link.to"
            class="workspace-navigation__link"
            :to="link.to"
            active-class="is-active"
            exact-active-class="is-active"
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path :d="link.icon" />
            </svg>
            <span>{{ link.label }}</span>
          </RouterLink>
        </section>
      </nav>

      <div class="workspace-sidebar__footer">
        <span class="workspace-sidebar__footer-icon" aria-hidden="true">R</span>
        <span>
          <strong>Rental operations</strong>
          <small>Everything in one place</small>
        </span>
      </div>
    </aside>

    <div class="workspace-main">
      <header class="workspace-topbar">
        <div class="workspace-topbar__identity">
          <button
            class="workspace-sidebar-toggle"
            type="button"
            :aria-label="isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'"
            :aria-expanded="isSidebarOpen"
            aria-controls="workspace-sidebar"
            :title="isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'"
            @click="isSidebarOpen = !isSidebarOpen"
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16" />
            </svg>
          </button>
          <div class="workspace-topbar__context">
            <p class="workspace-topbar__eyebrow">RENTAL MANAGEMENT</p>
            <span>Owner workspace</span>
          </div>
        </div>
        <div class="workspace-topbar__actions">
          <RouterLink
            class="workspace-account"
            to="/owner-account"
            aria-label="Owner account settings"
          >
            <span class="workspace-account__avatar" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3V10.5Z" />
              </svg>
            </span>
            <span class="workspace-account__label">Owner account</span>
          </RouterLink>
          <button
            class="workspace-logout"
            type="button"
            :disabled="isLoggingOut"
            @click="logout"
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M10 17l5-5-5-5m5 5H3m9-9h6a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-6" />
            </svg>
            {{ isLoggingOut ? 'Logging out...' : 'Log out' }}
          </button>
        </div>
      </header>

      <p v-if="errorMessage" class="alert alert-danger workspace-error" role="alert">
        {{ errorMessage }}
      </p>
      <div class="workspace-content">
        <slot />
      </div>
    </div>
  </div>
</template>
