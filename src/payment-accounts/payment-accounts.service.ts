import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { CreatePaymentAccountDto } from './dto/create-payment-account.dto';
import { UpdatePaymentAccountDto } from './dto/update-payment-account.dto';
import { ReceivingAccountStatus } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../generated/prisma/client';

@Injectable()
export class PaymentAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}
  // Register a new receiving account
  async create(userId: string, dto: CreatePaymentAccountDto) {
    const existingAccount = await this.prisma.receivingAccount.findFirst({
      where: {
        userId,
        provider: dto.provider,
        accountNumber: dto.accountNumber,
        status: {
          not: ReceivingAccountStatus.DISABLED,
        },
      },
    });

    if (existingAccount) {
      throw new BadRequestException(
        'This payment account is already registered.',
      );
    }

    return this.prisma.receivingAccount.create({
      data: {
        userId,
        provider: dto.provider,
        accountType: dto.accountType,
        accountName: dto.accountName.trim(),
        accountNumber: dto.accountNumber.trim(),
        bankName: dto.bankName?.trim(),
        status: ReceivingAccountStatus.PENDING,
        isDefault: false,
      },
      select: {
        id: true,
        provider: true,
        accountType: true,
        accountName: true,
        accountNumber: true,
        bankName: true,
        status: true,
        isDefault: true,
        createdAt: true,
      },
    });
  }

  // Get all accounts belonging to the logged-in user
  async findAll(userId: string) {
    return this.prisma.receivingAccount.findMany({
      where: { userId },
      select: {
        id: true,
        provider: true,
        accountType: true,
        accountName: true,
        accountNumber: true,
        bankName: true,
        status: true,
        isDefault: true,
        verifiedAt: true,
        createdAt: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // Get one account
  async findOne(userId: string, accountId: string) {
    const account = await this.prisma.receivingAccount.findFirst({
      where: {
        id: accountId,
        userId,
      },
    });

    if (!account) {
      throw new NotFoundException('Payment account not found.');
    }

    return account;
  }

  // Update account details
  async update(
    userId: string,
    accountId: string,
    dto: UpdatePaymentAccountDto,
  ) {
    const account = await this.findOne(userId, accountId);

    if (account.status !== ReceivingAccountStatus.PENDING) {
      throw new BadRequestException(
        'Only accounts pending verification can be updated.',
      );
    }

    return this.prisma.receivingAccount.update({
      where: { id: accountId },
      data: {
        ...dto,
        accountName: dto.accountName?.trim(),
        accountNumber: dto.accountNumber?.trim(),
        bankName: dto.bankName?.trim(),
      },
      select: {
        id: true,
        provider: true,
        accountType: true,
        accountName: true,
        accountNumber: true,
        bankName: true,
        status: true,
        isDefault: true,
      },
    });
  }

  // Set a verified account as the preferred account
  async setDefault(userId: string, accountId: string) {
    return this.prisma.$transaction(async (tx) => {
      const account = await tx.receivingAccount.findFirst({
        where: {
          id: accountId,
          userId,
        },
      });

      if (!account) {
        throw new NotFoundException('Payment account not found.');
      }

      if (account.status !== ReceivingAccountStatus.VERIFIED) {
        throw new BadRequestException(
          'Only verified accounts can be selected as the preferred account.',
        );
      }

      // Remove the previous preferred account.
      await tx.receivingAccount.updateMany({
        where: {
          userId,
          isDefault: true,
        },
        data: {
          isDefault: false,
        },
      });

      // Set the newly selected preferred account.
      const updatedAccount = await tx.receivingAccount.update({
        where: {
          id: accountId,
        },
        data: {
          isDefault: true,
        },
        select: {
          id: true,
          provider: true,
          accountType: true,
          accountName: true,
          status: true,
          isDefault: true,
        },
      });

      return {
        message: 'Preferred payment account updated successfully.',
        account: updatedAccount,
      };
    });
  }

  // Disable an account instead of permanently deleting financial records
  async disable(userId: string, accountId: string) {
    const account = await this.findOne(userId, accountId);

    if (account.status === ReceivingAccountStatus.DISABLED) {
      throw new BadRequestException('This account is already disabled.');
    }

    const activeQr = await this.prisma.qrCode.findFirst({
      where: {
        receivingAccountId: accountId,
        status: {
          in: ['AVAILABLE', 'PROCESSING'],
        },
      },
    });

    if (activeQr) {
      throw new ForbiddenException(
        'This account is assigned to an active QR transaction and cannot be disabled.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.receivingAccount.update({
        where: { id: accountId },
        data: {
          status: ReceivingAccountStatus.DISABLED,
          isDefault: false,
        },
      });

      // If this was the preferred account, leave no default selected.
      return {
        message: 'Payment account disabled successfully.',
      };
    });
  }
  async verifyAccount(accountId: string) {
    const account = await this.prisma.receivingAccount.findUnique({
      where: { id: accountId },
    });

    if (!account) {
      throw new NotFoundException('Payment account not found.');
    }

    if (account.status !== ReceivingAccountStatus.PENDING) {
      throw new BadRequestException(
        'Only accounts pending verification can be approved.',
      );
    }

    const updatedAccount = await this.prisma.receivingAccount.update({
      where: { id: accountId },
      data: {
        status: ReceivingAccountStatus.VERIFIED,
        verifiedAt: new Date(),
      },
      select: {
        id: true,
        userId: true,
        provider: true,
        accountType: true,
        accountName: true,
        status: true,
        verifiedAt: true,
      },
    });

    await this.notificationsService.create(
      updatedAccount.userId,
      NotificationType.ACCOUNT_VERIFIED,
      'Payment account verified',
      'Your payment account has been verified and can now be considered for receiving payouts.',
    );

    return updatedAccount;
  }

  async rejectAccount(accountId: string) {
    const account = await this.prisma.receivingAccount.findUnique({
      where: { id: accountId },
    });

    if (!account) {
      throw new NotFoundException('Payment account not found.');
    }

    if (account.status !== ReceivingAccountStatus.PENDING) {
      throw new BadRequestException(
        'Only accounts pending verification can be rejected.',
      );
    }

    const updatedAccount = await this.prisma.receivingAccount.update({
      where: { id: accountId },
      data: {
        status: ReceivingAccountStatus.REJECTED,
        isDefault: false,
      },
      select: {
        id: true,
        userId: true,
        provider: true,
        accountType: true,
        accountName: true,
        status: true,
      },
    });

    await this.notificationsService.create(
      updatedAccount.userId,
      NotificationType.ACCOUNT_REJECTED,
      'Payment account rejected',
      'Your payment account could not be verified. Please contact support for assistance.',
    );

    return updatedAccount;
  }

  async getPendingAccounts() {
    return this.prisma.receivingAccount.findMany({
      where: {
        status: ReceivingAccountStatus.PENDING,
      },
      select: {
        id: true,
        userId: true,
        provider: true,
        accountType: true,
        accountName: true,
        accountNumber: true,
        bankName: true,
        status: true,
        createdAt: true,
        user: {
          select: {
            name: true,
            phone: true,
            email: true,
          },
        },
      },
      orderBy: {
        createdAt: 'asc',
      },
    });
  }

  async findEligibleForPayout(userId: string) {
    return this.prisma.receivingAccount.findMany({
      where: {
        userId,
        status: ReceivingAccountStatus.VERIFIED,
      },
      select: {
        id: true,
        provider: true,
        accountType: true,
        accountName: true,
        accountNumber: true,
        bankName: true,
        isDefault: true,
        verifiedAt: true,
      },
      orderBy: [
        {
          isDefault: 'desc',
        },
        {
          createdAt: 'desc',
        },
      ],
    });
  }
}
