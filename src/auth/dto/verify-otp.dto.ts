import { IsString, Matches, Length } from 'class-validator';

export class VerifyOtpDto {
  @IsString()
  @Length(10, 10, {
    message: 'Phone number must be exactly 10 digits.',
  })
  @Matches(/^\d{10}$/, {
    message: 'Phone number must contain only digits.',
  })
  phone!: string;
  @IsString()
  @Matches(/^\d{6}$/, {
    message: 'OTP must contain exactly six digits.',
  })
  code!: string;
}
