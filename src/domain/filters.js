import { periodYears } from './delivery-period.js';
import { products } from '../config.js';
export function filterOptions(records) {
  return { years: [...new Set(records.flatMap(record => periodYears(record.deliveryPeriod)))].sort((a,b) => a-b),
    segments: [...new Set(records.map(record => record.segment).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'ru')) };
}
export function initialFilters(options) {
  return { years: [...options.years], segments: [...options.segments], products: [...products.map(p => p.id), 'content'],
    usage: ['active', 'neutral', 'negative', 'unknown'], unknownPeriod: true, supply: 'all', query: '' };
}
export function selectVisibleSales(records, filters) {
  const query = filters.query.trim().toLocaleLowerCase('ru');
  return records.filter(record => {
    const years = periodYears(record.deliveryPeriod);
    return (years.length ? years.some(year => filters.years.includes(year)) : filters.unknownPeriod)
      && (record.segment ? filters.segments.includes(record.segment) : filters.segments.length > 0)
      && filters.products.some(id => id === 'content' ? Boolean(record.content) : record.products[id] > 0)
      && filters.usage.includes(record.usage)
      && (filters.supply === 'all' || (filters.supply === 'partner') === Boolean(record.partner))
      && (!query || [record.customerName, record.city, record.address, record.partner].some(value => value.toLocaleLowerCase('ru').includes(query)));
  });
}
