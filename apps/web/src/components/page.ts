/** A phone column that widens on tablets and computers (ADR 0020). */
export const PAGE =
  'mx-auto flex max-w-md flex-col gap-5 p-6 md:max-w-3xl lg:max-w-[85rem] lg:px-10';

/** Forms and settings: wider than a phone, but short enough lines to fill in comfortably. */
export const FORM_PAGE = 'mx-auto flex max-w-md flex-col gap-6 p-6 md:max-w-2xl lg:py-10';

/**
 * Two columns on a computer. On a phone they follow each other, so what comes first in the code
 * comes first on the phone.
 */
export const COLUMNS = 'flex flex-col gap-6 lg:grid lg:items-start lg:gap-8';

/** A list of cards: one column on a phone, two where there is room. */
export const CARD_GRID = 'grid gap-2 md:grid-cols-2 lg:gap-3';
