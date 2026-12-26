// Numbers as words.

const number = (value, digits = 0) =>
  Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** $1,234 with a true minus sign, joined so a line never breaks after it. */
export function dollars(value, digits = 0) {
  const text = number(value, digits);
  const zero = Number(text.replaceAll(',', '')) === 0;
  return `${value < 0 && !zero ? '\u2212\u2060' : ''}$${text}`;
}

/** The same with a plus for gains. */
export function signed(value, digits = 0) {
  const text = dollars(value, digits);
  return value > 0 && /[1-9]/.test(text) ? `+${text}` : text;
}

/** Cents for small amounts, whole dollars for large ones. */
export const precise = (value) => signed(value, Math.abs(value) < 100 ? 2 : 0);

export const limit = (value) => (Number.isFinite(value) ? signed(value) : 'No Limit');
export const percent = (value, digits = 0) => `${number(value * 100, digits)}%`;
export const stock = (value) => `$${number(value, 2)}`;

/** Green for a gain, red for a loss, plain for zero. */
export const tone = (value) => (Math.abs(value) < 0.5 ? '' : value > 0 ? 'up' : 'down');

export function dayName(day, span) {
  if (day <= 0) return 'Today';
  return day >= span ? 'Expiration' : `Day ${Math.floor(day)}`;
}
