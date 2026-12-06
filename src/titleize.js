export function titleize(str) {
  if (typeof str !== 'string') {
    throw new TypeError('titleize expects a string');
  }
  if (str === '') return '';
  return str
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}
