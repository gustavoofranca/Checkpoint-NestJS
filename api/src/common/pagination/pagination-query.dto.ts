import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

const MAX_PAGE_SIZE = 50;
// Must fit every cursor this API issues. The longest holds a 200-character title sort key: JSON
// can spend 6 bytes on a character and base64url adds a third, about 1,700 characters.
const MAX_CURSOR_LENGTH = 2048;

// Every list endpoint takes these two parameters; there is no offset and no total count.
export class PaginationQueryDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: MAX_PAGE_SIZE, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit = 20;

  @ApiPropertyOptional({
    description: 'Opaque cursor from the previous page’s nextCursor.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_CURSOR_LENGTH)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'cursor must be base64url' })
  cursor?: string;
}
