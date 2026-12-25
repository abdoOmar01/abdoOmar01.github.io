export type Lang = 'en' | 'ar';

/** Numbers in the figures of the language around them. */
export const figures = (n: number | string, lang: Lang) =>
  lang === 'ar' ? String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]) : String(n);
