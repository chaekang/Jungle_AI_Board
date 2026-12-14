import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import type { Priority } from '../agent.types';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class SeatCandidateDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  floor: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  section?: string | null;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  row: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  seatNumber: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  musicalTitle?: string | null;

  @Transform(trim)
  @IsOptional()
  @IsString()
  seasonLabel?: string | null;
}

@ValidatorConstraint({ name: 'comparisonCandidates', async: false })
export class ComparisonCandidates implements ValidatorConstraintInterface {
  validate(candidates: unknown): boolean {
    if (!Array.isArray(candidates)) return false;
    if (!candidates.length) return true;
    if (candidates.length < 2) return false;
    const keys = candidates.map((candidate: SeatCandidateDto | null) =>
      [
        candidate?.musicalTitle,
        candidate?.seasonLabel,
        candidate?.floor,
        candidate?.section,
        candidate?.row,
        candidate?.seatNumber,
      ]
        .map((part) =>
          typeof part === 'string' ? part.replace(/\s/g, '').toUpperCase() : '',
        )
        .join('::'),
    );
    return new Set(keys).size === candidates.length;
  }

  defaultMessage() {
    return 'candidates must contain at least two unique seats';
  }
}

export class SeatRecommendationDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  question: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  theaterName?: string | null;

  @Transform(trim)
  @IsOptional()
  @IsString()
  musicalTitle?: string | null;

  @Transform(trim)
  @IsOptional()
  @IsString()
  seasonLabel?: string | null;

  @IsArray()
  @IsIn(
    [
      'view',
      'sound',
      'comfort',
      'expression',
      'stageVisibility',
      'lowObstruction',
    ],
    { each: true },
  )
  priorities: Priority[] = [];

  @IsArray()
  @ArrayMaxSize(3)
  @Validate(ComparisonCandidates)
  @ValidateNested({ each: true })
  @Type(() => SeatCandidateDto)
  candidates: SeatCandidateDto[] = [];

  @IsOptional()
  @IsInt()
  budget?: number | null;

  @IsInt()
  @Min(1)
  @Max(10)
  limit = 5;

  @IsBoolean()
  useRag = true;
}
