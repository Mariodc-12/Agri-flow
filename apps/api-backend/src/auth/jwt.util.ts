import * as jwt from 'jsonwebtoken';

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) {
    throw new Error('JWT_SECRET must be set (at least 16 characters).');
  }
  return s;
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, secret(), { expiresIn: '30d' });
}

export function verifyToken(token: string): { sub: string } {
  return jwt.verify(token, secret()) as { sub: string };
}
