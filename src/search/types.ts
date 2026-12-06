// The shape of `/search-index.json` (AD-6, format version 1). The palette (#60, #62) reads it, the build writes it.

/** `article`: one per published Article; `heading`: one per h2/h3 of one; `series`: one per Series. */
export type RecordKind = 'article' | 'heading' | 'series';

export type SearchRecord = {
  kind: RecordKind;
  /** The Article slug (article, heading) or the Series slug (series). */
  slug: string;
  /** Heading records only: the loader's heading id, the `#fragment` of the article page. */
  anchor?: string;
  /** Article title, heading text or series title. */
  title: string;
  /** Article summary or series description; absent on heading records. */
  summary?: string;
  /** The display title of the series the article belongs to; a series record carries its own title. */
  series: string;
  /** Article: the loader's prose text. Heading: that section's prose. Series: its description. */
  text: string;
};

export type SearchIndex = { v: 1; records: SearchRecord[] };
