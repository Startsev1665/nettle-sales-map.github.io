import { normalizeSales } from './normalize-sales.js';
export async function loadSales({ url, signal }) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { code: 'http', params: { status: response.status } });
  if (!globalThis.Papa) throw Object.assign(new Error('CSV library unavailable'), { code: 'csvLibrary' });
  const parsed = globalThis.Papa.parse(await response.text(), { header: true, skipEmptyLines: 'greedy' });
  const required = ['Полное наименование заказчика', 'Координаты', 'Год поставки', 'NB', 'ND'];
  if (required.some(column => !parsed.meta.fields?.includes(column))) throw Object.assign(new Error('Missing CSV columns'), { code: 'csvColumns' });
  if (parsed.errors.length) throw Object.assign(new Error(parsed.errors[0].message), { code: 'csvInvalid' });
  return normalizeSales(parsed.data);
}
