/**
 * Rôle : module NestJS des documents métier. Regroupe les routes
 * organisationnelles et callbacks internes, dépôts, cas d'usage et client
 * FastAPI qui gèrent les pièces justificatives.
 *
 * Dépend de :
 *   - `DatabaseModule` pour les accès SQL avec RLS
 *   - `CommonModule` pour les guards et pipes applicatifs
 *   - `SupabaseModule` pour le bucket privé
 *   - ConfigService pour l'URL FastAPI et le secret HMAC
 *
 * Triggers SQL : `documents_guard`, `documents_deletion`,
 * `documents_scanned_has_date`.
 * Ressources touchées : `documents`, bucket privé `guc-documents`,
 * service externe `document-intelligence`.
 *
 * @module features/documents/documents.module
 */
import { Module } from '@nestjs/common';

import { CommonModule } from '../../common/common.module';
import { DatabaseModule } from '../../database/database.module';
import { SupabaseModule } from '../../supabase/supabase.module';
import {
  DocumentItemLinksController,
  DocumentLinksController,
} from './document-links/document-links.controller';
import { DocumentLinksRepository } from './document-links/document-links.repository';
import { DocumentLinksService } from './document-links/document-links.service';
import { DocumentTimestampsController } from './document-timestamps/document-timestamps.controller';
import { DocumentTimestampsRepository } from './document-timestamps/document-timestamps.repository';
import { DocumentTimestampsService } from './document-timestamps/document-timestamps.service';
import { DocumentIntelligenceClient } from './services/document-intelligence.client';
import { InternalDocumentsController } from './internal.controller';
import { LinkDocumentUseCase } from './use-cases/link-document.use-case';
import { SignedDownloadUrlUseCase } from './use-cases/signed-download-url.use-case';
import { ScanResultUseCase } from './use-cases/scan-result.use-case';
import { TimestampDocumentUseCase } from './use-cases/timestamp-document.use-case';
import { VerifyDocumentTimestampUseCase } from './use-cases/verify-document-timestamp.use-case';
import { UploadDocumentUseCase } from './use-cases/upload-document.use-case';
import { DocumentsController } from './documents/documents.controller';
import { DocumentsRepository } from './documents/documents.repository';
import { DocumentsService } from './documents/documents.service';

@Module({
  imports: [DatabaseModule, CommonModule, SupabaseModule],
  controllers: [
    // Statique avant `GET /documents/:documentId` pour éviter la collision
    // sur le segment littéral `links`.
    DocumentLinksController,
    DocumentsController,
    DocumentItemLinksController,
    DocumentTimestampsController,
    InternalDocumentsController,
  ],
  providers: [
    DocumentsRepository,
    DocumentLinksRepository,
    DocumentTimestampsRepository,
    DocumentsService,
    DocumentLinksService,
    DocumentTimestampsService,
    UploadDocumentUseCase,
    SignedDownloadUrlUseCase,
    ScanResultUseCase,
    LinkDocumentUseCase,
    TimestampDocumentUseCase,
    VerifyDocumentTimestampUseCase,
    DocumentIntelligenceClient,
  ],
  exports: [DocumentsService, DocumentIntelligenceClient],
})
export class DocumentsModule {}
