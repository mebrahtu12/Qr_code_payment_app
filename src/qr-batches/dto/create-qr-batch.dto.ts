import { IsEnum, IsInt, IsNumber, IsPositive, Max, Min } from 'class-validator';

import { PaymentProvider } from '../../generated/prisma/client';

export class CreateQrBatchDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amountPerQr!: number;

  @IsInt()
  @Min(1)
  @Max(100)
  quantity!: number;

  @IsEnum(PaymentProvider)
  paymentProvider!: PaymentProvider;
}
