const pad = (n: number) => String(n).padStart(2, '0');

// Date -> "DD/MM/YYYY"
export const dateToDob = (d: Date) =>
  `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

// "DD/MM/YYYY" -> Date, or null if not a real calendar date
export const dobToDate = (value: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!m) return null;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(year, month - 1, day);
  return date.getDate() === day && date.getMonth() === month - 1 ? date : null;
};

// Real calendar date, in the past, after 1900
export const isValidDob = (value: string) => {
  const date = dobToDate(value);
  return !!date && date.getFullYear() > 1900 && date < new Date();
};
