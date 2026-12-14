'use client';

import LocaleError, { type LocaleErrorProps } from '../../../../error';

export default function Error({ error, retry }: LocaleErrorProps) {
  return <LocaleError error={error} retry={retry} />;
}
