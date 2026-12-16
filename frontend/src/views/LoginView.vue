<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { loginOwner } from '../services/auth-api.js';

const router = useRouter();
const email = ref('');
const password = ref('');
const errorMessage = ref('');
const isSubmitting = ref(false);

async function submit() {
  errorMessage.value = '';
  isSubmitting.value = true;

  try {
    await loginOwner({
      email: email.value,
      password: password.value
    });
    await router.push('/dashboard');
  } catch (error) {
    errorMessage.value = error.message || 'Unable to login';
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <main class="auth-page">
    <section class="auth-card" aria-labelledby="login-title">
      <RouterLink class="auth-brand" to="/login">
        <span class="auth-brand__mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3V10.5Z" />
          </svg>
        </span>
        <strong>Rental Owner</strong>
      </RouterLink>
      <p class="auth-eyebrow">WELCOME BACK</p>
      <h1 id="login-title">Owner Login</h1>
      <p class="auth-description">
        Sign in to manage your rental properties and tenants.
      </p>
      <form @submit.prevent="submit" novalidate>
      <div class="mb-3">
        <label class="form-label" for="login-email">Email</label>
        <input
          id="login-email"
          v-model="email"
          type="email"
          class="form-control"
          required
        >
      </div>
      <div class="mb-3">
        <label class="form-label" for="login-password">Password</label>
        <input
          id="login-password"
          v-model="password"
          type="password"
          class="form-control"
          minlength="8"
          required
        >
      </div>
      <p v-if="errorMessage" class="alert alert-danger" role="alert">
        {{ errorMessage }}
      </p>
      <button class="btn btn-primary w-100" type="submit" :disabled="isSubmitting">
        {{ isSubmitting ? 'Logging in...' : 'Login' }}
      </button>
      <RouterLink class="d-block mt-3 text-center" to="/register">
        Create an owner account
      </RouterLink>
      </form>
    </section>
  </main>
</template>
