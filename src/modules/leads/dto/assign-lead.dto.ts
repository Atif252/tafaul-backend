import { ApiProperty } from '@nestjs/swagger';
import { IsDefined, IsInt, ValidateIf } from 'class-validator';

export class AssignLeadDto {
  @ApiProperty({ nullable: true, description: 'null unassigns the lead' })
  @IsDefined()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  assignedToId: number | null;
}
