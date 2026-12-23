import { isSunday, seoulDate } from '../src/utils/sundays.js';
import { validEndpoint } from './pushEndpoint.js';

export function manualTTL(createdAt, now) {
  const date = seoulDate(now);
  if (!isSunday(date) || createdAt > now.getTime() || !Number.isFinite(createdAt) ||
      seoulDate(new Date(createdAt)) !== date) return 0;
  const end = Math.min(createdAt + 3600000, Date.parse(date+'T00:00:00+09:00') + 86400000);
  return Math.max(0, Math.floor((end - now.getTime()) / 1000));
}

export function manualRecipients(job, groups, devices) {
  const matched = new Map(groups.filter(g=>g.year===job.year && ['part1','part2'].includes(g.departmentId))
    .map(g=>[g.id,g.teacherId]));
  const targets = job.targets.filter(t=>t?.teacherId && matched.get(t.id)===t.teacherId);
  const ids = new Set(targets.map(t=>t.teacherId));
  const unique = new Map();
  for (const d of devices) {
    if (ids.has(d.uid) && validEndpoint(d.endpoint)) unique.set(d.endpoint,d);
  }
  const recipients = [...unique.values()];
  const reached = new Set(recipients.map(d=>d.uid));
  return {recipients, missing:job.targets.length-targets.filter(t=>reached.has(t.teacherId)).length};
}
