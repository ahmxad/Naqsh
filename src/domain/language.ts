/** Writing direction for an article language (BCP 47 primary subtag). */
const RTL_LANGS = new Set(['ar', 'fa', 'he', 'ur']);

export const textDirection = (lang: string): 'rtl' | 'ltr' => (RTL_LANGS.has(lang.split('-')[0].toLowerCase()) ? 'rtl' : 'ltr');
