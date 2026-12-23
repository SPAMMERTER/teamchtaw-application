import { Transform } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";

export class StudentAttendanceQueryDto {
  @IsOptional() @IsString() @MaxLength(256) cursor?: string;
  @IsOptional() @IsIn(["true", "false"]) includeStats: "true" | "false" = "true";
  @IsOptional() @Transform(({ value }: { value: unknown }) => typeof value === "string" ? value.split(",") : value)
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsUUID("all", { each: true }) ids?: string[];
}
