import { Injectable, NotFoundException } from '@nestjs/common';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DeclarationEventsRepository } from './declaration-events.repository';

@Injectable()
export class DeclarationEventsService {
  constructor(private readonly repo: DeclarationEventsRepository) {}

  async findById(ctx: RequestContext, id: string) {
    const organizationId = this.organization(ctx);
    const row = await this.repo.findById(ctx, organizationId, id);
    if (!row) throw new NotFoundException();
    return row;
  }

  list(ctx: RequestContext, caseId?: string, limit?: number) {
    return this.repo.list(ctx, this.organization(ctx), caseId, limit);
  }

  private organization(ctx: RequestContext) {
    if (
      !ctx.organizationId ||
      !ctx.organizationIds.includes(ctx.organizationId)
    )
      throw new NotFoundException();
    return ctx.organizationId;
  }
}
