const subjectHueByName = new Map([
  ["am", 24],
  ["bwm", 46],
  ["cabs_1", 68],
  ["cabs_4a", 90],
  ["d", 112],
  ["dbi1", 134],
  ["dsai_1", 156],
  ["e1y", 178],
  ["nscs_1", 200],
  ["pos1", 222],
  ["pre", 244],
  ["rk", 266],
  ["wir3", 288],
  ["wmc_1", 310]
]);

export function subjectColorHue(subject) {
  const normalizedSubject = typeof subject === "string"
    ? subject.trim().toLocaleLowerCase("de-AT")
    : "";
  if (subjectHueByName.has(normalizedSubject)) {
    return subjectHueByName.get(normalizedSubject);
  }

  let hash = 2166136261;
  for (let index = 0; index < normalizedSubject.length; index += 1) {
    hash ^= normalizedSubject.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  hash ^= hash >>> 16;
  return 24 + ((hash >>> 0) / 4294967296) * 290;
}
