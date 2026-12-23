import { routes } from './routes';

export interface NavItem {
  label: string;
  href: string;
}

/** Primary navigation, in display order. The header renders no <nav> while this is empty. */
export const primaryNav: readonly NavItem[] = [
  { label: 'Articles', href: routes.articles() },
  { label: 'Categories', href: routes.categories() },
  { label: 'Connections', href: routes.connections() },
];

/** Accessible name for the primary navigation landmark. */
export const primaryNavLabel = 'Primary';

export const homeHref = routes.home();
