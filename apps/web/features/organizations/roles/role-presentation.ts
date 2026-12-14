import {
  CheckmarkCircle02Icon,
  CrownIcon,
  FileEditIcon,
  Key01Icon,
  Shield01Icon,
  ViewIcon,
  Wallet02Icon,
} from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';

const ACCESS_ROLE_ICONS: Record<string, IconSvgElement> = {
  org_owner: CrownIcon,
  org_admin: Shield01Icon,
  accountant: Wallet02Icon,
  preparer: FileEditIcon,
  approver: CheckmarkCircle02Icon,
  viewer: ViewIcon,
};

const ACCESS_ROLE_TONES: Record<string, string> = {
  org_owner: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  org_admin: 'bg-primary/10 text-primary',
  accountant: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  preparer: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  approver: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  viewer: 'bg-muted text-muted-foreground',
};

const ACCESS_ROLE_LABEL_KEYS = {
  org_owner: 'roles.access.org_owner',
  org_admin: 'roles.access.org_admin',
  accountant: 'roles.access.accountant',
  preparer: 'roles.access.preparer',
  approver: 'roles.access.approver',
  viewer: 'roles.access.viewer',
} as const;

type AccessRoleLabelKey = (typeof ACCESS_ROLE_LABEL_KEYS)[keyof typeof ACCESS_ROLE_LABEL_KEYS];
type AccessRoleCode = keyof typeof ACCESS_ROLE_LABEL_KEYS;

function isAccessRoleCode(roleCode: string): roleCode is AccessRoleCode {
  return Object.prototype.hasOwnProperty.call(ACCESS_ROLE_LABEL_KEYS, roleCode);
}

/** Icône et ton visuel partagé d’un rôle organisationnel. */
export function getAccessRolePresentation(roleCode: string): {
  icon: IconSvgElement;
  toneClassName: string;
} {
  return {
    icon: ACCESS_ROLE_ICONS[roleCode] ?? Key01Icon,
    toneClassName: ACCESS_ROLE_TONES[roleCode] ?? 'bg-muted text-muted-foreground',
  };
}

/** Clé traduisible du libellé d’un rôle connu, ou `null` pour un rôle personnalisé. */
export function getAccessRoleLabelKey(roleCode: string): AccessRoleLabelKey | null {
  return isAccessRoleCode(roleCode) ? ACCESS_ROLE_LABEL_KEYS[roleCode] : null;
}
