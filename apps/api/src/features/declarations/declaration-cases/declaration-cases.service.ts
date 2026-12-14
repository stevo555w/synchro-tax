import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AmendDeclarationDto,
  CreateDeclarationCasesDto,
  ListDeclarationCasesQuery,
  UpdateDeclarationCasesDto,
} from './declaration-cases.dto';
import { DeclarationCasesRepository } from './declaration-cases.repository';
import { AmendDeclarationUseCase } from '../use-cases/amend-declaration.use-case';
import { ApproveDeclarationUseCase } from '../use-cases/approve-declaration.use-case';
import { PrepareDeclarationUseCase } from '../use-cases/prepare-declaration.use-case';
import { RecordConfirmationUseCase } from '../use-cases/record-confirmation.use-case';
import { RequestReviewUseCase } from '../use-cases/request-review.use-case';
import { SubmitDeclarationUseCase } from '../use-cases/submit-declaration.use-case';

@Injectable()
export class DeclarationCasesService {
  constructor(
    private readonly repo: DeclarationCasesRepository,
    private readonly prepareCase: PrepareDeclarationUseCase,
    private readonly requestReviewCase: RequestReviewUseCase,
    private readonly approveCase: ApproveDeclarationUseCase,
    private readonly submitCase: SubmitDeclarationUseCase,
    private readonly confirmationCase: RecordConfirmationUseCase,
    private readonly amendCase: AmendDeclarationUseCase,
  ) {}

  async findById(ctx: RequestContext, id: string) {
    const organizationId = this.organization(ctx);
    const row = await this.repo.findById(ctx, organizationId, id);
    if (!row) throw new NotFoundException();
    return row;
  }

  list(ctx: RequestContext, query: ListDeclarationCasesQuery) {
    return this.repo.list(ctx, this.organization(ctx), query);
  }

  createDraft(ctx: RequestContext, dto: CreateDeclarationCasesDto) {
    if (!ctx.userId) throw new UnauthorizedException();
    return this.repo.createDraft(ctx, this.organization(ctx), ctx.userId, dto);
  }

  async updateDraft(
    ctx: RequestContext,
    id: string,
    dto: UpdateDeclarationCasesDto,
  ) {
    const row = await this.repo.updateDraft(
      ctx,
      this.organization(ctx),
      id,
      dto,
    );
    if (!row) throw new NotFoundException();
    return row;
  }

  async prepare(ctx: RequestContext, id: string, calculationId: string) {
    const { organizationId, userId } = this.actor(ctx);
    return this.prepareCase.execute(ctx, {
      organizationId,
      userId,
      declarationId: id,
      calculationId,
    });
  }

  async requestReview(ctx: RequestContext, id: string, note?: string) {
    const { organizationId, userId } = this.actor(ctx);
    return this.requestReviewCase.execute(ctx, {
      organizationId,
      userId,
      declarationId: id,
      note,
    });
  }

  async approve(ctx: RequestContext, id: string, note?: string) {
    const { organizationId, userId } = this.actor(ctx);
    return this.approveCase.execute(ctx, {
      organizationId,
      userId,
      declarationId: id,
      note,
    });
  }

  async beginManualSubmission(
    ctx: RequestContext,
    id: string,
    idempotencyKey: string,
  ) {
    const { organizationId, userId } = this.actor(ctx);
    return this.submitCase.execute(ctx, {
      organizationId,
      userId,
      declarationId: id,
      idempotencyKey,
    });
  }

  async recordManualSubmission(
    ctx: RequestContext,
    id: string,
    externalReference?: string,
  ) {
    const { organizationId, userId } = this.actor(ctx);
    return this.submitCase.recordManualSubmission(ctx, {
      organizationId,
      userId,
      declarationId: id,
      externalReference,
    });
  }

  async recordConfirmation(
    ctx: RequestContext,
    id: string,
    externalReference: string,
  ) {
    const { organizationId, userId } = this.actor(ctx);
    return this.confirmationCase.execute(ctx, {
      organizationId,
      userId,
      declarationId: id,
      externalReference,
    });
  }

  reject(ctx: RequestContext, id: string, reason: string) {
    const { organizationId, userId } = this.actor(ctx);
    return this.confirmationCase.reject(ctx, {
      organizationId,
      userId,
      declarationId: id,
      externalReference: reason,
    });
  }

  amend(ctx: RequestContext, id: string, dto: AmendDeclarationDto) {
    const { organizationId, userId } = this.actor(ctx);
    return this.amendCase.execute(ctx, {
      organizationId,
      userId,
      declarationId: id,
      amendment: dto,
    });
  }

  private actor(ctx: RequestContext) {
    if (!ctx.userId) throw new UnauthorizedException();
    return { organizationId: this.organization(ctx), userId: ctx.userId };
  }

  private organization(ctx: RequestContext): string {
    if (
      !ctx.organizationId ||
      !ctx.organizationIds.includes(ctx.organizationId)
    ) {
      throw new NotFoundException();
    }
    return ctx.organizationId;
  }
}
