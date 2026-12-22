import { createRouter, createWebHistory } from 'vue-router';
import LoginView from './views/LoginView.vue';
import RegisterView from './views/RegisterView.vue';
import DashboardView from './views/DashboardView.vue';
import PropertiesView from './views/PropertiesView.vue';
import BuildingsView from './views/BuildingsView.vue';
import UnitsView from './views/UnitsView.vue';
import TenantsView from './views/TenantsView.vue';
import LeasesView from './views/LeasesView.vue';
import BillingPeriodsView from './views/BillingPeriodsView.vue';
import MeterReadingsView from './views/MeterReadingsView.vue';
import InvoicesView from './views/InvoicesView.vue';
import PaymentsView from './views/PaymentsView.vue';
import MaintenanceView from './views/MaintenanceView.vue';
import ReportsView from './views/ReportsView.vue';
import ChatInboxView from './views/ChatInboxView.vue';
import TelegramTenantView from './views/TelegramTenantView.vue';
import OwnerAccountView from './views/OwnerAccountView.vue';
import { getCurrentOwner } from './services/auth-api.js';

export function createAppRouter() {
  const router = createRouter({
    history: createWebHistory(),
    scrollBehavior(to, from, savedPosition) {
      return savedPosition || { top: 0 };
    },
    routes: [
      {
        path: '/',
        redirect: '/login'
      },
      {
        path: '/login',
        name: 'login',
        component: LoginView,
        meta: { guestOnly: true }
      },
      {
        path: '/register',
        name: 'register',
        component: RegisterView,
        meta: { guestOnly: true }
      },
      {
        path: '/dashboard',
        name: 'dashboard',
        component: DashboardView,
        meta: { requiresAuth: true }
      },
      {
        path: '/properties',
        name: 'properties',
        component: PropertiesView,
        meta: { requiresAuth: true }
      },
      {
        path: '/buildings',
        name: 'buildings',
        component: BuildingsView,
        meta: { requiresAuth: true }
      },
      {
        path: '/units',
        name: 'units',
        component: UnitsView,
        meta: { requiresAuth: true }
      },
      {
        path: '/tenants',
        name: 'tenants',
        component: TenantsView,
        meta: { requiresAuth: true }
      },
      {
        path: '/leases',
        name: 'leases',
        component: LeasesView,
        meta: { requiresAuth: true }
      },
      {
        path: '/billing-periods',
        name: 'billing-periods',
        component: BillingPeriodsView,
        meta: { requiresAuth: true }
      },
      {
        path: '/meter-readings',
        name: 'meter-readings',
        component: MeterReadingsView,
        meta: { requiresAuth: true }
      },
      {
        path: '/invoices',
        name: 'invoices',
        component: InvoicesView,
        meta: { requiresAuth: true }
      },
      {
        path: '/payments',
        name: 'payments',
        component: PaymentsView,
        meta: { requiresAuth: true }
      },
      {
        path: '/maintenance',
        name: 'maintenance',
        component: MaintenanceView,
        meta: { requiresAuth: true }
      },
      {
        path: '/messages',
        name: 'messages',
        component: ChatInboxView,
        meta: { requiresAuth: true }
      },
      {
        path: '/reports',
        name: 'reports',
        component: ReportsView,
        meta: { requiresAuth: true }
      },
      {
        path: '/owner-account',
        name: 'owner-account',
        component: OwnerAccountView,
        meta: { requiresAuth: true }
      },
      {
        path: '/telegram',
        name: 'telegram-tenant',
        component: TelegramTenantView
      },
      {
        path: '/:pathMatch(.*)*',
        redirect: '/login'
      }
    ]
  });

  router.beforeEach(async (to) => {
    if (!to.meta.requiresAuth && !to.meta.guestOnly) {
      return true;
    }

    try {
      await getCurrentOwner();
      if (to.meta.guestOnly) {
        return '/dashboard';
      }
      return true;
    } catch {
      if (to.meta.requiresAuth) {
        return '/login';
      }
      return true;
    }
  });

  return router;
}
