export interface ShellRouteMeta {
  hideGlobalTopBar?: boolean;
}

export interface HomeTadabburModuleLink {
  id: 'quran' | 'ahadith' | 'fiqh' | 'ibadah' | 'names' | 'books';
  title: string;
  subtitle: string;
  path: string;
  icon:
    | 'book-outline'
    | 'document-text-outline'
    | 'scale-outline'
    | 'moon-outline'
    | 'sparkles-outline'
    | 'library-outline';
}

export const HOME_TADABBUR_MODULES: ReadonlyArray<HomeTadabburModuleLink> = [
  {
    id: 'quran',
    title: 'Quran',
    subtitle: 'Mushaf & Study',
    path: '/tadabbur/quran',
    icon: 'book-outline',
  },
  {
    id: 'ahadith',
    title: 'Ahadith',
    subtitle: 'Prophetic Traditions',
    path: '/tadabbur/hadith',
    icon: 'document-text-outline',
  },
  {
    id: 'fiqh',
    title: 'Fiqh',
    subtitle: 'Verified Hanafi Rulings',
    path: '/tadabbur/fiqh',
    icon: 'scale-outline',
  },
  {
    id: 'ibadah',
    title: 'Ibadah',
    subtitle: 'Duas, Azkar & Guides',
    path: '/tadabbur/ibadah',
    icon: 'moon-outline',
  },
  {
    id: 'names',
    title: 'Names',
    subtitle: 'Verified Muslim Names',
    path: '/tadabbur/names',
    icon: 'sparkles-outline',
  },
  {
    id: 'books',
    title: 'Books',
    subtitle: 'Classical Sunni Library',
    path: '/books',
    icon: 'library-outline',
  },
] as const;

/**
 * Computes whether the global top bar should be hidden.
 * Defaults to false in Phase 1; Phase 3 Tadabbur Index/Reader surfaces can
 * set either explicit context state or route meta to true so headers never stack.
 */
export function shouldHideGlobalTopBar(
  contextHideGlobalTopBar: boolean,
  routeMeta?: ShellRouteMeta
): boolean {
  return Boolean(contextHideGlobalTopBar || routeMeta?.hideGlobalTopBar);
}

/**
 * Backward-compatible redirect resolver for legacy Masail routes -> Fiqh routes.
 * Returns null when no redirect is needed.
 */
export function resolveMasailRedirectPath(
  pathname: string,
  search = ''
): string | null {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const suffixQuery = search ? (search.startsWith('?') ? search : `?${search}`) : '';

  if (cleanPath === '/masail') {
    return `/tadabbur/fiqh${suffixQuery}`;
  }
  if (cleanPath.startsWith('/masail/')) {
    const rest = cleanPath.slice('/masail'.length);
    return `/tadabbur/fiqh${rest}${suffixQuery}`;
  }
  if (cleanPath === '/tadabbur/masail') {
    return `/tadabbur/fiqh${suffixQuery}`;
  }
  if (cleanPath.startsWith('/tadabbur/masail/')) {
    const rest = cleanPath.slice('/tadabbur/masail'.length);
    return `/tadabbur/fiqh${rest}${suffixQuery}`;
  }
  if (cleanPath === '/tadabbur/saved/masail') {
    return `/tadabbur/saved/fiqh${suffixQuery}`;
  }
  return null;
}
