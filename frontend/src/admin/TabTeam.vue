<script setup>
import { computed } from "vue";
import { api } from "../api.js";
import { state, saveContent, guard, notify } from "./state.js";

const c = computed(() => state.content);
const belts = [
  ["", "Без пояса"], ["white", "Белый"], ["yellow", "Жёлтый"], ["orange", "Оранжевый"],
  ["green", "Зелёный"], ["blue", "Синий"], ["brown", "Коричневый"], ["black", "Чёрный"],
];
const add = () => {
  if (c.value.team.length >= 24) return;
  c.value.team.push({ name: "", role: "Спортсмен клуба", belt: "", text: "", photo: "" });
};
const del = (i) => c.value.team.splice(i, 1);
const move = (i, d) => {
  const list = c.value.team, j = i + d;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
};
// Фото меняем только у сохранённых участников; несохранённые правки в остальных полях не теряем
const applyPhotos = (team) => {
  const byId = new Map(team.map((m) => [m.id, m.photo]));
  for (const m of c.value.team) if (m.id && byId.has(m.id)) m.photo = byId.get(m.id);
};
const upload = (m, e) => {
  const file = e.target.files[0]; e.target.value = "";
  if (!file) return;
  if (file.size > 6 * 1024 * 1024) return notify("Файл больше 6 МБ", "err");
  guard(async () => { applyPhotos(await api.uploadTeam(m.id, file)); notify("Фото загружено"); });
};
const removePhoto = (m) => guard(async () => { applyPhotos(await api.removeTeamPhoto(m.id)); notify("Фото удалено"); });
</script>

<template>
  <form class="panel" @submit.prevent="saveContent">
    <h2>Раздел «Команда»</h2>
    <div class="grid2">
      <label class="f">Заголовок раздела<input v-model="c.texts.teamTitle" maxlength="80"></label>
      <label class="f">Текст под заголовком<input v-model="c.texts.teamLead" maxlength="300"></label>
    </div>

    <h2>Участники</h2>
    <p class="hint">Тренеры, ассистенты, спортсмены клуба. Цвет пояса показывается полоской на карточке. Фото можно загрузить после сохранения участника. Если удалить всех, раздел исчезнет с сайта.</p>
    <div v-for="(m, i) in c.team" :key="m.id || 'new' + i" class="team-item">
      <div>
        <div class="thumb">
          <img v-if="m.photo" :src="m.photo" :alt="m.name">
          <span v-else>Нет фото</span>
        </div>
        <div class="thumb-actions">
          <label v-if="m.id" class="btn btn-sm btn-red file-btn">
            {{ m.photo ? "Заменить" : "Загрузить" }}
            <input type="file" accept="image/jpeg,image/png,image/webp" @change="upload(m, $event)">
          </label>
          <span v-else class="hint">Сохраните, чтобы добавить фото</span>
          <button v-if="m.photo" type="button" class="btn btn-sm btn-ghost danger" @click="removePhoto(m)">Удалить фото</button>
        </div>
      </div>
      <div>
        <div class="grid2">
          <label class="f">Имя<input v-model="m.name" maxlength="80" required placeholder="Имя Фамилия"></label>
          <label class="f">Роль<input v-model="m.role" maxlength="80" placeholder="Ассистент тренера, спортсмен…"></label>
        </div>
        <label class="f">Пояс
          <select v-model="m.belt"><option v-for="b in belts" :key="b[0]" :value="b[0]">{{ b[1] }}</option></select>
        </label>
        <label class="f">О человеке<textarea v-model="m.text" rows="2" maxlength="400" placeholder="Опыт, сильные стороны, достижения"></textarea></label>
      </div>
      <div class="row-btns">
        <button type="button" :disabled="i === 0" aria-label="Выше" @click="move(i, -1)">↑</button>
        <button type="button" :disabled="i === c.team.length - 1" aria-label="Ниже" @click="move(i, 1)">↓</button>
        <button type="button" class="danger" aria-label="Удалить участника" @click="del(i)">✕</button>
      </div>
    </div>
    <button type="button" class="btn btn-sm btn-ghost" :disabled="c.team.length >= 24" @click="add">+ Добавить участника</button>

    <div class="savebar"><button class="btn btn-red">Сохранить изменения</button></div>
  </form>
</template>
