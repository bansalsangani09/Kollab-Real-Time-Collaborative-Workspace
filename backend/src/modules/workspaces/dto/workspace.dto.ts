import { Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { WorkspaceRole } from '@prisma/client';
export class CreateWorkspaceDto {
  @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
}
export class UpdateWorkspaceDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
}
export class ListWorkspaceDto {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}
export class UpdateMemberRoleDto {
  @IsIn([WorkspaceRole.ADMIN, WorkspaceRole.MEMBER]) role!: WorkspaceRole;
}
export class CreateInvitationDto {
  @IsEmail() email!: string;
}
export class AcceptInvitationDto {
  @IsString() @Min(32) @MaxLength(200) token!: string;
}
export class WorkspaceIdParamDto {
  @IsUUID() workspaceId!: string;
}
