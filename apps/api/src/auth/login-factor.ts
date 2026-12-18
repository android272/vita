/**
 * One step of login. Password is the only factor in Phase 1.
 * A later TOTP factor implements this same interface and is added to the
 * list. A session is created only after every required factor accepts.
 */
export interface LoginSubject {
  passwordHash: string;
}

export interface LoginProof {
  password: string;
  /**
   * A later factor reads its own field here. Password login reads `password`.
   * Callers must not log this object.
   */
  [key: string]: unknown;
}

export class InvalidCredentialsError extends Error {
  constructor() {
    super('Invalid credentials.');
    this.name = 'InvalidCredentialsError';
  }
}

export interface LoginFactor {
  readonly id: string;
  isRequired(subject: LoginSubject): boolean;
  verify(subject: LoginSubject, proof: LoginProof): Promise<void>;
}

export const LOGIN_FACTORS = Symbol('LOGIN_FACTORS');

export async function verifyLoginFactors(
  factors: readonly LoginFactor[],
  subject: LoginSubject,
  proof: LoginProof,
): Promise<void> {
  for (const factor of factors) {
    if (!factor.isRequired(subject)) {
      continue;
    }
    await factor.verify(subject, proof);
  }
}
