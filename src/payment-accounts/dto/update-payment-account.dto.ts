import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdatePaymentAccountDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  accountName?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  accountNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  bankName?: string;
}
