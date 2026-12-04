export interface PaginationParams {
  count: number;
  offset: number;
  limit?: number;
  orderBy?: string;
  order: 'ASC' | 'DESC';
  search: string | undefined;
  startDate?: Date;
  endDate?: Date;
}
