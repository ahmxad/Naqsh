import { routes } from './routes';

export interface NavItem {
  label: string;
  href: string;
}

/**
 * Primary navigation, in display order. Items are added as their pages ship
 * (Phase 5: Articles, Categories, About). The header renders no <nav> while this is empty.
 */
export const primaryNav: readonly NavItem[] = [];

/** Accessible name for the primary navigation landmark. */
export const primaryNavLabel = 'Primary';

export const homeHref = routes.home();
