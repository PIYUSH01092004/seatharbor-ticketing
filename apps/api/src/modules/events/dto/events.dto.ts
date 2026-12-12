import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  StrictBodyNumber,
  StrictQueryBoolean,
  StrictQueryNumber,
  TrimOptionalString,
  TrimString,
} from '../../../common/dto/transforms.js';

export class CreateEventDto {
  @ApiProperty({ example: 'CONF-2026-BLR' })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: 'eventCode can only contain letters, numbers, hyphens, and underscores.',
  })
  eventCode!: string;

  @ApiProperty({ example: 'Systems Architecture Summit' })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional({ example: 'Engineering conference on resilient distributed systems.' })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiProperty({ example: 'Bengaluru International Convention Centre' })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  venue!: string;

  @ApiPropertyOptional({ example: 'SeatHarbor Live' })
  @IsOptional()
  @TrimOptionalString()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  organizer?: string;

  @ApiProperty({ example: 'conferences', description: 'concerts | conferences | sports | theatre' })
  @TrimString()
  @IsString()
  category!: string;

  @ApiProperty({ example: '2026-12-28T14:00:00.000Z' })
  @TrimString()
  @IsISO8601({ strict: true })
  startsAt!: string;

  @ApiProperty({ example: 149.5 })
  @StrictBodyNumber()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  ticketPrice!: number;

  @ApiProperty({ example: 200 })
  @StrictBodyNumber()
  @IsInt()
  @Min(1)
  @Max(500_000)
  availableSeats!: number;

  @ApiPropertyOptional({ example: '/images/events/conference.svg' })
  @IsOptional()
  @TrimOptionalString()
  @IsString()
  @Matches(/^(https?:\/\/[^\s]+|\/images\/[A-Za-z0-9/_.-]+)$/i, {
    message: 'imageUrl must be an http(s) URL or a valid /images/ asset path.',
  })
  @MaxLength(500)
  imageUrl?: string;
}

export class UpdateEventDto {
  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: 'eventCode can only contain letters, numbers, hyphens, and underscores.',
  })
  eventCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  venue?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @Matches(/^$|.{2,}/, {
    message: 'organizer must be empty or at least 2 characters.',
  })
  @MaxLength(120)
  organizer?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsISO8601({ strict: true })
  startsAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @StrictBodyNumber()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  ticketPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsIn(['PUBLISHED', 'CANCELLED'])
  status?: 'PUBLISHED' | 'CANCELLED';

  @ApiPropertyOptional()
  @IsOptional()
  @TrimString()
  @IsString()
  @Matches(/^$|^(https?:\/\/[^\s]+|\/images\/[A-Za-z0-9/_.-]+)$/i, {
    message: 'imageUrl must be empty, an http(s) URL, or a valid /images/ asset path.',
  })
  @MaxLength(500)
  imageUrl?: string;
}

export class AddSeatsDto {
  @ApiProperty({ example: 50 })
  @StrictBodyNumber()
  @IsInt()
  @Min(1)
  @Max(100_000)
  seats!: number;
}

export class ListEventsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @StrictQueryNumber()
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number = 1;

  @ApiPropertyOptional({ default: 12 })
  @IsOptional()
  @StrictQueryNumber()
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 12;

  @ApiPropertyOptional({ enum: ['startsAt', 'price', 'availability', 'createdAt'] })
  @IsOptional()
  @IsIn(['startsAt', 'price', 'availability', 'createdAt'])
  sortBy?: 'startsAt' | 'price' | 'availability' | 'createdAt' = 'startsAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'asc';
}

export class SearchEventsQueryDto extends ListEventsQueryDto {
  @ApiPropertyOptional({
    description: 'General search text matching name, venue, code, or description',
  })
  @IsOptional()
  @TrimOptionalString()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimOptionalString()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimOptionalString()
  @IsString()
  @MaxLength(120)
  venue?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @TrimOptionalString()
  @IsString()
  @MaxLength(40)
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  dateFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  dateTo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @StrictQueryNumber()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  minPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @StrictQueryNumber()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  maxPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @StrictQueryBoolean()
  @IsBoolean()
  includePast?: boolean = false;

  @ApiPropertyOptional()
  @IsOptional()
  @StrictQueryBoolean()
  @IsBoolean()
  includeCancelled?: boolean = false;

  @ApiPropertyOptional()
  @IsOptional()
  @StrictQueryBoolean()
  @IsBoolean()
  onlyAvailable?: boolean = false;
}
