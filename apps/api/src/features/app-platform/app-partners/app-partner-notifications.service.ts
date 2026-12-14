import { Injectable, Logger } from '@nestjs/common';

import type { TenantContext } from '../../../database/tenant-context';
import { AuthEmailService } from '../../auth/auth-email.service.js';
import { UsersRepository } from '../../auth/users/users.repository.js';
import { AppPartnersRepository } from './app-partners.repository';

export type PartnerEmailDelivery = {
  status: 'sent' | 'failed' | 'skipped';
  correlationId?: string;
};

@Injectable()
export class AppPartnerNotificationsService {
  private readonly logger = new Logger(AppPartnerNotificationsService.name);

  constructor(
    private readonly partners: AppPartnersRepository,
    private readonly users: UsersRepository,
    private readonly email: AuthEmailService,
  ) {}

  async sendStatus(
    ctx: TenantContext,
    partnerId: string,
    event: 'activated' | 'app_approved' | 'app_returned' | 'app_suspended',
    applicationName?: string,
  ): Promise<PartnerEmailDelivery> {
    try {
      const partner = await this.partners.findById(ctx, partnerId);
      if (!partner) return { status: 'skipped' };
      const user = partner.account_user_id
        ? await this.users.findById(ctx, partner.account_user_id)
        : null;
      const result = await this.email.sendAppPartnerStatus({
        to: partner.contact_email,
        locale: user?.locale ?? 'fr',
        contactName: partner.contact_name,
        companyName: partner.company_name,
        event,
        ...(applicationName ? { applicationName } : {}),
      });
      return result;
    } catch (error) {
      this.logger.error(
        `Partner status email interrupted (partner=${partnerId}, event=${event}, error=${error instanceof Error ? error.name : 'UnknownError'})`,
      );
      return { status: 'failed' };
    }
  }
}
