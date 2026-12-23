import { IsString, IsNotEmpty } from 'class-validator';

export class PreviewRedemptionDto {
  @IsString()
  @IsNotEmpty()
  qrToken!: string;
}
