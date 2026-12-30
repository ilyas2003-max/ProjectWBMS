import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const derive = (pin: string, salt: Buffer) => new Promise<Buffer>((ok, fail) => {
  scrypt(pin, salt, 32, (e, key) => (e ? fail(e) : ok(key)));
});

export const isPin = (v: string) => /^\d{4}$/.test(v);

export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(pin, salt)).toString('hex')}`;
}

export async function checkPin(pin: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(':');
  return timingSafeEqual(await derive(pin, Buffer.from(salt, 'hex')), Buffer.from(key, 'hex'));
}

/** "+91 94460 12345" -> "9446012345"; null when it is not a 10-digit number. */
export function normalPhone(v: string): string | null {
  const d = v.replace(/\D/g, '').replace(/^(?:0|91)(?=\d{10}$)/, '');
  return /^\d{10}$/.test(d) ? d : null;
}
