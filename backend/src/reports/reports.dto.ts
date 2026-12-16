import { Type } from 'class-transformer';
import { IsInt, Matches, Max, Min } from 'class-validator';

export class MonthQuery {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month debe tener el formato AAAA-MM' })
  month!: string;
}

export class YearQuery {
  @Type(() => Number)
  @IsInt({ message: 'year debe ser un número entero' })
  @Min(2000)
  @Max(2100)
  year!: number;
}
