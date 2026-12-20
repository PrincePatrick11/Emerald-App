/**
 * The spring with which framer-motion `Reorder` lists move their items to the new
 * position — block stack, a custom block's fields (the tab bar mirrors it in CSS, `SHIFT_TRANSITION`). One constant,
 * so that all reorderable lists feel the same.
 */
export const REORDER_SPRING = { type: 'spring', stiffness: 520, damping: 38, mass: 0.65 } as const;
