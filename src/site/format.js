// Pure text helpers for the portfolio content. No imports.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// '12/2025' -> 'Dec 2025'
export function monthYear(value) {
  const m = /^(\d{1,2})\/(\d{4})$/.exec(String(value || '').trim());
  if (!m) return String(value || '');
  const month = MONTHS[Number(m[1]) - 1];
  return month ? `${month} ${m[2]}` : String(value);
}

// ('12/2025', null) -> 'Dec 2025 – now' (en dash)
export function dateRange(start, end) {
  return `${monthYear(start)} – ${end ? monthYear(end) : 'now'}`;
}

// 'https://www.linkedin.com/in/x/' -> 'linkedin.com/in/x'
export function bareUrl(href) {
  return String(href || '')
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '');
}

export function joinCats(cats, sep = ' · ') {
  return (cats || []).join(sep);
}
