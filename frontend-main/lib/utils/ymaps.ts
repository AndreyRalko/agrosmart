/* eslint-disable @typescript-eslint/no-explicit-any */
// Загрузка Yandex Maps JS API 2.1 один раз на страницу (тот же скрипт, что и в YandexMap).

const SCRIPT_ID = 'yandex-maps-script';
let ready: Promise<any> | null = null;

export function loadYmaps(): Promise<any> {
  const w = window as unknown as { ymaps?: any };
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    const done = () => w.ymaps.ready(() => resolve(w.ymaps));
    if (w.ymaps) return done();
    let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = `https://api-maps.yandex.ru/2.1/?apikey=${process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY}&lang=ru_RU`;
      script.async = true;
      document.body.appendChild(script);
    }
    script.addEventListener('load', done);
    script.addEventListener('error', () => { ready = null; reject(new Error('Не удалось загрузить Яндекс.Карты')); });
  });
  return ready;
}
