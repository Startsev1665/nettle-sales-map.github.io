import { parsePeriod } from '../domain/delivery-period.js';
import { products } from '../config.js';
import { parseNotesCell } from './sales-store.js';
const text = value => String(value ?? '').trim();
export function normalizeSales(rows) {
  const issues = [];
  const records = rows.map((row, index) => {
    const id = `row-${index + 2}`;
    const issue = code => issues.push({ row: index + 2, code });
    const rawCoordinates = text(row['Координаты']);
    const pair = rawCoordinates.split(',').map(Number);
    const coordinates = rawCoordinates && pair.length === 2 && rawCoordinates.split(',').every(value => value.trim() !== '') && pair.every(Number.isFinite)
      && Math.abs(pair[0]) <= 90 && Math.abs(pair[1]) <= 180 ? pair : null;
    if (!coordinates) issue('invalid-coordinates');
    const counts = Object.fromEntries(products.map(product => {
      const value = Number(text(row[product.column]));
      if (!Number.isFinite(value) || value < 0) issue(`invalid-${product.id}`);
      return [product.id, Number.isFinite(value) && value >= 0 ? value : 0];
    }));
    const usageLabel = text(row['Использование']);
    const usage = ({ 'активное': 'active', 'нейтральное': 'neutral', 'негативное': 'negative' })[usageLabel.toLowerCase()] ?? 'unknown';
    const deliveryPeriod = parsePeriod(row['Год поставки']);
    if (deliveryPeriod.startYear === null) issue('unknown-period');
    function readLinks(column) {
      const links = new Set();
      for (const raw of text(row[column]).split(/\s+/).filter(Boolean)) {
        try {
          const url = new URL(raw);
          if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
          links.add(url.href);
        } catch { issue('invalid-url'); }
      }
      return [...links];
    }
    const address = text(row['Адрес']);
    const rawSegment = text(row['Сегмент']);
    const segment = rawSegment.toLowerCase() === 'назначить' ? '' : rawSegment;
    const links = [...new Set([...readLinks('Фото/видео'), ...readLinks('Соцсети')])];
    const photos = readLinks('Фото проекта');
    return { id, customerName: text(row['Полное наименование заказчика']), segment,
      address, city: text(row['Город']), region: text(row['Область']), partner: text(row['Партнёр']),
      coordinates, coordinatesAreRelative: text(row['Координаты приблизительны']) === '1',
      products: counts, content: text(row['Контент']), description: text(row['Описание проекта']),
      photos, photo: photos[0] || '',
      clientLinks: readLinks('Ссылка'), usage, usageLabel, deliveryPeriod, links,
      notes: parseNotesCell(row['Заметки менеджера'], id) };
  });
  return { records, issues };
}
