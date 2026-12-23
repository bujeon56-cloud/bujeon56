import { isSunday, seoulDate } from '../src/utils/sundays.js';
import { validEndpoint } from './pushEndpoint.js';

const slots = new Map([
  ['45 1 * * 0', 1], ['0 2 * * 0', 1],
  ['45 3 * * 0', 2], ['0 4 * * 0', 2],
]);

export function reminderDelay(now, schedule) {
  const part = slots.get(schedule);
  if (!part || !isSunday(seoulDate(now))) return null;
  const hour = part === 1 ? 11 : 13;
  const start = Date.parse(seoulDate(now) + 'T' + hour + ':00:00+09:00');
  const delay = start - now.getTime();
  if (delay > (schedule.startsWith('45 ') ? 15 * 60000 : 0) || delay <= -60000) return null;
  return Math.max(0, delay);
}

export function reminderWindow(now, schedule) {
  if (reminderDelay(now, schedule) !== 0) return null;
  const date = seoulDate(now);
  const part = slots.get(schedule);
  return { year: date.slice(0,4), date, departmentId: 'part' + part, part };
}

export async function runReminders(window, groups, devices, { claim, send, expired }) {
  const result = { accepted: 0, skipped: 0, failed: 0 };
  if (!window) return result;
  const targets = devices.flatMap(device => groups.filter(g => g.year === window.year && g.departmentId === window.departmentId
      && g.id === device.id && g.teacherId && g.teacherId === device.uid).map(group => ({group, device})));
  async function notify({group, device}) {
    if (!validEndpoint(device.endpoint)) return;
    const data = {year:window.year, date:window.date, groupId:group.id, device:device.device};
    if (!await claim(data)) {
      result.skipped++;
      return;
    }
    try {
      const sent = await send(device, JSON.stringify({
        title: '소년부 ' + window.part + '부 출석부 안내',
        body: '오늘 출석 체크와 제출이 아직 안 됐어요. 출석부를 확인해 주세요.'
      }));
      if (sent === false) result.skipped++;
      else result.accepted++;
    } catch (error) {
      if ([404,410].includes(error.statusCode)) await expired(device);
      result.failed++;
    }
  }
  for (let i = 0; i < targets.length; i += 8) {
    await Promise.all(targets.slice(i, i + 8).map(notify));
  }
  return result;
}
