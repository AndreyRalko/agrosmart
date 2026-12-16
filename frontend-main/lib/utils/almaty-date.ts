// Даты для интерфейса с фиксированными локалью и часовым поясом: одинаковый текст
// на сервере и в браузере, независимо от TZ машины и ICU (иначе — ошибка гидратации).

const TZ = 'Asia/Almaty';

/** Сегодня в Алматы как дд.мм.гггг. */
export function todayAlmatyRu(): string {
  return new Date().toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TZ });
}

/** Сегодня в Алматы как гггг-мм-дд (для <input type="date">). */
export function todayAlmatyIso(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: TZ });
}
