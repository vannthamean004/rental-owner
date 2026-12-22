<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { loginOwner } from '../services/auth-api.js';

const router = useRouter();
const email = ref('');
const password = ref('');
const rememberMe = ref(false);
const showPassword = ref(false);
const showRecoveryNotice = ref(false);
const errorMessage = ref('');
const isSubmitting = ref(false);

async function submit() {
  errorMessage.value = '';
  isSubmitting.value = true;

  try {
    await loginOwner({
      email: email.value,
      password: password.value,
      rememberMe: rememberMe.value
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
            placeholder="name@example.com"
            autocomplete="email"
            required
          >
        </div>
        <div class="mb-3">
          <label class="form-label" for="login-password">Password</label>
          <div class="auth-password-field">
            <input
              id="login-password"
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              class="form-control"
              minlength="8"
              autocomplete="current-password"
              required
            >
            <button
              class="auth-password-toggle"
              type="button"
              :aria-label="showPassword ? 'Hide password' : 'Show password'"
              :aria-pressed="showPassword"
              @click="showPassword = !showPassword"
            >
              <svg v-if="!showPassword" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M2.5 12s3.4-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.4 6.5-9.5 6.5S2.5 12 2.5 12Z" />
                <circle cx="12" cy="12" r="2.8" />
              </svg>
              <svg v-else viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="m3 3 18 18M10.6 5.7c.5-.1.9-.2 1.4-.2 6.1 0 9.5 6.5 9.5 6.5a15 15 0 0 1-3.1 3.8M6.2 6.3A16 16 0 0 0 2.5 12s3.4 6.5 9.5 6.5c1.1 0 2.1-.3 3-.7" />
                <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
              </svg>
            </button>
          </div>
        </div>
        <div class="auth-login-options">
          <label class="auth-remember-me" for="login-remember-me">
            <input
              id="login-remember-me"
              v-model="rememberMe"
              class="form-check-input"
              type="checkbox"
            >
            <span>Remember me</span>
          </label>
          <button
            class="auth-forgot-password"
            type="button"
            @click="showRecoveryNotice = !showRecoveryNotice"
          >
            Forgot password?
          </button>
        </div>
        <p v-if="showRecoveryNotice" class="auth-recovery-notice" role="status">
          Password reset is not available yet. Please contact your administrator.
        </p>
        <p v-if="errorMessage" class="alert alert-danger" role="alert">
          {{ errorMessage }}
        </p>
        <button class="btn btn-primary w-100" type="submit" :disabled="isSubmitting">
          {{ isSubmitting ? 'Logging in...' : 'Login' }}
        </button>
        <p class="auth-signup">
          Don't have an account?
          <RouterLink to="/register">Create account</RouterLink>
        </p>
      </form>
    </section>
  </main>
</template>
