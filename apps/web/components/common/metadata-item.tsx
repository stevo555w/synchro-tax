import type { ReactNode } from 'react';

import { DetailField } from '@/components/common/detail-field';

/**
 * Renders one accessible label/value pair inside a description list.
 *
 * @param props Field label, value, and optional layout classes.
 * @returns A definition term and its associated value.
 */
export function MetadataItem({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <DetailField label={label} className={className}>
      {children}
    </DetailField>
  );
}
