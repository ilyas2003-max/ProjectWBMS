/** "Chrome on Android" from what the browser says about itself. A hint for people, not proof: it can be faked. */
export function deviceName(userAgent: string | null): string {
  const ua = userAgent ?? '';
  const find = (list: [RegExp, string][]) => list.find(([r]) => r.test(ua))?.[1];
  // Order matters: Edge, Opera and Samsung also say Chrome, Chrome also says Safari, and Android also says Linux.
  const browser = find([[/Edg/, 'Edge'], [/OPR|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']]);
  const system = find([[/Android/, 'Android'], [/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Windows/, 'Windows'], [/Mac OS/, 'Mac'], [/Linux/, 'Linux']]);
  return browser && system ? `${browser} on ${system}` : browser ?? system ?? 'Unknown device';
}
