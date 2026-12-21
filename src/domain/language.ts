/** Writing direction for an article language (BCP 47 primary subtag). */
const RTL_LANGS = new Set(['ar', 'fa', 'he', 'ur']);

export const textDirection = (lang: string): 'rtl' | 'ltr' => (RTL_LANGS.has(lang.split('-')[0].toLowerCase()) ? 'rtl' : 'ltr');

/** English name of a language for the admin UI, e.g. "ar" → "Arabic". */
export const languageName = (lang: string) => new Intl.DisplayNames(['en'], { type: 'language' }).of(lang) ?? lang;
