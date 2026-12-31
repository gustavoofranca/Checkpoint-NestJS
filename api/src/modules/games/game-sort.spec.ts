import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { encodeCursor } from '../../common/pagination/cursor';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { titleSortKey } from '../../common/text/title-sort-key';
import { Prisma } from '../../generated/prisma/client';
import { cursorOf, decodeGameCursor } from './game-sort';

const ID = '0192f0c4-7b1e-7cc0-9a51-2f6d1e0b5a10';

describe('title cursor', () => {
  // 200 is the longest title. JSON spends 3 bytes on a CJK character and 6 on a control character.
  it.each([
    ['a long non-Latin title', '龍'.repeat(200)],
    ['the longest escaping JSON can produce', '\u0001'.repeat(200)],
  ])('is accepted back by the next page request: %s', async (_, title) => {
    const position = cursorOf('title', {
      id: ID,
      releaseDate: null,
      ratingAverage: new Prisma.Decimal(0),
      titleSort: titleSortKey(title),
    });
    const cursor = encodeCursor(position);

    expect(await validate(plainToInstance(PaginationQueryDto, { cursor }))).toEqual([]);
    expect(decodeGameCursor(cursor, 'title')).toEqual(position);
  });
});
