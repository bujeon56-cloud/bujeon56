function iso(date) { return date.toISOString().slice(0,10); }
function calendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const date=new Date(value+'T00:00:00Z');
  return Number.isNaN(date.getTime()) || iso(date)!==value ? null : date;
}
export function attendanceDateInYear(year, value, offsetDays = 0) {
  const date = calendarDate(value);
  if (!date || date.getUTCFullYear() !== Number(year)) return '';
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.getUTCFullYear() === Number(year) ? iso(date) : '';
}
export function isSunday(value) { const date=calendarDate(value);return !!date && date.getUTCDay()===0; }
export function sundaysInYear(year) {
  const text=String(year);
  if (!/^[12]\d{3}$/.test(text)) return [];
  const date=new Date(text+'-01-01T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+(7-date.getUTCDay())%7);
  const dates=[];
  while(String(date.getUTCFullYear())===text){dates.push(iso(date));date.setUTCDate(date.getUTCDate()+7);}
  return dates;
}
export function sundayForYear(year,preferred) {
  const dates=sundaysInYear(year);
  if(dates.includes(preferred))return preferred;
  if(calendarDate(preferred) && preferred.slice(0,4)===String(year))return dates.filter(date=>date<=preferred).at(-1)||dates[0];
  return dates[0]||'';
}
export function seoulDate(date=new Date()) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const part=type=>parts.find(part=>part.type===type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function isPastYear(year, date = new Date()) {
  return Number(year) < Number(seoulDate(date).slice(0, 4));
}
export function defaultMonthForYear(year, date = new Date()) {
  const today = seoulDate(date);
  return String(year) === today.slice(0, 4) ? Number(today.slice(5, 7)) : 1;
}
export function recentSunday(date=new Date()) {
  const calendar=calendarDate(seoulDate(date));
  calendar.setUTCDate(calendar.getUTCDate()-calendar.getUTCDay());
  return iso(calendar);
}
