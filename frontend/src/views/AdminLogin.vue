<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import { api } from "../api.js";

const router = useRouter();
const password = ref("");
const error = ref("");
const busy = ref(false);

async function submit() {
  error.value = ""; busy.value = true;
  try {
    await api.login(password.value);
    router.push("/admin");
  } catch (e) { error.value = e.message; }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="login-page">
    <form class="login-card" @submit.prevent="submit">
      <div class="logo" style="justify-content:center;margin-bottom:28px">
        <span class="logo-mark" aria-hidden="true"></span>
        <span class="logo-text">TEAM <b>VICTORIS</b></span>
      </div>
      <h1>Вход в админ-панель</h1>
      <div class="field">
        <label for="pw">Пароль</label>
        <input id="pw" v-model="password" type="password" autocomplete="current-password" required autofocus>
      </div>
      <button class="btn btn-red btn-block" :disabled="busy">{{ busy ? "Входим…" : "Войти" }}</button>
      <p class="form-status err" role="alert">{{ error }}</p>
      <RouterLink to="/" class="back-link">← На сайт</RouterLink>
    </form>
  </div>
</template>
