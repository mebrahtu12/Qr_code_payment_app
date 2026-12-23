import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from './sms.service';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly smsService: SmsService,
    private readonly configService: ConfigService,
  ) {}

  private hashCode(userId: string, code: string): string {
    const secret = this.configService.get<string>('OTP_SECRET');

    if (!secret) {
      throw new Error('OTP_SECRET is missing from environment variables.');
    }

    return createHmac('sha256', secret)
      .update(`${userId}:PHONE_VERIFICATION:${code}`)
      .digest('hex');
  }

  async sendPhoneVerification(userId: string, phone: string) {
    const now = new Date();

    const cooldown = Number(
      this.configService.get('OTP_RESEND_COOLDOWN_SECONDS') ?? 60,
    );

    const maxRequests = Number(
      this.configService.get('OTP_MAX_REQUESTS_PER_HOUR') ?? 5,
    );

    const expiryMinutes = Number(
      this.configService.get('OTP_EXPIRY_MINUTES') ?? 5,
    );

    const latest = await this.prisma.otpVerification.findFirst({
      where: {
        userId,
        purpose: 'PHONE_VERIFICATION',
      },
      orderBy: { createdAt: 'desc' },
    });

    if (
      latest &&
      now.getTime() - latest.createdAt.getTime() < cooldown * 1000
    ) {
      throw new HttpException(
        'Your message here',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

    const requestCount = await this.prisma.otpVerification.count({
      where: {
        userId,
        purpose: 'PHONE_VERIFICATION',
        createdAt: { gte: oneHourAgo },
      },
    });

    if (requestCount >= maxRequests) {
      throw new HttpException(
        'Your message here',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const code = randomInt(100000, 1000000).toString();

    const codeHash = this.hashCode(userId, code);

    await this.prisma.otpVerification.updateMany({
      where: {
        userId,
        purpose: 'PHONE_VERIFICATION',
        consumedAt: null,
      },
      data: { consumedAt: now },
    });

    const otp = await this.prisma.otpVerification.create({
      data: {
        userId,
        purpose: 'PHONE_VERIFICATION',
        codeHash,
        expiresAt: new Date(now.getTime() + expiryMinutes * 60 * 1000),
      },
    });

    try {
      await this.smsService.sendOtp(phone, code);
    } catch (error) {
      await this.prisma.otpVerification.update({
        where: { id: otp.id },
        data: { consumedAt: new Date() },
      });

      throw error;
    }
  }

  async resendPhoneVerification(phone: string) {
    const user = await this.prisma.user.findUnique({
      where: { phone },
    });

    // Avoid revealing whether a phone number is registered.
    if (!user || user.phoneVerifiedAt) {
      return {
        message: 'If the account requires verification, an OTP will be sent.',
      };
    }

    await this.sendPhoneVerification(user.id, phone);

    return {
      message: 'If the account requires verification, an OTP will be sent.',
    };
  }

  async verifyPhone(phone: string, code: string) {
    const user = await this.prisma.user.findUnique({
      where: { phone },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid or expired OTP.');
    }

    if (user.phoneVerifiedAt) {
      throw new BadRequestException('Phone number is already verified.');
    }

    const otp = await this.prisma.otpVerification.findFirst({
      where: {
        userId: user.id,
        purpose: 'PHONE_VERIFICATION',
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp) {
      throw new UnauthorizedException('Invalid or expired OTP.');
    }

    if (otp.expiresAt.getTime() <= Date.now()) {
      await this.prisma.otpVerification.update({
        where: { id: otp.id },
        data: { consumedAt: new Date() },
      });

      throw new UnauthorizedException('OTP has expired. Request a new one.');
    }

    if (otp.attempts >= otp.maxAttempts) {
      await this.prisma.otpVerification.update({
        where: { id: otp.id },
        data: { consumedAt: new Date() },
      });

      throw new UnauthorizedException('Too many incorrect attempts.');
    }

    const submittedHash = this.hashCode(user.id, code);

    const matches = timingSafeEqual(
      Buffer.from(otp.codeHash, 'hex'),
      Buffer.from(submittedHash, 'hex'),
    );

    if (!matches) {
      const nextAttempts = otp.attempts + 1;

      await this.prisma.otpVerification.update({
        where: { id: otp.id },
        data: {
          attempts: { increment: 1 },
          ...(nextAttempts >= otp.maxAttempts
            ? { consumedAt: new Date() }
            : {}),
        },
      });

      throw new UnauthorizedException('Incorrect OTP.');
    }

    // Atomically consume the OTP so it cannot be reused.
    const consumed = await this.prisma.otpVerification.updateMany({
      where: {
        id: otp.id,
        consumedAt: null,
        attempts: { lt: otp.maxAttempts },
      },
      data: { consumedAt: new Date() },
    });

    if (consumed.count !== 1) {
      throw new UnauthorizedException('OTP has already been used.');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        phoneVerifiedAt: new Date(),
        status: 'ACTIVE',
      },
    });

    return {
      message: 'Phone number verified successfully. Your account is active.',
    };
  }
}
