import type { ReactNode } from 'react';

import { Link } from '@/i18n/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@workspace/ui/components/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@workspace/ui/components/card';

export interface IntegrationRelatedResource {
  label: string;
  description: string;
  href: string;
}

export interface IntegrationResourcePlaceholderProps {
  title: string;
  description: string;
  scope: string;
  statusLabel: string;
  statusDescription: string;
  identifier?: {
    label: string;
    value: string;
  };
  relatedResources?: IntegrationRelatedResource[];
  children?: ReactNode;
}

export function IntegrationResourcePlaceholder({
  title,
  description,
  scope,
  statusLabel,
  statusDescription,
  identifier,
  relatedResources,
  children,
}: IntegrationResourcePlaceholderProps) {
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={scope}
        title={title}
        description={description}
        badges={[{ label: statusLabel }]}
      />
      <Card>
        <CardHeader>
          <CardTitle>{statusLabel}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-muted-foreground text-sm leading-6">{statusDescription}</p>
          {identifier && (
            <div className="flex flex-wrap items-center gap-2 border-t pt-4">
              <span className="text-muted-foreground text-sm">{identifier.label}</span>
              <Badge variant="outline" className="font-mono">
                {identifier.value}
              </Badge>
            </div>
          )}
        </CardContent>
      </Card>
      {relatedResources && relatedResources.length > 0 && (
        <nav aria-label={title} className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {relatedResources.map(({ label, description: linkDescription, href }) => (
            <Link key={href} href={href} className="rounded-xl focus-visible:outline-none">
              <Card className="hover:border-primary/50 h-full transition-colors">
                <CardContent className="p-5">
                  <h2 className="font-semibold">{label}</h2>
                  <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
                    {linkDescription}
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </nav>
      )}
      {children}
    </PageContainer>
  );
}
