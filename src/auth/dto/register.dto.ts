import {
  IsEmail,
  IsOptional,
  IsString,
  MinLength,
  MaxLength,
  Length,
  Matches,
} from 'class-validator';

export class RegisterDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(150)
  email?: string;

  @IsString()
  @Length(10, 10, {
    message: 'Phone number must be exactly 10 digits.',
  })
  @Matches(/^\d{10}$/, {
    message: 'Phone number must contain only digits.',
  })
  phone!: string;
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  sex?: string;
}
