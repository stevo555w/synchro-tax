import type { ReactNode } from 'react';

import { Link } from '@/i18n/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent } from '@workspace/ui/components/card';

export interface ModuleIndexLink {
  label: string;
  href: string;
  description?: string;
}

export function ModuleIndex({
  title,
  description,
  links,
  actions,
}: {
  title: string;
  description?: string;
  links: ModuleIndexLink[];
  actions?: ReactNode;
}) {
  return (
    <PageContainer size="wide">
      <PageHeader title={title} description={description} actions={actions} />
      <nav aria-label={title} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {links.map(({ label, href, description: linkDescription }) => (
          <Link key={href} href={href} className="rounded-xl focus-visible:outline-none">
            <Card className="hover:border-primary/50 h-full transition-colors">
              <CardContent className="p-5">
                <h2 className="font-semibold">{label}</h2>
                {(linkDescription ?? description) && (
                  <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
                    {linkDescription ?? description}
                  </p>
                )}
              </CardContent>
            </Card>
          </Link>
        ))}
      </nav>
    </PageContainer>
  );
}
