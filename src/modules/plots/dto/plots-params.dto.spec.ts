import { BadRequestException } from '@nestjs/common';
import { GlobalValidationPipe } from 'src/common/pipes/global-validation.pipe';
import { PlotsParamsDto } from './plots-params.dto';

const parse = async (query: Record<string, unknown>) => {
  try {
    return {
      ok: (await new GlobalValidationPipe().transform(query, {
        type: 'query',
        metatype: PlotsParamsDto,
      })) as PlotsParamsDto,
    };
  } catch (e) {
    return { error: (e as BadRequestException).getResponse() as any };
  }
};

describe('GET /projects/:slug/plots ?ids=', () => {
  it('reads a comma-separated list, or a repeated parameter', async () => {
    expect((await parse({ ids: '1, 2,3' })).ok!.ids).toEqual([1, 2, 3]);
    expect((await parse({ ids: ['4', '5'] })).ok!.ids).toEqual([4, 5]);
  });

  it('refuses anything that is not a list of ids', async () => {
    for (const ids of ['a,b', '1,x', '0', '-3', '1.5', ',']) {
      expect((await parse({ ids })).error).toMatchObject({
        code: 'VALIDATION_ERROR',
      });
    }
  });

  it('allows at most 200', async () => {
    const list = (n: number) =>
      Array.from({ length: n }, (_, i) => i + 1).join(',');
    expect((await parse({ ids: list(200) })).ok!.ids).toHaveLength(200);
    expect((await parse({ ids: list(201) })).error).toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });
});
