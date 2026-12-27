'use strict';
// Made-up titles with drawn posters for `npm run dev`, enough of them to scroll through.
const names = ['Тихая гавань', 'Последний трамвай', 'Соль и пепел', 'Дом у маяка', 'Северный ветер', 'Город без окон', 'Хранитель часов', 'Белая тень', 'Стеклянный лес', 'Дорога на восток', 'Третий звонок', 'Подводное течение', 'Лунный календарь', 'Письма с фронта', 'Медная гора', 'Ночная смена', 'Человек из архива', 'Сад камней', 'Красный причал', 'Зимний экспресс', 'Очень длинное название, которое никак не помещается под плакатом', 'Обратный отсчёт', 'Песчаный замок', 'Осенний марафон 2'];
const original = ['Quiet Harbor', 'The Last Tram', 'Salt and Ash', 'House by the Lighthouse', 'North Wind', 'A City Without Windows', 'Keeper of Hours', 'White Shadow', 'Glass Forest', 'The Road East', 'Third Bell', 'Undertow', 'Moon Calendar', 'Letters from the Front', 'Copper Mountain', 'Night Shift', 'The Archive Man', 'Garden of Stones', 'Red Pier', 'Winter Express', 'A Very Long Title That Never Fits Under Its Poster', 'Countdown', 'Sandcastle', 'Autumn Marathon 2'];
const genres = ['Драмы', 'Комедии', 'Триллеры', 'Фантастика'];
const poster = index => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><defs><linearGradient id="g" x2=".4" y2="1"><stop stop-color="hsl(${index * 47 % 360},45%,48%)"/><stop offset="1" stop-color="hsl(${(index * 47 + 50) % 360},50%,14%)"/></linearGradient></defs><rect width="300" height="450" fill="url(#g)"/><circle cx="${60 + index * 37 % 190}" cy="${90 + index * 23 % 120}" r="${28 + index % 4 * 12}" fill="hsl(${(index * 47 + 180) % 360},60%,75%)" opacity=".75"/><path d="M0 ${300 + index % 5 * 14} L90 ${230 + index % 7 * 12} L170 ${310 - index % 6 * 9} L300 ${220 + index % 4 * 22} V450 H0z" fill="#0008"/></svg>`);

const titles = Array.from({ length: names.length * 3 }, (_, index) => {
  const id = String(1000 + index), isSeries = index % 3 === 1, name = index % names.length, part = Math.floor(index / names.length);
  return {
    id, url: `https://hdrezka-home.tv/${isSeries ? 'series' : 'films'}/${id}-demo.html`,
    title: names[name] + (part ? ` ${part + 1}` : ''), originalTitle: original[name] + (part ? ` ${part + 1}` : ''),
    type: isSeries ? 'series' : 'movie', meta: `${2026 - index % 9}, США, ${genres[index % genres.length]}`,
    // Every tenth one has no poster, as on the site.
    ...(index % 10 === 9 ? {} : { poster: poster(index) }), ...(index % 5 === 4 ? {} : { rating: (5 + index * 7 % 45 / 10).toFixed(1) }),
    ...(index % 4 === 3 ? {} : { voices: 'uk' }),
  };
});
module.exports = { titles };
