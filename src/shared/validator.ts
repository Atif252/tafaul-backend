import type { PaginationParams } from './api.interfaces';

export function validatePaginationParams(
  queryParams,
): Omit<PaginationParams, 'count'> {
  let offset: number = 0;
  let limit: number | undefined = undefined;
  let orderBy: string | undefined = undefined;
  let order: 'ASC' | 'DESC' = 'ASC';
  let startDate: Date | undefined;
  let endDate: Date | undefined;

  const hasPagination =
    queryParams.offset !== undefined ||
    queryParams.limit !== undefined ||
    queryParams.page !== undefined ||
    queryParams.rowPerPage !== undefined;

  if (hasPagination) {
    if (
      queryParams.page !== undefined ||
      queryParams.rowPerPage !== undefined
    ) {
      const page = Number(queryParams.page) || 1;
      const rowPerPage = Number(queryParams.rowPerPage) || 10;
      offset = (page - 1) * rowPerPage;
      limit = rowPerPage;
    } else {
      if (Number(queryParams.offset) >= 0) {
        offset = Number(queryParams.offset) || 0;
      }
      if (queryParams.limit !== undefined) {
        limit = Number(queryParams.limit) || 10;
      }
    }
  }

  if (queryParams.orderBy) {
    orderBy = queryParams.orderBy;
  }

  const tempOrder = queryParams.order?.toUpperCase();
  if (tempOrder === 'ASC' || tempOrder === 'DESC') {
    order = tempOrder;
  }

  if (queryParams.startDate) {
    startDate = new Date(queryParams.startDate);
  }

  if (queryParams.endDate) {
    endDate = new Date(queryParams.endDate);
  }

  return {
    offset,
    limit,
    order,
    orderBy,
    search: queryParams.search,
    startDate,
    endDate,
  };
}

/**
 * A search term made safe for a LIKE pattern on every engine. The wildcards
 * are dropped rather than escaped: MySQL and PostgreSQL escape with a
 * backslash by default but SQLite has no LIKE escape character unless the
 * query names one, which Sequelize does not. Names, mobiles and plot numbers
 * never contain them, so nothing real is lost.
 */
export function likeTerm(value: string): string {
  return value.replace(/[\\%_]/g, '').trim();
}
