import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { AppPartnersRepository } from '../app-partners/app-partners.repository';

/** Submit a partner-owned public application listing for platform review. */
@Injectable()
export class SubmitAppForReviewUseCase {
  constructor(private readonly partners: AppPartnersRepository) {}

  async execute(ctx: RequestContext, appId: string) {
    const app = await this.partners.findCurrentApp(ctx, appId);
    if (!app) throw new NotFoundException();
    if (app.status !== 'draft') {
      throw new ConflictException(
        'Seule une fiche brouillon peut être soumise à la revue.',
      );
    }
    if (!app.homepage_url || !app.privacy_policy_url) {
      throw new ConflictException(
        'Ajoutez le site de l’application et sa politique de confidentialité avant la soumission.',
      );
    }
    const versions = await this.partners.listCurrentAppVersions(ctx, appId);
    if (
      !versions.some(
        (version) =>
          version.status === 'draft' || version.status === 'published',
      )
    ) {
      throw new ConflictException(
        'Ajoutez une version de l’application avant la soumission.',
      );
    }
    const submitted = await this.partners.submitCurrentAppForReview(ctx, appId);
    if (!submitted) {
      throw new ConflictException(
        'La fiche a changé. Actualisez la page puis réessayez.',
      );
    }
    return submitted;
  }
}
