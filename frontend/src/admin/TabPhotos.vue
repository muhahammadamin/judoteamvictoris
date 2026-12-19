<script setup>
import { api } from "../api.js";
import { state, guard, notify, loadSettings } from "./state.js";

const photoDefs = [
  ["heroBg", "Фон первого экрана", "Большая картинка на весь фон в самом начале сайта, за надписью Team Victoris. Горизонтальное фото, от 1920 px по ширине. Сверху автоматически затемняется, чтобы текст читался"],
  ["hero", "Фото справа на первом экране", "Вертикальное фото в рамке справа от заголовка (вместо кимоно). Также используется как картинка при публикации ссылки в соцсетях"],
  ["coach", "Фото тренера", "Вертикальное фото, пропорции 4:5"],
];
const upload = (kind, e) => {
  const file = e.target.files[0]; e.target.value = "";
  if (!file) return;
  if (file.size > 6 * 1024 * 1024) return notify("Файл больше 6 МБ", "err");
  guard(async () => { state.content.images = await api.upload(kind, file); await loadSettings(); notify("Фото загружено"); });
};
const removePhoto = (kind) => guard(async () => { state.content.images = await api.removeImage(kind); notify("Фото удалено"); });
</script>

<template>
  <section class="panel">
    <h2>Фотографии</h2>
    <div v-for="p in photoDefs" :key="p[0]" class="photo-item">
      <div class="thumb" :class="`thumb-${p[0]}`">
        <img v-if="state.content.images[p[0]]" :src="state.content.images[p[0]]" :alt="p[1]">
        <span v-else>Нет фото</span>
      </div>
      <div>
        <h3>{{ p[1] }}</h3>
        <p>{{ p[2] }}. JPG, PNG или WebP, до 6 МБ.</p>
        <label class="btn btn-sm btn-red file-btn">
          {{ state.content.images[p[0]] ? "Заменить" : "Загрузить" }}
          <input type="file" accept="image/jpeg,image/png,image/webp" @change="upload(p[0], $event)">
        </label>
        <button v-if="state.content.images[p[0]]" class="btn btn-sm btn-ghost danger" @click="removePhoto(p[0])">Удалить</button>
      </div>
    </div>
  </section>
</template>
