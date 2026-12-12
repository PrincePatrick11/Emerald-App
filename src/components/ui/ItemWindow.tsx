import type { ReactNode } from 'react';
import Modal from './Modal';

/**
 * The window of one thing of a collection — a task, a picture, a tag: one
 * layout for all of them. A `Modal` of fixed size (800px wide, 640px tall,
 * less on a small window) whose sheet holds two columns: on the left the
 * thing's name as a large `heading` and its content (`main`), on the right
 * its properties (`side`), built like an entry's properties window — rows
 * first, then `SidebarSection`s. Each column scrolls on its own; in a window
 * narrower than the side column needs, it moves below and the sheet scrolls
 * as one. The modal's own title names the kind ("Task", "Picture", "Tag").
 */
export default function ItemWindow({ title, heading, main, side, footer, onClose }: {
  /** What kind of thing it is. */
  title: string;
  /** Its name: an input where it can be renamed, else a heading. */
  heading: ReactNode;
  main: ReactNode;
  side: ReactNode;
  footer: ReactNode;
  onClose: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      widthClassName="w-full max-w-[800px]"
      // A fixed height: the window stays put while things are added; the columns scroll.
      maxHeightClassName="h-[min(640px,90vh)]"
      bodyClassName="item-window-body"
      footer={footer}
    >
      <div className="item-window-columns">
        <div className="item-window-main">
          <div className="item-window-heading">{heading}</div>
          {main}
        </div>
        <div className="item-window-side">{side}</div>
      </div>
    </Modal>
  );
}
