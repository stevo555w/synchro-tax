/**
 * Contrats des lignes de table des appareils utilisateur.
 *
 * Les propriétés de recherche et de facettes sont calculées côté interface;
 * elles n'altèrent pas le DTO retourné par l'API.
 */

import type { PlatformUsersControllerListUserDevicesResponse } from '@workspace/contracts/resources';

import type { AdminUserSessionDeviceClass } from '@/features/auth/sessions/table/types';
import { summarizeUserAgent } from '@/features/auth/sessions/user-agent';

/** Appareil tel que retourné par l'API utilisateur. */
export type UserDevice = PlatformUsersControllerListUserDevicesResponse[number];

/** État administratif d'un appareil. */
export type UserDeviceStatus = 'active' | 'revoked';

/** Ligne enrichie pour la recherche et les filtres locaux de TanStack Table. */
export interface UserDeviceTableRow extends UserDevice {
  /** Texte consolidé pour rechercher les principales métadonnées de l'appareil. */
  searchText: string;
  /** Type d'appareil déduit du User-Agent, avec repli sur la plateforme connue. */
  deviceClass: AdminUserSessionDeviceClass;
  /** État de révocation calculé à partir du DTO. */
  status: UserDeviceStatus;
}

/**
 * Enrichit un appareil pour la recherche et les filtres du tableau.
 *
 * @param device Appareil retourné par l'API.
 * @returns Ligne avec les champs de recherche et de facette locaux.
 */
export function toUserDeviceTableRow(device: UserDevice): UserDeviceTableRow {
  const summary = summarizeUserAgent(device.userAgent);
  const deviceClass =
    summary.device !== 'unknown'
      ? summary.device
      : device.platform === 'android' || device.platform === 'ios'
        ? 'mobile'
        : device.platform === 'desktop'
          ? 'desktop'
          : 'unknown';

  return {
    ...device,
    deviceClass,
    searchText: [device.id, device.label, device.platform, device.userAgent, device.appVersion]
      .filter((value): value is string => Boolean(value))
      .join(' '),
    status: device.revokedAt ? 'revoked' : 'active',
  };
}
