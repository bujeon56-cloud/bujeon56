import { validEndpoint } from './pushEndpoint.js';

export function manualTTL(createdAt, now) {
  const age = now.getTime() - createdAt;
  if (!Number.isFinite(createdAt) || !Number.isFinite(age) || age < 0) return 0;
  return Math.max(0, Math.floor((3600000 - age) / 1000));
}

export function manualRecipients(job, groups, devices) {
  const matched = new Map(groups.filter(g=>g.year===job.year && ['part1','part2'].includes(g.departmentId))
    .map(g=>[g.id,g.teacherId]));
  const targets = job.targets.filter(t=>t?.teacherId && matched.get(t.id)===t.teacherId);
  const byGroup = new Map(devices.map(d=>[d.id,d]));
  const unique = new Map();
  let missing = job.targets.length;
  for (const target of targets) {
    const d = byGroup.get(target.id);
    if (d?.uid !== target.teacherId || !validEndpoint(d.endpoint)) continue;
    unique.set(d.endpoint,d);
    missing--;
  }
  return {recipients:[...unique.values()], missing};
}
