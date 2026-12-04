export const FIRST_MONTHLY_SEASON = 202612;

export function isMonthlySeason(code) {
  return Number.isInteger(code) &&
    code >= FIRST_MONTHLY_SEASON &&
    code % 100 >= 1 && code % 100 <= 12;
}

export function monthlySeasonLabel(code) {
  if (!isMonthlySeason(code)) return null;
  const year = Math.floor(code / 100);
  const month = code % 100;
  const firstYear = Math.floor(FIRST_MONTHLY_SEASON / 100);
  const firstMonth = FIRST_MONTHLY_SEASON % 100;
  return `S${(year - firstYear) * 12 + month - firstMonth + 1}`;
}
