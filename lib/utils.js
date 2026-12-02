export function cn(...classes) {
  return classes.filter(Boolean).join(' ');
}

export function slugify(value = '') {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
