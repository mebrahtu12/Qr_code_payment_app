import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendOtp(phone: string, code: string): Promise<void> {
    const environment =
      this.configService.get<string>('NODE_ENV') ?? 'production';
    if (environment === 'production') {
      throw new ServiceUnavailableException(
        'SMS provider has not been configured yet.',
      );
    }

    // Development only. Never log OTP codes in production.
    this.logger.warn(`[DEVELOPMENT OTP] Phone: ${phone}, Code: ${code}`);
  }
}
