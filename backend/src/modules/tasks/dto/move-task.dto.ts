import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { TaskStatus } from '@prisma/client';
export class MoveTaskDto {
  @IsEnum(TaskStatus) status!: TaskStatus;
  @IsInt() @Min(0) position!: number;
  @IsInt() @Min(1) version!: number;
}
export class ReorderTaskItemDto {
  @IsUUID() id!: string;
  @IsInt() @Min(1) version!: number;
  @IsInt() @Min(0) position!: number;
}
export class ReorderTasksDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReorderTaskItemDto)
  items!: ReorderTaskItemDto[];
}
