import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
export class CreateCommentDto {
  @IsString() @Matches(/\S/) @MaxLength(5000) content!: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  mentionIds?: string[];
}
export class UpdateCommentDto extends CreateCommentDto {}
