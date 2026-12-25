import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type {
  FoodLogEntryResponse,
  FoodLogListResponse,
  FoodLogTotalsResponse,
} from '@vita/types';
import { AuthGuard } from '../../auth/auth.guard.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import {
  declaredMime,
  FileAssetInputError,
} from '../../files/file-asset-http.js';
import { ImageUploadInterceptor, readUpload } from '../../files/file-upload.js';
import { RequireModule } from '../../registry/require-module.js';
import { parseSensitivityChange } from '../../authorization/sensitivity-body.js';
import { allowFoodLog } from './food-log-access.js';
import {
  parseCreateEntry,
  parseEntryId,
  parseHouseholdQuery,
  parseListQuery,
  parseTotalsQuery,
  parseUpdateEntry,
} from './food-log-body.js';
import { rethrowFoodLog, toEntryResponse } from './food-log-http.js';
import type { FoodLogEntryRecord } from './food-log.js';
import { FoodLogService } from './food-log.service.js';

/**
 * Household food log. Enablement is `@RequireModule('food-log')`.
 * Permission is `AuthorizationService`. The household comes from the session.
 * Entries are Personal by default. Sharing and management grant access.
 */
@Controller('food-log')
@RequireModule('food-log')
@UseGuards(AuthGuard)
export class FoodLogController {
  constructor(
    private readonly logs: FoodLogService,
    private readonly authorization: AuthorizationService,
  ) {}

  @Get()
  async list(
    @Req() request: { user?: unknown },
    @Query() query: { [key: string]: unknown },
  ): Promise<FoodLogListResponse> {
    try {
      const parsed = parseListQuery(query);
      const actor = await allowFoodLog(
        this.authorization,
        request,
        'food_log:read',
        parsed.clientHouseholdId,
      );
      const entries = await this.logs.list(
        actor.householdId,
        parsed.filter,
        actor.userId,
      );
      return { entries: await this.respondMany(actor, entries) };
    } catch (error: unknown) {
      rethrowFoodLog(error);
    }
  }

  @Get('totals')
  async totals(
    @Req() request: { user?: unknown },
    @Query() query: { [key: string]: unknown },
  ): Promise<FoodLogTotalsResponse> {
    try {
      const parsed = parseTotalsQuery(query);
      const actor = await allowFoodLog(
        this.authorization,
        request,
        'food_log:read',
        parsed.clientHouseholdId,
      );
      return await this.logs.totals(
        actor.householdId,
        parsed.date,
        parsed.userId ?? actor.userId,
        actor.userId,
      );
    } catch (error: unknown) {
      rethrowFoodLog(error);
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<FoodLogEntryResponse> {
    try {
      const actor = await allowFoodLog(
        this.authorization,
        request,
        'food_log:write',
        clientHouseholdFromBody(body),
      );
      const parsed = parseCreateEntry(body, actor.userId);
      const entry = await this.logs.create(actor.householdId, parsed.draft);
      return this.respond(actor, entry);
    } catch (error: unknown) {
      rethrowFoodLog(error);
    }
  }

  @Get(':id')
  async get(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query() query: { [key: string]: unknown },
  ): Promise<FoodLogEntryResponse> {
    try {
      const entryId = parseEntryId(id);
      const parsed = parseHouseholdQuery(query);
      const actor = await allowFoodLog(
        this.authorization,
        request,
        'food_log:read',
        parsed.clientHouseholdId,
      );
      const entry = await this.logs.get(
        actor.householdId,
        entryId,
        actor.userId,
      );
      return this.respond(actor, entry);
    } catch (error: unknown) {
      rethrowFoodLog(error);
    }
  }

  @Patch(':id')
  async update(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<FoodLogEntryResponse> {
    try {
      const entryId = parseEntryId(id);
      const parsed = parseUpdateEntry(body);
      const actor = await allowFoodLog(
        this.authorization,
        request,
        'food_log:write',
        parsed.clientHouseholdId,
      );
      const entry = await this.logs.update(
        actor.householdId,
        entryId,
        parsed.update,
        actor.userId,
      );
      return this.respond(actor, entry);
    } catch (error: unknown) {
      rethrowFoodLog(error);
    }
  }

  @Post(':id/photo')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(ImageUploadInterceptor)
  async attachPhoto(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @UploadedFile() file: unknown,
    @Query() query: { [key: string]: unknown },
  ): Promise<FoodLogEntryResponse> {
    try {
      const entryId = parseEntryId(id);
      const parsed = parseHouseholdQuery(query);
      const actor = await allowFoodLog(
        this.authorization,
        request,
        'food_log:write',
        parsed.clientHouseholdId,
      );
      const upload = requireUpload(file);
      const entry = await this.logs.attachPhoto(
        actor.householdId,
        entryId,
        actor.userId,
        {
          bytes: upload.buffer,
          declaredMime: declaredMime(upload.mimetype),
        },
      );
      return this.respond(actor, entry);
    } catch (error: unknown) {
      rethrowFoodLog(error);
    }
  }

  @Delete(':id/photo')
  async removePhoto(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query() query: { [key: string]: unknown },
  ): Promise<FoodLogEntryResponse> {
    try {
      const entryId = parseEntryId(id);
      const parsed = parseHouseholdQuery(query);
      const actor = await allowFoodLog(
        this.authorization,
        request,
        'food_log:write',
        parsed.clientHouseholdId,
      );
      const entry = await this.logs.removePhoto(
        actor.householdId,
        entryId,
        actor.userId,
      );
      return this.respond(actor, entry);
    } catch (error: unknown) {
      rethrowFoodLog(error);
    }
  }

  @Post(':id/sensitivity')
  @HttpCode(HttpStatus.OK)
  async changeSensitivity(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<FoodLogEntryResponse> {
    try {
      const entryId = parseEntryId(id);
      const parsed = parseSensitivityChange(body);
      const actor = await allowFoodLog(
        this.authorization,
        request,
        'food_log:write',
        parsed.clientHouseholdId,
      );
      const entry = await this.logs.changeSensitivity(
        actor.householdId,
        entryId,
        actor.userId,
        parsed.sensitivity,
      );
      return this.respond(actor, entry);
    } catch (error: unknown) {
      rethrowFoodLog(error);
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query() query: { [key: string]: unknown },
  ): Promise<void> {
    try {
      const entryId = parseEntryId(id);
      const parsed = parseHouseholdQuery(query);
      const actor = await allowFoodLog(
        this.authorization,
        request,
        'food_log:write',
        parsed.clientHouseholdId,
      );
      await this.logs.remove(actor.householdId, entryId, actor.userId);
    } catch (error: unknown) {
      rethrowFoodLog(error);
    }
  }

  private async respond(
    actor: { userId: string; householdId: string },
    entry: FoodLogEntryRecord,
  ): Promise<FoodLogEntryResponse> {
    const [photo, recipes, foods, visibleRecipes, visibleFoods] =
      await Promise.all([
        this.logs.readPhoto(actor, entry),
        this.logs.recipeSummaries(actor.householdId, [entry], actor.userId),
        this.logs.foodSummaries(actor.householdId, [entry]),
        this.logs.visibleRecipeIds(actor.householdId, actor.userId, [entry]),
        this.logs.visibleFoodIds(actor.householdId, [entry]),
      ]);
    return toEntryResponse(
      entry,
      photo,
      recipes,
      foods,
      visibleRecipes,
      visibleFoods,
    );
  }

  private async respondMany(
    actor: { userId: string; householdId: string },
    entries: readonly FoodLogEntryRecord[],
  ): Promise<FoodLogEntryResponse[]> {
    const [photos, recipes, foods, visibleRecipes, visibleFoods] =
      await Promise.all([
        this.logs.readPhotos(actor, entries),
        this.logs.recipeSummaries(actor.householdId, entries, actor.userId),
        this.logs.foodSummaries(actor.householdId, entries),
        this.logs.visibleRecipeIds(actor.householdId, actor.userId, entries),
        this.logs.visibleFoodIds(actor.householdId, entries),
      ]);
    return entries.map((entry) => {
      const photo = photos.get(entry.id);
      if (photo === undefined) {
        throw new Error(`Food log entry ${entry.id} photo was not loaded.`);
      }
      return toEntryResponse(
        entry,
        photo,
        recipes,
        foods,
        visibleRecipes,
        visibleFoods,
      );
    });
  }
}

function clientHouseholdFromBody(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return undefined;
  }
  const householdId = (body as { householdId?: unknown }).householdId;
  return typeof householdId === 'string' ? householdId : undefined;
}

function requireUpload(file: unknown): { buffer: Buffer; mimetype: string } {
  try {
    return readUpload(file);
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'Choose a JPEG, PNG, or WebP image.';
    throw new FileAssetInputError(message);
  }
}
