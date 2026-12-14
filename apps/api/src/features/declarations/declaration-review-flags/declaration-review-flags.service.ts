import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DeclarationReviewFlagsRepository } from './declaration-review-flags.repository';
import { ResolveReviewFlagUseCase } from '../use-cases/resolve-review-flag.use-case';

@Injectable()
export class DeclarationReviewFlagsService {
  constructor(
    private readonly repo: DeclarationReviewFlagsRepository,
    private readonly resolveCase: ResolveReviewFlagUseCase,
  ) {}

  async findById(ctx: RequestContext, id: string) {
    const row = await this.repo.findById(ctx, this.organization(ctx), id);
    if (!row) throw new NotFoundException();
    return row;
  }

  list(ctx: RequestContext, caseId?: string, openOnly = false, limit?: number) {
    return this.repo.list(ctx, this.organization(ctx), caseId, openOnly, limit);
  }

  resolve(
    ctx: RequestContext,
    id: string,
    input: { note?: string; declaration_id?: string },
  ) {
    if (!ctx.userId) throw new UnauthorizedException();
    return this.resolveCase.execute(ctx, {
      organizationId: this.organization(ctx),
      userId: ctx.userId,
      flagId: id,
      note: input.note,
      declarationId: input.declaration_id,
    });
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
