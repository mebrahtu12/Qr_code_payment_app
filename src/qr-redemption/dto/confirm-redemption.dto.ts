import { IsString, IsNotEmpty, MaxLength } from 'class-validator';

export class ConfirmRedemptionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  qrToken!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  receivingAccountId!: string;
}
