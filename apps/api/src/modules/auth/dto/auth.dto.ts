import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { MinTrimmedLength, TrimString } from '../../../common/dto/transforms.js';

export class RegisterDto {
  @ApiProperty({ example: 'Aarav Mehta', minLength: 2, maxLength: 100 })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: 'aarav@example.com' })
  @TrimString()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'StrongPassword123!', minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MinTrimmedLength(8, { message: 'Password must contain at least 8 non-space characters.' })
  @MaxLength(128)
  password!: string;
}

export class LoginDto {
  @ApiProperty({ example: 'aarav@example.com' })
  @TrimString()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'StrongPassword123!' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}
