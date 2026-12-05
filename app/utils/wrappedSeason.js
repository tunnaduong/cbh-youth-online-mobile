/**
 * CBH Wrapped / Recap is automatically active throughout December in Vietnam time
 * (Asia/Ho_Chi_Minh, UTC+7) and hides automatically from January 1 onward.
 */

function getVietnamDateParts(date = new Date()) {
  const target = date instanceof Date ? date : new Date(date);
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).formatToParts(target);
    const map = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = Number(p.value);
    }
    if (map.year && map.month) {
      return { year: map.year, month: map.month, day: map.day || 1 };
    }
  } catch {}

  const utcMs = target.getTime() + 7 * 60 * 60 * 1000;
  const vn = new Date(utcMs);
  return {
    year: vn.getUTCFullYear(),
    month: vn.getUTCMonth() + 1,
    day: vn.getUTCDate(),
  };
}

export function getWrappedYear(date = new Date()) {
  return getVietnamDateParts(date).year;
}

export function isWrappedSeason(date = new Date()) {
  return getVietnamDateParts(date).month === 12;
}
