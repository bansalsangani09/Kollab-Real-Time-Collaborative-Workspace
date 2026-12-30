import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsInt,
  IsObject,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateDependencyDto {
  @IsUUID()
  predecessorId!: string;

  @IsUUID()
  successorId!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  expectedScheduleRevision?: number;
}

export class UpdateTaskDurationDto {
  @IsInt()
  @Min(1)
  @Max(3650)
  estimatedDuration!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  version?: number;
}

export class UpdateSchedulingConfigDto {
  @IsOptional()
  @IsDateString()
  projectStartDate?: string | null;

  @IsOptional()
  @IsDateString()
  targetCompletionDate?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  expectedScheduleRevision?: number;
}

export class SimulationEdgeDto {
  @IsUUID()
  predecessorId!: string;

  @IsUUID()
  successorId!: string;
}

export class SimulateScheduleDto {
  @IsOptional()
  @IsObject()
  durationOverrides?: Record<string, number>;

  @IsOptional()
  @IsObject()
  delayDays?: Record<string, number>;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SimulationEdgeDto)
  addDependencies?: SimulationEdgeDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SimulationEdgeDto)
  removeDependencies?: SimulationEdgeDto[];

  @IsOptional()
  @IsDateString()
  projectStartDate?: string | null;
}

export class ApplySimulationDto extends SimulateScheduleDto {
  @IsInt()
  @Min(1)
  expectedScheduleRevision!: number;
}

export class RecalculateScheduleDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedScheduleRevision?: number;
}
