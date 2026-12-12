import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MAX_TICKETS_PER_REQUEST } from '@seatharbor/shared';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { StrictBodyNumber, StrictQueryNumber } from '../../../common/dto/transforms.js';

export class BookTicketsDto {
  @ApiProperty({ example: 2, minimum: 1, maximum: MAX_TICKETS_PER_REQUEST })
  @StrictBodyNumber()
  @IsInt({ message: 'tickets must be a whole number.' })
  @Min(1, { message: 'tickets must be at least 1.' })
  @Max(MAX_TICKETS_PER_REQUEST, {
    message: `Cannot book more than ${MAX_TICKETS_PER_REQUEST.toLocaleString()} tickets per request.`,
  })
  tickets!: number;
}

export class MyBookingsQueryDto {
  @ApiPropertyOptional({ enum: ['CONFIRMED', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['CONFIRMED', 'CANCELLED'])
  status?: 'CONFIRMED' | 'CANCELLED';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @StrictQueryNumber()
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @StrictQueryNumber()
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 20;
}
