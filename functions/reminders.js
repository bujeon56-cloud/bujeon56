import { isSunday, seoulDate } from '../src/utils/sundays.js';
import { validEndpoint } from './pushEndpoint.js';

export function reminderWindow(now, schedule) {
  const date = seoulDate(now);
  const hour = (now.getUTCHours() + 9) % 24;
  const part = { '0 2 * * 0': 1, '0 4 * * 0': 2 }[schedule];
  if (!part || !isSunday(date) || hour !== (part === 1 ? 11 : 13)) return null;
  return { year: date.slice(0,4), date, departmentId: 'part' + part, part };
}

export async function runReminders(window, groups, devices, { claim, send, expired }) {
  const result = { accepted: 0, skipped: 0, failed: 0 };
  for (const device of devices) {
    const group = groups.find(g => g.year === window.year && g.departmentId === window.departmentId
      && g.teacherId && g.teacherId === device.uid);
    if (!group || !validEndpoint(device.endpoint)) continue;
    const data = {year:window.year, date:window.date, groupId:group.id, device:device.id};
    if (!await claim(data)) {
      result.skipped++;
      continue;
    }
    try {
      await send(device, JSON.stringify({
        title: '소년부 ' + window.part + '부 출석부 안내',
        body: '오늘 출석 체크와 제출이 아직 안 됐어요. 출석부를 확인해 주세요.'
      }));
      result.accepted++;
    } catch (error) {
      if ([404,410].includes(error.statusCode)) await expired(device);
      result.failed++;
    }
  }
  return result;
}
