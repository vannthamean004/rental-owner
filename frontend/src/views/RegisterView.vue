<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { registerOwner } from '../services/auth-api.js';

const router = useRouter();
const name = ref('');
const email = ref('');
const phone = ref('');
const password = ref('');
const errorMessage = ref('');
const isSubmitting = ref(false);

async function submit() {
  errorMessage.value = '';
  isSubmitting.value = true;

  try {
    await registerOwner({
      name: name.value,
      email: email.value,
      phone: phone.value || null,
      password: password.value
    });
    await router.push('/dashboard');
  } catch (error) {
    errorMessage.value = error.message || 'Unable to register';
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <main class="container py-5" style="max-width: 480px">
    <h1 class="h3 mb-4">Register Owner</h1>
    <form @submit.prevent="submit" novalidate>
      <div class="mb-3">
        <label class="form-label" for="register-name">Name</label>
        <input id="register-name" v-model="name" type="text" class="form-control" required>
      </div>
      <div class="mb-3">
        <label class="form-label" for="register-email">Email</label>
        <input id="register-email" v-model="email" type="email" class="form-control" required>
      </div>
      <div class="mb-3">
        <label class="form-label" for="register-phone">Phone</label>
        <input id="register-phone" v-model="phone" type="tel" class="form-control">
      </div>
      <div class="mb-3">
        <label class="form-label" for="register-password">Password</label>
        <input
          id="register-password"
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
        {{ isSubmitting ? 'Creating account...' : 'Register' }}
      </button>
      <RouterLink class="d-block mt-3 text-center" to="/login">
        Already have an account?
      </RouterLink>
    </form>
  </main>
</template>
