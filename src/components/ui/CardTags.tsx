import type { Tag } from '../../types';
import ChipLine, { tagLineChip } from './ChipLine';

/**
 * The tags of a card in one line, so cards of a row stay equally tall
 * (`ChipLine`: as many as fit whole, the rest as "+N").
 */
export default function CardTags({ tags, className = 'mt-2' }: {
  tags: Tag[];
  /** Placement: under a card's title by default. */
  className?: string;
}) {
  return <ChipLine chips={tags.map((tag) => tagLineChip(tag))} className={className} />;
}
