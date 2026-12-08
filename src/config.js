export const config = {
  dataUrl: new URL('../data.csv', import.meta.url),
  mapUrl: 'https://api-maps.yandex.ru/2.1/?apikey=wow&lang=ru_RU',
  vectorMapKey: '',
  mapTimeout: 20000,
  center: [55.607494, 74.913966], zoom: 4,
};
export const products = [
  { id: 'nb', column: 'NB', label: 'NettleBox', color: 'var(--product-nb)' },
  { id: 'nd', column: 'ND', label: 'NettleDesk', color: 'var(--product-nd)' },
];
