<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  getCurrentOwner,
  logoutOwner
} from '../services/auth-api.js';

const router = useRouter();
const owner = ref(null);
const errorMessage = ref('');
const isLoggingOut = ref(false);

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
  <div class="min-vh-100 bg-light">
    <nav class="navbar navbar-expand-lg navbar-dark bg-dark">
      <div class="container">
        <RouterLink class="navbar-brand" to="/dashboard">
          Rental Owner
        </RouterLink>
        <button
          class="navbar-toggler"
          type="button"
          data-bs-toggle="collapse"
          data-bs-target="#owner-navigation"
          aria-controls="owner-navigation"
          aria-expanded="false"
          aria-label="Toggle navigation"
        >
          <span class="navbar-toggler-icon"></span>
        </button>
        <div id="owner-navigation" class="collapse navbar-collapse">
          <ul class="navbar-nav me-auto">
            <li class="nav-item">
              <RouterLink class="nav-link" to="/properties">
                Properties
              </RouterLink>
            </li>
            <li class="nav-item">
              <RouterLink class="nav-link" to="/buildings">
                Buildings
              </RouterLink>
            </li>
            <li class="nav-item">
              <RouterLink class="nav-link" to="/units">
                Units
              </RouterLink>
            </li>
            <li class="nav-item">
              <RouterLink class="nav-link" to="/tenants">
                Tenants
              </RouterLink>
            </li>
          </ul>
          <button
            class="btn btn-outline-light btn-sm"
            type="button"
            :disabled="isLoggingOut"
            @click="logout"
          >
            {{ isLoggingOut ? 'Logging out...' : 'Logout' }}
          </button>
        </div>
      </div>
    </nav>

    <main class="container py-5">
      <h1 class="h3">Owner Dashboard</h1>
      <p v-if="owner" class="text-muted">Welcome, {{ owner.name }}.</p>
      <p v-if="errorMessage" class="alert alert-danger" role="alert">
        {{ errorMessage }}
      </p>

      <div class="row g-3 mt-2">
        <div class="col-md-4">
          <RouterLink class="card card-body text-decoration-none h-100" to="/properties">
            <h2 class="h5">Properties</h2>
            <p class="mb-0 text-muted">Manage owner properties.</p>
          </RouterLink>
        </div>
        <div class="col-md-4">
          <RouterLink class="card card-body text-decoration-none h-100" to="/buildings">
            <h2 class="h5">Buildings</h2>
            <p class="mb-0 text-muted">Manage buildings by property.</p>
          </RouterLink>
        </div>
        <div class="col-md-4">
          <RouterLink class="card card-body text-decoration-none h-100" to="/units">
            <h2 class="h5">Units</h2>
            <p class="mb-0 text-muted">Manage unit numbers and status.</p>
          </RouterLink>
        </div>
        <div class="col-md-4">
          <RouterLink class="card card-body text-decoration-none h-100" to="/tenants">
            <h2 class="h5">Tenants</h2>
            <p class="mb-0 text-muted">Manage tenants and link their Telegram accounts.</p>
          </RouterLink>
        </div>
        <div class="col-md-4">
          <RouterLink class="card card-body text-decoration-none h-100" to="/payments">
            <h2 class="h5">Payments</h2>
            <p class="mb-0 text-muted">Create PayWay requests and view payment status.</p>
          </RouterLink>
        </div>
        <div class="col-md-4">
          <RouterLink class="card card-body text-decoration-none h-100" to="/maintenance">
            <h2 class="h5">Maintenance</h2>
            <p class="mb-0 text-muted">Review tenant requests and updates.</p>
          </RouterLink>
        </div>
        <div class="col-md-4">
          <RouterLink class="card card-body text-decoration-none h-100" to="/reports">
            <h2 class="h5">Dashboard & Reports</h2>
            <p class="mb-0 text-muted">View occupancy, invoices and income.</p>
          </RouterLink>
        </div>
      </div>
    </main>
  </div>
</template>
