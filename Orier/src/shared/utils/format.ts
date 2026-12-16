/** 12400 -> "12.4K" */
export const formatCount = (n: number) =>
  n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${+(n / 1000).toFixed(1)}K` : String(n);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "01/03/2023" -> "Mar 2023"; '' -> "Present" */
export const formatMonth = (dmy: string) => {
  const m = /^\d{2}\/(\d{2})\/(\d{4})$/.exec(dmy);
  return m ? `${MONTHS[Number(m[1]) - 1]} ${m[2]}` : 'Present';
};

/** "16:00" -> "04:00 PM" */
export const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/** Networking event schedule: "Daily 04:00 PM", "Every Mon 04:00 PM", "12 Jan 04:00 PM" (India time). */
export const formatSchedule = (e: { cadence: string; time: string; weekday: number | null; date: string | null }) => {
  if (e.cadence === 'daily') return `Daily ${clock(e.time)}`;
  if (e.cadence === 'weekly') return `Every ${DAYS[e.weekday ?? 0]} ${clock(e.time)}`;
  const [, mo, d] = (e.date ?? '').split('-').map(Number);
  return `${d} ${MONTHS[(mo ?? 1) - 1]} ${clock(e.time)}`;
};

/** "now", "5m", "3h", "2d", then "12 Jan" */
export const timeAgo = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

/** "10:42 AM" */
export const timeOfDay = (iso: string) => {
  const d = new Date(iso);
  return clock(`${d.getHours()}:${d.getMinutes()}`);
};
