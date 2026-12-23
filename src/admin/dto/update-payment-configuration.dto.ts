import { IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class UpdatePaymentConfigurationDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  minCustomAmount?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  maxCustomAmount?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  feePercentage?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  fixedFeePerQr?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  qrExpiryDays?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(364)
  expiryWarningDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  maxBatchQuantity?: number;
}
