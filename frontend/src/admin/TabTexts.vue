<script setup>
import { computed } from "vue";
import { state, saveContent } from "./state.js";
import PairList from "./PairList.vue";

// computed: после сохранения state.content заменяется ответом сервера
const x = computed(() => state.content.texts);
const faq = computed(() => state.content.faq);
</script>

<template>
  <form class="panel" @submit.prevent="saveContent">
    <h2>Главный экран</h2>
    <div class="grid2">
      <label class="f">Надпись над заголовком<input v-model="x.heroEyebrow" maxlength="60"></label>
      <label class="f">Подзаголовок<input v-model="x.heroSubtitle" maxlength="120"></label>
    </div>

    <h2>О клубе</h2>
    <label class="f">Заголовок <em>(Enter — перенос строки)</em><textarea v-model="x.aboutTitle" rows="2" maxlength="120"></textarea></label>
    <label class="f">Вступление<textarea v-model="x.aboutLead" rows="3" maxlength="500"></textarea></label>
    <label class="f">Основной текст<textarea v-model="x.aboutText" rows="4" maxlength="1500"></textarea></label>
    <div class="f">Ценности клуба</div>
    <PairList :items="x.values" ph-a="Название" ph-b="Короткое пояснение" add-label="+ Добавить ценность" />

    <h2>Тренировки</h2>
    <label class="f">Заголовок раздела<input v-model="x.benefitsTitle" maxlength="80"></label>
    <PairList :items="x.benefits" ph-a="Название" ph-b="Описание" add-label="+ Добавить карточку" />

    <h2>Расписание и локация</h2>
    <div class="grid2">
      <label class="f">Заголовок расписания<input v-model="x.scheduleTitle" maxlength="80"></label>
      <label class="f">Заголовок локации<input v-model="x.locationTitle" maxlength="80"></label>
    </div>
    <label class="f">Примечание под расписанием<input v-model="x.scheduleNote" maxlength="200"></label>

    <h2>Запись на тренировку</h2>
    <label class="f">Заголовок<input v-model="x.signupTitle" maxlength="80"></label>
    <label class="f">Текст над формой<textarea v-model="x.signupLead" rows="2" maxlength="400"></textarea></label>

    <h2>Вопросы и ответы (FAQ)</h2>
    <p class="hint">Раздел появится на сайте, когда добавите хотя бы один вопрос. Вопросы и ответы попадают в разметку для Google. Пишите только то, что правда для вашего клуба.</p>
    <label class="f">Заголовок раздела<input v-model="x.faqTitle" maxlength="80"></label>
    <PairList :items="faq" k-a="q" k-b="a" ph-a="Вопрос" ph-b="Ответ" :max-a="200" :max-b="1500" :max="20" add-label="+ Добавить вопрос" />

    <div class="savebar"><button class="btn btn-red">Сохранить изменения</button></div>
  </form>
</template>
