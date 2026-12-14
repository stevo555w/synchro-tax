import { Injectable, NotFoundException } from '@nestjs/common';
import { SupportTicketsRepository } from './support-tickets.repository';
import type { TenantContext } from '../../../database/tenant-context';

@Injectable()
export class SupportTicketsService {
  constructor(private readonly repo: SupportTicketsRepository) {}

  list(ctx: TenantContext, limit?: number) {
    return this.repo.list(ctx, limit);
  }

  async findById(ctx: TenantContext, id: string) {
    const ticket = await this.repo.findById(ctx, id);
    if (!ticket) throw new NotFoundException();
    return ticket;
  }
}
