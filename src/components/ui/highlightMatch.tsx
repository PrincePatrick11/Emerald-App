import type { ReactNode } from 'react';
import { comparable } from '../../lib/searchText';

/**
 * Marks the first place `query` stands in `text` (`.search-match`): the hits of
 * the global search, the rows of a searchable `Dropdown`.
 *
 * The lookup uses the same case-folded form with which the search found the
 * hit in the first place — otherwise a title with `don’t` would stay unmarked
 * for the input `don't` although it is in the list as a hit.
 * The cut is taken from the original, which only holds because every folding
 * swaps one character for one character.
 */
export function highlightMatch(text: string, query: string): ReactNode {
  if (!query) return text;
  const needle = comparable(query);
  const index = comparable(text).indexOf(needle);
  if (index < 0) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark className="search-match">{text.slice(index, index + needle.length)}</mark>
      {text.slice(index + needle.length)}
    </>
  );
}
