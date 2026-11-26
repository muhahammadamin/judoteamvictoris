<script setup>
// Редактор списка пар «заголовок — текст» (ценности, преимущества) или «вопрос — ответ» (FAQ).
const props = defineProps({
  items: { type: Array, required: true },
  kA: { type: String, default: "title" },
  kB: { type: String, default: "text" },
  phA: { type: String, default: "Заголовок" },
  phB: { type: String, default: "Описание" },
  maxA: { type: Number, default: 80 },
  maxB: { type: Number, default: 400 },
  max: { type: Number, default: 12 },
  addLabel: { type: String, default: "+ Добавить" },
});
const add = () => { if (props.items.length < props.max) props.items.push({ [props.kA]: "", [props.kB]: "" }); };
const del = (i) => props.items.splice(i, 1);
const move = (i, d) => {
  const j = i + d;
  if (j < 0 || j >= props.items.length) return;
  [props.items[i], props.items[j]] = [props.items[j], props.items[i]];
};
</script>

<template>
  <div class="pairs">
    <div v-for="(it, i) in items" :key="i" class="pair">
      <div class="pair-fields">
        <input v-model="it[kA]" :placeholder="phA" :maxlength="maxA" :aria-label="phA">
        <textarea v-model="it[kB]" :placeholder="phB" :maxlength="maxB" rows="2" :aria-label="phB"></textarea>
      </div>
      <div class="row-btns">
        <button type="button" :disabled="i === 0" aria-label="Выше" @click="move(i, -1)">↑</button>
        <button type="button" :disabled="i === items.length - 1" aria-label="Ниже" @click="move(i, 1)">↓</button>
        <button type="button" class="danger" aria-label="Удалить" @click="del(i)">✕</button>
      </div>
    </div>
    <button type="button" class="btn btn-sm btn-ghost" :disabled="items.length >= max" @click="add">{{ addLabel }}</button>
  </div>
</template>
