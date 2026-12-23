import { Injectable, InternalServerErrorException } from '@nestjs/common';

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';

@Injectable()
export class QrTokenService {
  private getEncryptionKey(): Buffer {
    const key = process.env.QR_TOKEN_ENCRYPTION_KEY;

    if (!key) {
      throw new InternalServerErrorException(
        'QR token encryption key is not configured.',
      );
    }

    const buffer = Buffer.from(key, 'base64');

    if (buffer.length !== 32) {
      throw new InternalServerErrorException(
        'QR token encryption key must decode to exactly 32 bytes.',
      );
    }

    return buffer;
  }

  generateToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  encryptToken(token: string): string {
    const key = this.getEncryptionKey();
    const iv = randomBytes(12);

    const cipher = createCipheriv('aes-256-gcm', key, iv);

    const encrypted = Buffer.concat([
      cipher.update(token, 'utf8'),
      cipher.final(),
    ]);

    const authTag = cipher.getAuthTag();

    return [
      iv.toString('base64'),
      authTag.toString('base64'),
      encrypted.toString('base64'),
    ].join('.');
  }

  decryptToken(encryptedToken: string): string {
    const parts = encryptedToken.split('.');

    if (parts.length !== 3) {
      throw new InternalServerErrorException(
        'Stored QR token has an invalid format.',
      );
    }

    const [ivPart, authTagPart, encryptedPart] = parts;

    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.getEncryptionKey(),
      Buffer.from(ivPart, 'base64'),
    );

    decipher.setAuthTag(Buffer.from(authTagPart, 'base64'));

    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encryptedPart, 'base64')),
      decipher.final(),
    ]);

    return decrypted.toString('utf8');
  }
}
