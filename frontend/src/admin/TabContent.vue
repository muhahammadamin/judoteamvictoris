<script setup>
import { computed } from "vue";
import { state, saveContent } from "./state.js";
import PairList from "./PairList.vue";

// computed: после сохранения state.content заменяется ответом сервера
const c = computed(() => state.content);
const rangeBad = computed(() => c.value.signup.ageMin > c.value.signup.ageMax);
const addRow = () => c.value.schedule.push({ day: "", time: "", group: "", ageMin: "", ageMax: "" });
const removeRow = (i) => c.value.schedule.splice(i, 1);
const moveRow = (i, d) => {
  const j = i + d;
  const list = c.value.schedule;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
};
const addAch = () => c.value.trainer.achievements.push("");
const removeAch = (i) => c.value.trainer.achievements.splice(i, 1);
</script>

<template>
  <form class="panel" @submit.prevent="saveContent">
    <h2>Тренер</h2>
    <div class="grid2">
      <label class="f">Имя<input v-model="c.trainer.name" maxlength="80" required></label>
      <label class="f">Должность<input v-model="c.trainer.role" maxlength="120"></label>
    </div>
    <label class="f">Цитата или девиз тренера <em>(необязательно)</em><input v-model="c.trainer.quote" maxlength="300" placeholder="Например, любимая фраза тренера"></label>
    <label class="f">О тренере <em>(пустая строка — новый абзац)</em><textarea v-model="c.trainer.bio" rows="6" maxlength="2000" placeholder="Только проверенные факты"></textarea></label>
    <label class="f">Опыт<textarea v-model="c.trainer.experience" rows="3" maxlength="2000"></textarea></label>
    <div class="f">Достижения</div>
    <div v-for="(a, i) in c.trainer.achievements" :key="i" class="line-row">
      <input v-model="c.trainer.achievements[i]" maxlength="200" placeholder="Например: звание, турнир, год" :aria-label="'Достижение ' + (i + 1)">
      <button type="button" class="danger sq" aria-label="Удалить" @click="removeAch(i)">✕</button>
    </div>
    <button type="button" class="btn btn-sm btn-ghost" @click="addAch">+ Добавить достижение</button>

    <div class="f" style="margin-top:22px">Принципы тренера <em>(карточки «как проходят тренировки»)</em></div>
    <PairList :items="c.trainer.principles" ph-a="Принцип" ph-b="Пояснение" :max="6" add-label="+ Добавить принцип" />
    <div class="f" style="margin-top:22px">Цифры <em>(анимированные счётчики: «15+» — «лет на татами»)</em></div>
    <PairList :items="c.trainer.stats" k-a="value" k-b="label" ph-a="Число, напр. 15+" ph-b="Подпись, напр. лет в дзюдо" :max-a="12" :max-b="60" :max="6" add-label="+ Добавить цифру" />

    <h2>Первый экран</h2>
    <div class="age-box">
      <label class="check"><input v-model="c.hero.kimono" type="checkbox"> Показывать кимоно (справа и большой контур на фоне)</label>
      <label class="check"><input v-model="c.hero.spinner" type="checkbox"> Показывать крутящиеся кольца и круглую надпись вокруг кимоно</label>
      <p class="hint">Если загружен свой фон первого экрана, кимоно можно выключить, чтобы оно не закрывало фото. Фон загружается во вкладке «Фотографии».</p>
    </div>

    <h2>Объявление на сайте</h2>
    <div class="age-box">
      <label class="check"><input v-model="c.announcement.enabled" type="checkbox"> Показывать полоску объявления над шапкой сайта</label>
      <label class="f" style="margin-top:12px">Текст (до 200 знаков)<input v-model="c.announcement.text" maxlength="200" placeholder="Например: Открыт набор в новые группы"></label>
      <label class="f">Ссылка (необязательно)<input v-model="c.announcement.link" type="url" placeholder="https://…"></label>
      <p class="hint">Для акций, переноса тренировок, набора в группы. Выключите флажок, чтобы убрать полоску.</p>
    </div>

    <h2>Возраст при записи</h2>
    <div class="age-box">
      <p class="hint">Допустимый возраст, который вводит посетитель в форме. Всё вне диапазона (01, 02, 99…) форма не пропустит.</p>
      <div class="age-range">
        от <input v-model.number="c.signup.ageMin" type="number" min="1" max="99" inputmode="numeric" required aria-label="Минимальный возраст"> до
        <input v-model.number="c.signup.ageMax" type="number" min="1" max="99" inputmode="numeric" required aria-label="Максимальный возраст"> лет
      </div>
      <p v-if="rangeBad" class="field-msg">Минимум не может быть больше максимума.</p>
    </div>

    <h2>Расписание и группы</h2>
    <p class="hint">Посетитель нажимает на строку расписания и попадает в форму записи уже с этой группой. Возраст группы (от и до) необязателен: если пусто, действует общий диапазон выше.</p>
    <div class="sched-head" aria-hidden="true"><span>День</span><span>Время</span><span>Группа</span><span>Возраст от</span><span>до</span><span></span></div>
    <div v-for="(r, i) in c.schedule" :key="r.id || i" class="sched-row">
      <input v-model="r.day" placeholder="День" maxlength="40" aria-label="День">
      <input v-model="r.time" placeholder="Время, напр. 18:00 – 19:30" maxlength="40" aria-label="Время">
      <input v-model="r.group" placeholder="Группа" maxlength="80" aria-label="Группа">
      <input v-model.number="r.ageMin" type="number" min="1" max="99" inputmode="numeric" placeholder="от" aria-label="Минимальный возраст группы">
      <input v-model.number="r.ageMax" type="number" min="1" max="99" inputmode="numeric" placeholder="до" aria-label="Максимальный возраст группы">
      <div class="row-btns">
        <button type="button" :disabled="i === 0" aria-label="Выше" @click="moveRow(i, -1)">↑</button>
        <button type="button" :disabled="i === c.schedule.length - 1" aria-label="Ниже" @click="moveRow(i, 1)">↓</button>
        <button type="button" class="danger" aria-label="Удалить строку" @click="removeRow(i)">✕</button>
      </div>
    </div>
    <button type="button" class="btn btn-sm btn-ghost" @click="addRow">+ Добавить занятие</button>

    <h2>Локация</h2>
    <label class="f">Адрес зала <em>(карта Google Maps подставится сама)</em>
      <input v-model="c.location.address" maxlength="250" placeholder="Город, улица, дом"></label>

    <h2>Контакты</h2>
    <div class="grid2">
      <label class="f">Instagram (ссылка)<input v-model="c.contacts.instagram" type="url" placeholder="https://www.instagram.com/…"></label>
      <label class="f">Telegram (ссылка)<input v-model="c.contacts.telegram" type="url" placeholder="https://t.me/…"></label>
      <label class="f">Телефон<input v-model="c.contacts.phone" type="tel" maxlength="30" placeholder="+998 …"></label>
    </div>

    <div class="savebar"><button class="btn btn-red">Сохранить изменения</button></div>
  </form>
</template>
