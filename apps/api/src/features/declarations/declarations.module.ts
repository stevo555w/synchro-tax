/**
 * Rôle : Module NestJS de la feature declarations. Importe DatabaseModule, CommonModule et expose les providers/controllers de toutes les tables de la feature. N'exporte que ce qui est réellement consommé par un autre module.
 *
 * Dépend de :
 *   - apps/api/src/features/declarations/declarations.permissions.ts
 *   - apps/api/src/database/database.module.ts
 *   - apps/api/src/common/common.module.ts
 *
 * Ressources DB touchées : declaration_cases, declaration_events, declaration_review_flags
 *
 * À implémenter :
 *   - @Module({...}) export class DeclarationsModule
 *
 * À respecter :
 *   - N'exporter que ce qui est consommé par un autre module.
 *   - Feature module importé par AppModule (via AppModule.imports).
 *
 * Migrations d'origine : 0007_tax_declarations, 0016_declarations_advanced
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { CommonModule } from '../../common/common.module';
import { DeclarationCasesController } from './declaration-cases/declaration-cases.controller';
import { DeclarationCasesRepository } from './declaration-cases/declaration-cases.repository';
import { DeclarationCasesService } from './declaration-cases/declaration-cases.service';
import { DeclarationsPlatformController } from './declarations-platform.controller';
import { DeclarationEventsController } from './declaration-events/declaration-events.controller';
import { DeclarationEventsRepository } from './declaration-events/declaration-events.repository';
import { DeclarationEventsService } from './declaration-events/declaration-events.service';
import { DeclarationReviewFlagsController } from './declaration-review-flags/declaration-review-flags.controller';
import { DeclarationReviewFlagsRepository } from './declaration-review-flags/declaration-review-flags.repository';
import { DeclarationReviewFlagsService } from './declaration-review-flags/declaration-review-flags.service';
import { AmendDeclarationUseCase } from './use-cases/amend-declaration.use-case';
import { ApproveDeclarationUseCase } from './use-cases/approve-declaration.use-case';
import { PrepareDeclarationUseCase } from './use-cases/prepare-declaration.use-case';
import { RecordConfirmationUseCase } from './use-cases/record-confirmation.use-case';
import { RequestReviewUseCase } from './use-cases/request-review.use-case';
import { ResolveReviewFlagUseCase } from './use-cases/resolve-review-flag.use-case';
import { SubmitDeclarationUseCase } from './use-cases/submit-declaration.use-case';

/** Module Declarations — providers/controllers à déclarer. */
@Module({
  imports: [DatabaseModule, CommonModule],
  providers: [
    DeclarationCasesRepository,
    DeclarationCasesService,
    DeclarationEventsRepository,
    DeclarationEventsService,
    DeclarationReviewFlagsRepository,
    DeclarationReviewFlagsService,
    AmendDeclarationUseCase,
    ApproveDeclarationUseCase,
    PrepareDeclarationUseCase,
    RecordConfirmationUseCase,
    RequestReviewUseCase,
    ResolveReviewFlagUseCase,
    SubmitDeclarationUseCase,
  ],
  controllers: [
    DeclarationCasesController,
    DeclarationEventsController,
    DeclarationReviewFlagsController,
    DeclarationsPlatformController,
  ],
  exports: [],
})
export class DeclarationsModule {}
