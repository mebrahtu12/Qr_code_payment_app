import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import {
  PaymentProvider,
  ReceivingAccountType,
} from '../../generated/prisma/client';

export class CreatePaymentAccountDto {
  @IsEnum(PaymentProvider)
  provider!: PaymentProvider;

  @IsEnum(ReceivingAccountType)
  accountType!: ReceivingAccountType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  accountName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  accountNumber!: string;

  @IsOptional()
  @IsString()
  @MaxLength(70)
  bankName?: string;
}
