// Keep the existing rupee fields, but validate and calculate in integer paise.
export function paise(value) {
  if (!['number', 'string'].includes(typeof value)) return null;
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
}
