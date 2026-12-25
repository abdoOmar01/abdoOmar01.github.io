import type { Lang } from '../lib/figures';

/** The language at the root address. The other one lives under its own code, as the folders in src/pages do. */
export const DEFAULT_LANG: Lang = 'ar';

/** The address of a page in a language: the front page, or `page` such as `projects/mathani/`. */
export const pathTo = (lang: Lang, page = '') => `${lang === DEFAULT_LANG ? '/' : `/${lang}/`}${page}`;

export const otherLang = (lang: Lang): Lang => (lang === 'ar' ? 'en' : 'ar');
