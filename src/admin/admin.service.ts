import {
  PaymentTransactionStatus,
  PaymentTransactionType,
  ReceivingAccountStatus,
  UserStatus,
  UserRole,
  QrBatchStatus,
} from '../generated/prisma/client';
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { UpdatePaymentConfigurationDto } from './dto/update-payment-configuration.dto';
@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardStats() {
    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      pendingReceivingAccounts,
      verifiedReceivingAccounts,
      rejectedReceivingAccounts,
      disabledReceivingAccounts,
      totalQrBatches,
      totalQrCodes,
      availableQrCodes,
      redeemedQrCodes,
      expiredQrCodes,
      successfulCollections,
      successfulPayouts,
      successfulRefunds,
      transactionsRequiringReconciliation,
    ] = await Promise.all([
      this.prisma.user.count(),

      this.prisma.user.count({
        where: { status: UserStatus.ACTIVE },
      }),

      this.prisma.user.count({
        where: { status: UserStatus.SUSPENDED },
      }),

      this.prisma.receivingAccount.count({
        where: { status: ReceivingAccountStatus.PENDING },
      }),

      this.prisma.receivingAccount.count({
        where: { status: ReceivingAccountStatus.VERIFIED },
      }),

      this.prisma.receivingAccount.count({
        where: { status: ReceivingAccountStatus.REJECTED },
      }),

      this.prisma.receivingAccount.count({
        where: { status: ReceivingAccountStatus.DISABLED },
      }),

      this.prisma.qrBatch.count(),

      this.prisma.qrCode.count(),

      this.prisma.qrCode.count({
        where: { status: 'AVAILABLE' },
      }),

      this.prisma.qrCode.count({
        where: { status: 'REDEEMED' },
      }),

      this.prisma.qrCode.count({
        where: { status: 'EXPIRED' },
      }),

      this.prisma.paymentTransaction.count({
        where: {
          type: PaymentTransactionType.COLLECTION,
          status: PaymentTransactionStatus.SUCCEEDED,
        },
      }),

      this.prisma.paymentTransaction.count({
        where: {
          type: PaymentTransactionType.PAYOUT,
          status: PaymentTransactionStatus.SUCCEEDED,
        },
      }),

      this.prisma.paymentTransaction.count({
        where: {
          type: PaymentTransactionType.REFUND,
          status: PaymentTransactionStatus.SUCCEEDED,
        },
      }),

      this.prisma.paymentTransaction.count({
        where: {
          status: PaymentTransactionStatus.REQUIRES_RECONCILIATION,
        },
      }),
    ]);

    return {
      users: {
        total: totalUsers,
        active: activeUsers,
        suspended: suspendedUsers,
      },

      receivingAccounts: {
        pending: pendingReceivingAccounts,
        verified: verifiedReceivingAccounts,
        rejected: rejectedReceivingAccounts,
        disabled: disabledReceivingAccounts,
      },

      qr: {
        totalBatches: totalQrBatches,
        totalCodes: totalQrCodes,
        available: availableQrCodes,
        redeemed: redeemedQrCodes,
        expired: expiredQrCodes,
      },

      transactions: {
        successfulCollections,
        successfulPayouts,
        successfulRefunds,
        requiringReconciliation: transactionsRequiringReconciliation,
      },
    };
  }

  async getUsers(page = 1, limit = 20, search?: string) {
    const pageNumber = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNumber - 1) * pageSize;

    const normalizedSearch = search?.trim();

    const where = {
      role: UserRole.USER,
      ...(normalizedSearch
        ? {
            OR: [
              {
                name: {
                  contains: normalizedSearch,
                  mode: 'insensitive' as const,
                },
              },
              {
                email: {
                  contains: normalizedSearch,
                  mode: 'insensitive' as const,
                },
              },
              {
                phone: {
                  contains: normalizedSearch,
                },
              },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: {
          createdAt: 'desc',
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          createdAt: true,
        },
      }),

      this.prisma.user.count({ where }),
    ]);

    return {
      data: users,
      pagination: {
        page: pageNumber,
        limit: pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async suspendUser(userId: string, adminId: string) {
    if (userId === adminId) {
      throw new ForbiddenException(
        'You cannot suspend your own administrator account.',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User was not found.');
    }

    if (user.role !== UserRole.USER) {
      throw new ForbiddenException(
        'This operation is only allowed for regular users.',
      );
    }

    if (user.status === UserStatus.SUSPENDED) {
      throw new ConflictException('User is already suspended.');
    }

    const result = await this.prisma.user.updateMany({
      where: {
        id: userId,
        role: UserRole.USER,
        status: {
          not: UserStatus.SUSPENDED,
        },
      },
      data: {
        status: UserStatus.SUSPENDED,
      },
    });

    if (result.count !== 1) {
      throw new ConflictException(
        'User status changed. Please refresh and try again.',
      );
    }

    return {
      message: 'User suspended successfully.',
      userId,
    };
  }

  async activateUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User was not found.');
    }

    if (user.role !== UserRole.USER) {
      throw new ForbiddenException(
        'This operation is only allowed for regular users.',
      );
    }

    if (user.status !== UserStatus.SUSPENDED) {
      throw new ConflictException('Only suspended users can be activated.');
    }

    const result = await this.prisma.user.updateMany({
      where: {
        id: userId,
        role: UserRole.USER,
        status: UserStatus.SUSPENDED,
      },
      data: {
        status: UserStatus.ACTIVE,
      },
    });

    if (result.count !== 1) {
      throw new ConflictException(
        'User status changed. Please refresh and try again.',
      );
    }

    return {
      message: 'User activated successfully.',
      userId,
    };
  }

  async getTransactions(
    page = 1,
    limit = 20,
    type?: PaymentTransactionType,
    status?: PaymentTransactionStatus,
  ) {
    const pageNumber = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNumber - 1) * pageSize;

    const where = {
      ...(type ? { type } : {}),
      ...(status ? { status } : {}),
    };

    const [transactions, total] = await Promise.all([
      this.prisma.paymentTransaction.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: {
          createdAt: 'desc',
        },
        select: {
          id: true,
          transactionNumber: true,
          type: true,
          status: true,
          provider: true,
          providerReference: true,
          amount: true,
          serviceFee: true,
          description: true,
          initiatedAt: true,
          completedAt: true,
          createdAt: true,
          reconciliationAttempts: true,
          nextReconciliationAt: true,
          reconciliationError: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },
        },
      }),

      this.prisma.paymentTransaction.count({ where }),
    ]);

    return {
      data: transactions,
      pagination: {
        page: pageNumber,
        limit: pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async getQrBatches(page = 1, limit = 20, status?: QrBatchStatus) {
    const pageNumber = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNumber - 1) * pageSize;

    const where = status ? { status } : {};

    const [batches, total] = await Promise.all([
      this.prisma.qrBatch.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: {
          createdAt: 'desc',
        },
        select: {
          id: true,
          batchNumber: true,
          amountPerQr: true,
          quantity: true,
          faceValue: true,
          serviceFee: true,
          totalAmount: true,
          paymentProvider: true,
          status: true,
          paidAt: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },
          _count: {
            select: {
              qrCodes: true,
            },
          },
        },
      }),

      this.prisma.qrBatch.count({ where }),
    ]);

    return {
      data: batches,
      pagination: {
        page: pageNumber,
        limit: pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async getRefundTransactions(
    page = 1,
    limit = 20,
    status?: PaymentTransactionStatus,
  ) {
    const pageNumber = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNumber - 1) * pageSize;

    const where = {
      type: PaymentTransactionType.REFUND,
      ...(status ? { status } : {}),
    };

    const [refunds, total] = await Promise.all([
      this.prisma.paymentTransaction.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: {
          createdAt: 'desc',
        },
        select: {
          id: true,
          transactionNumber: true,
          status: true,
          provider: true,
          providerReference: true,
          providerRequestId: true,
          amount: true,
          serviceFee: true,
          description: true,
          initiatedAt: true,
          completedAt: true,
          createdAt: true,
          reconciliationAttempts: true,
          nextReconciliationAt: true,
          reconciliationError: true,

          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },

          qrCode: {
            select: {
              id: true,
              serialNumber: true,
              status: true,
              expiresAt: true,
              redeemedAt: true,
            },
          },

          originalTransaction: {
            select: {
              id: true,
              transactionNumber: true,
              status: true,
              provider: true,
              providerReference: true,
              amount: true,
              completedAt: true,
            },
          },

          batch: {
            select: {
              id: true,
              batchNumber: true,
            },
          },
        },
      }),

      this.prisma.paymentTransaction.count({ where }),
    ]);

    return {
      data: refunds,
      pagination: {
        page: pageNumber,
        limit: pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async getPaymentConfiguration() {
    return this.prisma.paymentConfiguration.upsert({
      where: {
        id: 'global',
      },
      create: {
        id: 'global',
      },
      update: {},
    });
  }

  async updatePaymentConfiguration(dto: UpdatePaymentConfigurationDto) {
    const current = await this.getPaymentConfiguration();

    const minCustomAmount =
      dto.minCustomAmount ?? Number(current.minCustomAmount);

    const maxCustomAmount =
      dto.maxCustomAmount ?? Number(current.maxCustomAmount);

    const qrExpiryDays = dto.qrExpiryDays ?? current.qrExpiryDays;

    const expiryWarningDays =
      dto.expiryWarningDays ?? current.expiryWarningDays;

    const maxBatchQuantity = dto.maxBatchQuantity ?? current.maxBatchQuantity;

    if (minCustomAmount > maxCustomAmount) {
      throw new BadRequestException(
        'Minimum custom amount cannot exceed maximum custom amount.',
      );
    }

    if (expiryWarningDays >= qrExpiryDays) {
      throw new BadRequestException(
        'Expiry warning days must be less than QR expiry days.',
      );
    }

    if (maxBatchQuantity > 100) {
      throw new BadRequestException(
        'Maximum batch quantity cannot exceed 100.',
      );
    }

    return this.prisma.paymentConfiguration.update({
      where: {
        id: 'global',
      },
      data: {
        ...(dto.minCustomAmount !== undefined
          ? { minCustomAmount: dto.minCustomAmount }
          : {}),
        ...(dto.maxCustomAmount !== undefined
          ? { maxCustomAmount: dto.maxCustomAmount }
          : {}),
        ...(dto.feePercentage !== undefined
          ? { feePercentage: dto.feePercentage }
          : {}),
        ...(dto.fixedFeePerQr !== undefined
          ? { fixedFeePerQr: dto.fixedFeePerQr }
          : {}),
        ...(dto.qrExpiryDays !== undefined
          ? { qrExpiryDays: dto.qrExpiryDays }
          : {}),
        ...(dto.expiryWarningDays !== undefined
          ? { expiryWarningDays: dto.expiryWarningDays }
          : {}),
        ...(dto.maxBatchQuantity !== undefined
          ? { maxBatchQuantity: dto.maxBatchQuantity }
          : {}),
      },
    });
  }
}
