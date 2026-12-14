/**
 * Rôle : rattacher explicitement le compte authentifié à l'organisation
 * portée par sa session de connexion org-scoped.
 *
 * L'action est déclenchée après confirmation dans le portail public.
 * Elle crée une `business_party` cliente sans créer de nouveau compte,
 * évitant ainsi un doublon lorsque l'utilisateur existe déjà dans GUC.
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TenantContext } from '../../../database/tenant-context';
import { BusinessPartiesRepository } from '../../accounting/business-parties/business-parties.repository';
import { OrganizationMembershipsRepository } from '../../organizations/memberships/memberships.repository';
import { OrganizationsRepository } from '../../organizations/organizations.repository';
import type { JoinOrganizationResponse } from '../auth.dto';

@Injectable()
export class JoinOrganizationUseCase {
  private readonly logger = new Logger(JoinOrganizationUseCase.name);

  constructor(
    private readonly orgs: OrganizationsRepository,
    private readonly memberships: OrganizationMembershipsRepository,
    private readonly parties: BusinessPartiesRepository,
  ) {}

  async execute(ctx: RequestContext): Promise<JoinOrganizationResponse> {
    const userId = ctx.userId;
    const user = ctx.user;
    const organizationId = ctx.organizationId;
    if (!userId || !user || !organizationId) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Contexte de portail requis',
        status: 400,
        detail:
          'Connectez-vous depuis le portail public de l’organisation avant de demander un accès client.',
        code: 'marketplace.organization_context_required',
      });
    }

    const scopedContext: TenantContext = {
      userId,
      organizationIds: [organizationId],
    };
    const organization = await this.orgs.findById(
      scopedContext,
      organizationId,
    );

    if (
      !organization ||
      !organization.isMarketplacePublic ||
      organization.closedAt !== null
    ) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Organisation introuvable',
        status: 404,
        detail: 'Aucune organisation publiée ne correspond à ce portail.',
        code: 'marketplace.organization_not_found',
      });
    }

    const staffMembership = await this.memberships.findByOrgAndUser(
      scopedContext,
      organizationId,
      userId,
    );
    if (staffMembership) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Accès déjà défini',
        status: 409,
        detail:
          'Ce compte possède déjà un accès collaborateur à l’organisation.',
        code: 'marketplace.staff_account_cannot_join_as_customer',
      });
    }

    const existingParty = await this.parties.findByOrgAndUser(
      scopedContext,
      organizationId,
      userId,
    );
    if (existingParty) {
      return {
        organizationId,
        businessPartyId: existingParty.id,
        isCustomer: existingParty.isCustomer,
        alreadyJoined: true,
      };
    }

    const party = await this.parties.createForUser(scopedContext, {
      organizationId,
      userId,
      name: user.fullName,
      email: user.email,
      phone: user.phoneE164,
      isCustomer: true,
      isSupplier: false,
      signupSource: 'landing',
      invitedBy: null,
    });

    this.logger.log(
      `Accès client créé depuis le portail (user=${userId}, org=${organizationId}, party=${party.id})`,
    );

    return {
      organizationId,
      businessPartyId: party.id,
      isCustomer: party.isCustomer,
      alreadyJoined: false,
    };
  }
}
