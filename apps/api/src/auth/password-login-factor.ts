import { Injectable } from '@nestjs/common';
import {
  InvalidCredentialsError,
  type LoginFactor,
  type LoginProof,
  type LoginSubject,
} from './login-factor.js';
import { PasswordHasher } from './password-hasher.js';

/** Password factor. It is always required. */
@Injectable()
export class PasswordLoginFactor implements LoginFactor {
  readonly id = 'password';

  constructor(private readonly passwords: PasswordHasher) {}

  isRequired(_subject: LoginSubject): boolean {
    return true;
  }

  async verify(subject: LoginSubject, proof: LoginProof): Promise<void> {
    const matches = await this.passwords.verify(
      subject.passwordHash,
      proof.password,
    );
    if (!matches) {
      throw new InvalidCredentialsError();
    }
  }
}
