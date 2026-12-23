/**
 * The interface's symbols as components, one per lucide export the app uses and
 * under the same name. The interface imports its icons from here, not from
 * `lucide-react`.
 *
 * Each draws what the icon pack in use gives for its symbol name
 * (`iconPacks.ts`, chosen under Settings → Design) and lucide's own glyph where
 * the pack has none — so with the lucide pack this is lucide itself. Either way
 * it is a lucide icon in every respect but the drawing (`size`, `className`,
 * colour from the text) and keeps the class of the lucide glyph
 * (`lucide-layout-grid`), which selectors that outlive a session rely on.
 * `Image`, `Infinity` and `Map` are exported under those names without
 * shadowing the globals in here. A symbol the app newly needs gets a line here
 * and, for the emerald cut, a path in `emeraldIcons.ts`.
 */
import { createElement, forwardRef } from 'react';
import { Icon as LucideBase, type LucideIcon, type LucideProps } from 'lucide-react';
import {
  LucideALargeSmall,
  LucideActivity,
  LucideAlertCircle,
  LucideAlertTriangle,
  LucideAlignCenter,
  LucideAlignHorizontalDistributeCenter,
  LucideAlignHorizontalJustifyCenter,
  LucideAlignHorizontalJustifyEnd,
  LucideAlignHorizontalJustifyStart,
  LucideAlignLeft,
  LucideAlignRight,
  LucideAlignVerticalDistributeCenter,
  LucideAlignVerticalJustifyCenter,
  LucideAlignVerticalJustifyEnd,
  LucideAlignVerticalJustifyStart,
  LucideAnchor,
  LucideArchive,
  LucideArchiveRestore,
  LucideArrowDown,
  LucideArrowDown10,
  LucideArrowDownAZ,
  LucideArrowDownToLine,
  LucideArrowDownZA,
  LucideArrowLeft,
  LucideArrowLeftRight,
  LucideArrowRight,
  LucideArrowRightLeft,
  LucideArrowRightToLine,
  LucideArrowUp,
  LucideArrowUpDown,
  LucideAsterisk,
  LucideAtom,
  LucideBan,
  LucideBetweenHorizontalEnd,
  LucideBetweenHorizontalStart,
  LucideBetweenVerticalEnd,
  LucideBetweenVerticalStart,
  LucideBird,
  LucideBold,
  LucideBookA,
  LucideBookMarked,
  LucideBookOpen,
  LucideBookmarkPlus,
  LucideBox,
  LucideBrain,
  LucideBriefcase,
  LucideBringToFront,
  LucideBrush,
  LucideCalculator,
  LucideCalendar,
  LucideCalendarArrowDown,
  LucideCalendarArrowUp,
  LucideCalendarCheck,
  LucideCalendarClock,
  LucideCalendarDays,
  LucideCalendarOff,
  LucideCalendarPlus,
  LucideCalendarRange,
  LucideCalendarX,
  LucideCamera,
  LucideCaseSensitive,
  LucideCastle,
  LucideCat,
  LucideCheck,
  LucideCheckSquare,
  LucideChevronDown,
  LucideChevronLeft,
  LucideChevronRight,
  LucideChevronUp,
  LucideChevronsDownUp,
  LucideChevronsUpDown,
  LucideChurch,
  LucideCircle,
  LucideCircleAlert,
  LucideCircleHelp,
  LucideClipboardPaste,
  LucideClock,
  LucideCloud,
  LucideCloudOff,
  LucideCode,
  LucideCoffee,
  LucideColumns2,
  LucideCompass,
  LucideCopy,
  LucideCopyPlus,
  LucideCornerDownRight,
  LucideCrown,
  LucideDatabaseBackup,
  LucideDice5,
  LucideDownload,
  LucideDroplet,
  LucideDumbbell,
  LucideEraser,
  LucideExternalLink,
  LucideEye,
  LucideEyeOff,
  LucideFeather,
  LucideFileDown,
  LucideFileImage,
  LucideFileText,
  LucideFileUp,
  LucideFiles,
  LucideFilm,
  LucideFilter,
  LucideFish,
  LucideFlag,
  LucideFlame,
  LucideFlaskConical,
  LucideFlipHorizontal2,
  LucideFlower2,
  LucideFolder,
  LucideFolderHeart,
  LucideFolderOpen,
  LucideFrame,
  LucideGamepad2,
  LucideGem,
  LucideGhost,
  LucideGift,
  LucideGitBranch,
  LucideGlobe,
  LucideGraduationCap,
  LucideGrid2x2X,
  LucideGrid3x3,
  LucideGripVertical,
  LucideGroup,
  LucideHammer,
  LucideHardDrive,
  LucideHash,
  LucideHeading1,
  LucideHeading2,
  LucideHeading3,
  LucideHeart,
  LucideHeartPulse,
  LucideHexagon,
  LucideHighlighter,
  LucideHistory,
  LucideHome,
  LucideHourglass,
  LucideHouse,
  LucideImage,
  LucideImageDown,
  LucideImageOff,
  LucideImagePlus,
  LucideImages,
  LucideInfinity,
  LucideInfo,
  LucideItalic,
  LucideKey,
  LucideKeyRound,
  LucideKeyboard,
  LucideLandmark,
  LucideLanguages,
  LucideLasso,
  LucideLayers,
  LucideLayers2,
  LucideLayoutDashboard,
  LucideLayoutGrid,
  LucideLayoutList,
  LucideLeaf,
  LucideLibrary,
  LucideLibraryBig,
  LucideLightbulb,
  LucideLink,
  LucideLink2,
  LucideList,
  LucideListChecks,
  LucideListFilter,
  LucideListOrdered,
  LucideListTodo,
  LucideListTree,
  LucideListX,
  LucideLoader2,
  LucideLock,
  LucideLockOpen,
  LucideMail,
  LucideMap,
  LucideMaximize,
  LucideMaximize2,
  LucideMenu,
  LucideMessageCircle,
  LucideMinimize2,
  LucideMinus,
  LucideMonitorCog,
  LucideMonitorOff,
  LucideMoon,
  LucideMoreHorizontal,
  LucideMountain,
  LucideMousePointer2,
  LucideMousePointerClick,
  LucideMousePointerSquareDashed,
  LucideMove,
  LucideMusic,
  LucideNewspaper,
  LucideNotebook,
  LucideNotebookPen,
  LucideOrbit,
  LucidePaintBucket,
  LucidePaintbrush,
  LucidePalette,
  LucidePanelBottom,
  LucidePanelLeft,
  LucidePanelRight,
  LucidePanelTop,
  LucidePanelTopOpen,
  LucidePanelsTopLeft,
  LucidePawPrint,
  LucidePenLine,
  LucidePenTool,
  LucidePencil,
  LucidePilcrow,
  LucidePill,
  LucidePin,
  LucidePinOff,
  LucidePipette,
  LucidePlane,
  LucidePlay,
  LucidePlus,
  LucidePuzzle,
  LucidePyramid,
  LucideQuote,
  LucideRedo,
  LucideRefreshCw,
  LucideReplace,
  LucideRocket,
  LucideRotateCcw,
  LucideRuler,
  LucideScaling,
  LucideScissors,
  LucideScrollText,
  LucideSearch,
  LucideSearchX,
  LucideSendToBack,
  LucideSettings,
  LucideShapes,
  LucideShield,
  LucideShieldCheck,
  LucideSkull,
  LucideSlidersHorizontal,
  LucideSmartphone,
  LucideSmile,
  LucideSnowflake,
  LucideSparkles,
  LucideSprout,
  LucideSquare,
  LucideSquareCheckBig,
  LucideSquareDashed,
  LucideSquarePlus,
  LucideStar,
  LucideStretchHorizontal,
  LucideStrikethrough,
  LucideSun,
  LucideSunrise,
  LucideSunset,
  LucideSwatchBook,
  LucideSword,
  LucideSwords,
  LucideTable,
  LucideTableColumnsSplit,
  LucideTableRowsSplit,
  LucideTag,
  LucideTarget,
  LucideTelescope,
  LucideTent,
  LucideTextCursorInput,
  LucideTextSelect,
  LucideTimer,
  LucideToggleLeft,
  LucideToggleRight,
  LucideTrash2,
  LucideTrees,
  LucideTriangleAlert,
  LucideTrophy,
  LucideType,
  LucideUndo,
  LucideUngroup,
  LucideUnlink,
  LucideUpload,
  LucideUser,
  LucideUsers,
  LucideUtensils,
  LucideWallpaper,
  LucideWandSparkles,
  LucideWaves,
  LucideWeight,
  LucideWholeWord,
  LucideWind,
  LucideWine,
  LucideX,
  LucideZap,
  LucideZoomIn,
  LucideZoomOut,
} from 'lucide-react';
import type { EmeraldIconName } from './emeraldIcons';
import { useActiveIconPack } from './iconPackState';

export type { LucideIcon, LucideProps };

/** lucide's own class for an export name: `LayoutGrid` gives `lucide-layout-grid`. */
function lucideClass(lucideName: string): string {
  return `lucide-${lucideName.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}`;
}

/**
 * The symbol `name` as an icon component: the pack's path where it has one,
 * `Original` (lucide's glyph, or a block's own drawing) where it has none.
 */
export function emeraldIcon(name: EmeraldIconName, lucideName: string, Original: LucideIcon): LucideIcon {
  const ownClass = lucideClass(lucideName);
  const Icon = forwardRef<SVGSVGElement, LucideProps>(({ className, ...props }, ref) => {
    const pack = useActiveIconPack();
    const d = pack.icons[name];
    const classes = className ? `${ownClass} ${className}` : ownClass;
    if (!d) return createElement(Original, { ...props, ref, className: classes });
    return createElement(LucideBase, {
      strokeWidth: pack.strokeWidth,
      ...props,
      ref,
      className: classes,
      iconNode: [['path', { d, key: 'pack' }]],
    });
  });
  Icon.displayName = lucideName;
  return Icon;
}

export const ListFilter = /* @__PURE__ */ emeraldIcon('list-filter', 'ListFilter', LucideListFilter);
export const Calculator = /* @__PURE__ */ emeraldIcon('calculator', 'Calculator', LucideCalculator);
export const FileImage = /* @__PURE__ */ emeraldIcon('file-image', 'FileImage', LucideFileImage);
export const Scaling = /* @__PURE__ */ emeraldIcon('scaling', 'Scaling', LucideScaling);
export const LibraryBig = /* @__PURE__ */ emeraldIcon('library-big', 'LibraryBig', LucideLibraryBig);
export const ALargeSmall = /* @__PURE__ */ emeraldIcon('a-large-small', 'ALargeSmall', LucideALargeSmall);
export const Activity = /* @__PURE__ */ emeraldIcon('activity', 'Activity', LucideActivity);
export const AlertCircle = /* @__PURE__ */ emeraldIcon('circle-alert', 'AlertCircle', LucideAlertCircle);
export const AlertTriangle = /* @__PURE__ */ emeraldIcon('triangle-alert', 'AlertTriangle', LucideAlertTriangle);
export const AlignCenter = /* @__PURE__ */ emeraldIcon('align-center', 'AlignCenter', LucideAlignCenter);
export const AlignHorizontalDistributeCenter = /* @__PURE__ */ emeraldIcon('align-horizontal-distribute-center', 'AlignHorizontalDistributeCenter', LucideAlignHorizontalDistributeCenter);
export const AlignHorizontalJustifyCenter = /* @__PURE__ */ emeraldIcon('align-horizontal-justify-center', 'AlignHorizontalJustifyCenter', LucideAlignHorizontalJustifyCenter);
export const AlignHorizontalJustifyEnd = /* @__PURE__ */ emeraldIcon('align-horizontal-justify-end', 'AlignHorizontalJustifyEnd', LucideAlignHorizontalJustifyEnd);
export const AlignHorizontalJustifyStart = /* @__PURE__ */ emeraldIcon('align-horizontal-justify-start', 'AlignHorizontalJustifyStart', LucideAlignHorizontalJustifyStart);
export const AlignLeft = /* @__PURE__ */ emeraldIcon('align-left', 'AlignLeft', LucideAlignLeft);
export const AlignRight = /* @__PURE__ */ emeraldIcon('align-right', 'AlignRight', LucideAlignRight);
export const AlignVerticalDistributeCenter = /* @__PURE__ */ emeraldIcon('align-vertical-distribute-center', 'AlignVerticalDistributeCenter', LucideAlignVerticalDistributeCenter);
export const AlignVerticalJustifyCenter = /* @__PURE__ */ emeraldIcon('align-vertical-justify-center', 'AlignVerticalJustifyCenter', LucideAlignVerticalJustifyCenter);
export const AlignVerticalJustifyEnd = /* @__PURE__ */ emeraldIcon('align-vertical-justify-end', 'AlignVerticalJustifyEnd', LucideAlignVerticalJustifyEnd);
export const AlignVerticalJustifyStart = /* @__PURE__ */ emeraldIcon('align-vertical-justify-start', 'AlignVerticalJustifyStart', LucideAlignVerticalJustifyStart);
export const Anchor = /* @__PURE__ */ emeraldIcon('anchor', 'Anchor', LucideAnchor);
export const Archive = /* @__PURE__ */ emeraldIcon('archive', 'Archive', LucideArchive);
export const ArchiveRestore = /* @__PURE__ */ emeraldIcon('archive-restore', 'ArchiveRestore', LucideArchiveRestore);
export const ArrowDown = /* @__PURE__ */ emeraldIcon('arrow-down', 'ArrowDown', LucideArrowDown);
export const ArrowDown10 = /* @__PURE__ */ emeraldIcon('arrow-down-1-0', 'ArrowDown10', LucideArrowDown10);
export const ArrowDownAZ = /* @__PURE__ */ emeraldIcon('arrow-down-a-z', 'ArrowDownAZ', LucideArrowDownAZ);
export const ArrowDownToLine = /* @__PURE__ */ emeraldIcon('arrow-down-to-line', 'ArrowDownToLine', LucideArrowDownToLine);
export const ArrowDownZA = /* @__PURE__ */ emeraldIcon('arrow-down-z-a', 'ArrowDownZA', LucideArrowDownZA);
export const ArrowLeft = /* @__PURE__ */ emeraldIcon('arrow-left', 'ArrowLeft', LucideArrowLeft);
export const ArrowLeftRight = /* @__PURE__ */ emeraldIcon('arrow-left-right', 'ArrowLeftRight', LucideArrowLeftRight);
export const ArrowRight = /* @__PURE__ */ emeraldIcon('arrow-right', 'ArrowRight', LucideArrowRight);
export const ArrowRightLeft = /* @__PURE__ */ emeraldIcon('arrow-right-left', 'ArrowRightLeft', LucideArrowRightLeft);
export const ArrowRightToLine = /* @__PURE__ */ emeraldIcon('arrow-right-to-line', 'ArrowRightToLine', LucideArrowRightToLine);
export const ArrowUp = /* @__PURE__ */ emeraldIcon('arrow-up', 'ArrowUp', LucideArrowUp);
export const ArrowUpDown = /* @__PURE__ */ emeraldIcon('arrow-up-down', 'ArrowUpDown', LucideArrowUpDown);
export const Asterisk = /* @__PURE__ */ emeraldIcon('asterisk', 'Asterisk', LucideAsterisk);
export const Atom = /* @__PURE__ */ emeraldIcon('atom', 'Atom', LucideAtom);
export const Ban = /* @__PURE__ */ emeraldIcon('ban', 'Ban', LucideBan);
export const BetweenHorizontalEnd = /* @__PURE__ */ emeraldIcon('between-horizontal-end', 'BetweenHorizontalEnd', LucideBetweenHorizontalEnd);
export const BetweenHorizontalStart = /* @__PURE__ */ emeraldIcon('between-horizontal-start', 'BetweenHorizontalStart', LucideBetweenHorizontalStart);
export const BetweenVerticalEnd = /* @__PURE__ */ emeraldIcon('between-vertical-end', 'BetweenVerticalEnd', LucideBetweenVerticalEnd);
export const BetweenVerticalStart = /* @__PURE__ */ emeraldIcon('between-vertical-start', 'BetweenVerticalStart', LucideBetweenVerticalStart);
export const Bird = /* @__PURE__ */ emeraldIcon('bird', 'Bird', LucideBird);
export const Bold = /* @__PURE__ */ emeraldIcon('bold', 'Bold', LucideBold);
export const BookA = /* @__PURE__ */ emeraldIcon('book-a', 'BookA', LucideBookA);
export const BookMarked = /* @__PURE__ */ emeraldIcon('book-marked', 'BookMarked', LucideBookMarked);
export const BookOpen = /* @__PURE__ */ emeraldIcon('book-open', 'BookOpen', LucideBookOpen);
export const BookmarkPlus = /* @__PURE__ */ emeraldIcon('bookmark-plus', 'BookmarkPlus', LucideBookmarkPlus);
export const Box = /* @__PURE__ */ emeraldIcon('blocks', 'Box', LucideBox);
export const Brain = /* @__PURE__ */ emeraldIcon('brain', 'Brain', LucideBrain);
export const Briefcase = /* @__PURE__ */ emeraldIcon('briefcase', 'Briefcase', LucideBriefcase);
export const BringToFront = /* @__PURE__ */ emeraldIcon('bring-to-front', 'BringToFront', LucideBringToFront);
export const Brush = /* @__PURE__ */ emeraldIcon('brush', 'Brush', LucideBrush);
export const Calendar = /* @__PURE__ */ emeraldIcon('calendar', 'Calendar', LucideCalendar);
export const CalendarArrowDown = /* @__PURE__ */ emeraldIcon('calendar-arrow-down', 'CalendarArrowDown', LucideCalendarArrowDown);
export const CalendarArrowUp = /* @__PURE__ */ emeraldIcon('calendar-arrow-up', 'CalendarArrowUp', LucideCalendarArrowUp);
export const CalendarCheck = /* @__PURE__ */ emeraldIcon('calendar-check', 'CalendarCheck', LucideCalendarCheck);
export const CalendarClock = /* @__PURE__ */ emeraldIcon('calendar-clock', 'CalendarClock', LucideCalendarClock);
export const CalendarDays = /* @__PURE__ */ emeraldIcon('calendar-days', 'CalendarDays', LucideCalendarDays);
export const CalendarOff = /* @__PURE__ */ emeraldIcon('calendar-off', 'CalendarOff', LucideCalendarOff);
export const CalendarPlus = /* @__PURE__ */ emeraldIcon('calendar-plus', 'CalendarPlus', LucideCalendarPlus);
export const CalendarRange = /* @__PURE__ */ emeraldIcon('calendar-range', 'CalendarRange', LucideCalendarRange);
export const CalendarX = /* @__PURE__ */ emeraldIcon('calendar-x', 'CalendarX', LucideCalendarX);
export const Camera = /* @__PURE__ */ emeraldIcon('camera', 'Camera', LucideCamera);
export const CaseSensitive = /* @__PURE__ */ emeraldIcon('case-sensitive', 'CaseSensitive', LucideCaseSensitive);
export const Castle = /* @__PURE__ */ emeraldIcon('castle', 'Castle', LucideCastle);
export const Cat = /* @__PURE__ */ emeraldIcon('cat', 'Cat', LucideCat);
export const Check = /* @__PURE__ */ emeraldIcon('check', 'Check', LucideCheck);
export const CheckSquare = /* @__PURE__ */ emeraldIcon('tasks', 'CheckSquare', LucideCheckSquare);
export const ChevronDown = /* @__PURE__ */ emeraldIcon('chevron-down', 'ChevronDown', LucideChevronDown);
export const ChevronLeft = /* @__PURE__ */ emeraldIcon('chevron-left', 'ChevronLeft', LucideChevronLeft);
export const ChevronRight = /* @__PURE__ */ emeraldIcon('chevron-right', 'ChevronRight', LucideChevronRight);
export const ChevronUp = /* @__PURE__ */ emeraldIcon('chevron-up', 'ChevronUp', LucideChevronUp);
export const ChevronsDownUp = /* @__PURE__ */ emeraldIcon('chevrons-down-up', 'ChevronsDownUp', LucideChevronsDownUp);
export const ChevronsUpDown = /* @__PURE__ */ emeraldIcon('chevrons-up-down', 'ChevronsUpDown', LucideChevronsUpDown);
export const Church = /* @__PURE__ */ emeraldIcon('church', 'Church', LucideChurch);
export const Circle = /* @__PURE__ */ emeraldIcon('circle', 'Circle', LucideCircle);
export const CircleAlert = /* @__PURE__ */ emeraldIcon('circle-alert', 'CircleAlert', LucideCircleAlert);
export const CircleHelp = /* @__PURE__ */ emeraldIcon('circle-help', 'CircleHelp', LucideCircleHelp);
export const ClipboardPaste = /* @__PURE__ */ emeraldIcon('clipboard-paste', 'ClipboardPaste', LucideClipboardPaste);
export const Clock = /* @__PURE__ */ emeraldIcon('clock', 'Clock', LucideClock);
export const Cloud = /* @__PURE__ */ emeraldIcon('cloud', 'Cloud', LucideCloud);
export const CloudOff = /* @__PURE__ */ emeraldIcon('cloud-off', 'CloudOff', LucideCloudOff);
export const Code = /* @__PURE__ */ emeraldIcon('code', 'Code', LucideCode);
export const Coffee = /* @__PURE__ */ emeraldIcon('coffee', 'Coffee', LucideCoffee);
export const Columns2 = /* @__PURE__ */ emeraldIcon('columns-2', 'Columns2', LucideColumns2);
export const Compass = /* @__PURE__ */ emeraldIcon('compass', 'Compass', LucideCompass);
export const Copy = /* @__PURE__ */ emeraldIcon('copy', 'Copy', LucideCopy);
export const CopyPlus = /* @__PURE__ */ emeraldIcon('templates', 'CopyPlus', LucideCopyPlus);
export const CornerDownRight = /* @__PURE__ */ emeraldIcon('corner-down-right', 'CornerDownRight', LucideCornerDownRight);
export const Crown = /* @__PURE__ */ emeraldIcon('crown', 'Crown', LucideCrown);
export const DatabaseBackup = /* @__PURE__ */ emeraldIcon('database-backup', 'DatabaseBackup', LucideDatabaseBackup);
export const Dice5 = /* @__PURE__ */ emeraldIcon('dice-5', 'Dice5', LucideDice5);
export const Download = /* @__PURE__ */ emeraldIcon('download', 'Download', LucideDownload);
export const Droplet = /* @__PURE__ */ emeraldIcon('drop', 'Droplet', LucideDroplet);
export const Dumbbell = /* @__PURE__ */ emeraldIcon('dumbbell', 'Dumbbell', LucideDumbbell);
export const Eraser = /* @__PURE__ */ emeraldIcon('eraser', 'Eraser', LucideEraser);
export const ExternalLink = /* @__PURE__ */ emeraldIcon('external-link', 'ExternalLink', LucideExternalLink);
export const Eye = /* @__PURE__ */ emeraldIcon('eye', 'Eye', LucideEye);
export const EyeOff = /* @__PURE__ */ emeraldIcon('eye-off', 'EyeOff', LucideEyeOff);
export const Feather = /* @__PURE__ */ emeraldIcon('feather', 'Feather', LucideFeather);
export const FileDown = /* @__PURE__ */ emeraldIcon('file-down', 'FileDown', LucideFileDown);
export const FileText = /* @__PURE__ */ emeraldIcon('entry', 'FileText', LucideFileText);
export const FileUp = /* @__PURE__ */ emeraldIcon('file-up', 'FileUp', LucideFileUp);
export const Files = /* @__PURE__ */ emeraldIcon('entries', 'Files', LucideFiles);
export const Film = /* @__PURE__ */ emeraldIcon('film', 'Film', LucideFilm);
export const Filter = /* @__PURE__ */ emeraldIcon('filter', 'Filter', LucideFilter);
export const Fish = /* @__PURE__ */ emeraldIcon('fish', 'Fish', LucideFish);
export const Flag = /* @__PURE__ */ emeraldIcon('flag', 'Flag', LucideFlag);
export const Flame = /* @__PURE__ */ emeraldIcon('flame', 'Flame', LucideFlame);
export const FlaskConical = /* @__PURE__ */ emeraldIcon('potion', 'FlaskConical', LucideFlaskConical);
export const FlipHorizontal2 = /* @__PURE__ */ emeraldIcon('flip-horizontal-2', 'FlipHorizontal2', LucideFlipHorizontal2);
export const Flower2 = /* @__PURE__ */ emeraldIcon('flower-2', 'Flower2', LucideFlower2);
export const Folder = /* @__PURE__ */ emeraldIcon('folder', 'Folder', LucideFolder);
export const FolderHeart = /* @__PURE__ */ emeraldIcon('folder-heart', 'FolderHeart', LucideFolderHeart);
export const FolderOpen = /* @__PURE__ */ emeraldIcon('categories', 'FolderOpen', LucideFolderOpen);
export const Frame = /* @__PURE__ */ emeraldIcon('frame', 'Frame', LucideFrame);
export const Gamepad2 = /* @__PURE__ */ emeraldIcon('gamepad-2', 'Gamepad2', LucideGamepad2);
export const Gem = /* @__PURE__ */ emeraldIcon('crystal', 'Gem', LucideGem);
export const Ghost = /* @__PURE__ */ emeraldIcon('ghost', 'Ghost', LucideGhost);
export const Gift = /* @__PURE__ */ emeraldIcon('gift', 'Gift', LucideGift);
export const GitBranch = /* @__PURE__ */ emeraldIcon('git-branch', 'GitBranch', LucideGitBranch);
export const Globe = /* @__PURE__ */ emeraldIcon('globe', 'Globe', LucideGlobe);
export const GraduationCap = /* @__PURE__ */ emeraldIcon('graduation-cap', 'GraduationCap', LucideGraduationCap);
export const Grid2x2X = /* @__PURE__ */ emeraldIcon('grid-2x2-x', 'Grid2x2X', LucideGrid2x2X);
export const Grid3x3 = /* @__PURE__ */ emeraldIcon('grid-3x3', 'Grid3x3', LucideGrid3x3);
export const GripVertical = /* @__PURE__ */ emeraldIcon('grip-vertical', 'GripVertical', LucideGripVertical);
export const Group = /* @__PURE__ */ emeraldIcon('group', 'Group', LucideGroup);
export const Hammer = /* @__PURE__ */ emeraldIcon('hammer', 'Hammer', LucideHammer);
export const HardDrive = /* @__PURE__ */ emeraldIcon('hard-drive', 'HardDrive', LucideHardDrive);
export const Hash = /* @__PURE__ */ emeraldIcon('hash', 'Hash', LucideHash);
export const Heading1 = /* @__PURE__ */ emeraldIcon('heading-1', 'Heading1', LucideHeading1);
export const Heading2 = /* @__PURE__ */ emeraldIcon('heading-2', 'Heading2', LucideHeading2);
export const Heading3 = /* @__PURE__ */ emeraldIcon('heading-3', 'Heading3', LucideHeading3);
export const Heart = /* @__PURE__ */ emeraldIcon('heart', 'Heart', LucideHeart);
export const HeartPulse = /* @__PURE__ */ emeraldIcon('heart-pulse', 'HeartPulse', LucideHeartPulse);
export const Hexagon = /* @__PURE__ */ emeraldIcon('hexagon', 'Hexagon', LucideHexagon);
export const Highlighter = /* @__PURE__ */ emeraldIcon('highlighter', 'Highlighter', LucideHighlighter);
export const History = /* @__PURE__ */ emeraldIcon('history', 'History', LucideHistory);
export const Home = /* @__PURE__ */ emeraldIcon('home', 'Home', LucideHome);
export const Hourglass = /* @__PURE__ */ emeraldIcon('hourglass', 'Hourglass', LucideHourglass);
export const House = /* @__PURE__ */ emeraldIcon('home', 'House', LucideHouse);
const ImageSymbol = /* @__PURE__ */ emeraldIcon('image', 'Image', LucideImage);
export const ImageDown = /* @__PURE__ */ emeraldIcon('image-down', 'ImageDown', LucideImageDown);
export const ImageIcon = /* @__PURE__ */ emeraldIcon('image', 'ImageIcon', LucideImage);
export const ImageOff = /* @__PURE__ */ emeraldIcon('image-off', 'ImageOff', LucideImageOff);
export const ImagePlus = /* @__PURE__ */ emeraldIcon('image-plus', 'ImagePlus', LucideImagePlus);
export const Images = /* @__PURE__ */ emeraldIcon('images', 'Images', LucideImages);
const InfinitySymbol = /* @__PURE__ */ emeraldIcon('infinity', 'Infinity', LucideInfinity);
export const Info = /* @__PURE__ */ emeraldIcon('info', 'Info', LucideInfo);
export const Italic = /* @__PURE__ */ emeraldIcon('italic', 'Italic', LucideItalic);
export const Key = /* @__PURE__ */ emeraldIcon('key', 'Key', LucideKey);
export const KeyRound = /* @__PURE__ */ emeraldIcon('key', 'KeyRound', LucideKeyRound);
export const Keyboard = /* @__PURE__ */ emeraldIcon('keyboard', 'Keyboard', LucideKeyboard);
export const Landmark = /* @__PURE__ */ emeraldIcon('landmark', 'Landmark', LucideLandmark);
export const Languages = /* @__PURE__ */ emeraldIcon('languages', 'Languages', LucideLanguages);
/** The lexicon's book. Not a lucide name; it keeps the class of the glyph it replaced (`lucide-languages`). */
export const Lexicon = /* @__PURE__ */ emeraldIcon('lexicon', 'Languages', LucideLanguages);
export const Lasso = /* @__PURE__ */ emeraldIcon('lasso', 'Lasso', LucideLasso);
export const Layers = /* @__PURE__ */ emeraldIcon('layers', 'Layers', LucideLayers);
export const Layers2 = /* @__PURE__ */ emeraldIcon('layers-2', 'Layers2', LucideLayers2);
export const LayoutDashboard = /* @__PURE__ */ emeraldIcon('view', 'LayoutDashboard', LucideLayoutDashboard);
export const LayoutGrid = /* @__PURE__ */ emeraldIcon('views', 'LayoutGrid', LucideLayoutGrid);
export const LayoutList = /* @__PURE__ */ emeraldIcon('layout-list', 'LayoutList', LucideLayoutList);
export const Leaf = /* @__PURE__ */ emeraldIcon('leaf', 'Leaf', LucideLeaf);
export const Library = /* @__PURE__ */ emeraldIcon('library', 'Library', LucideLibrary);
export const Lightbulb = /* @__PURE__ */ emeraldIcon('lightbulb', 'Lightbulb', LucideLightbulb);
export const Link = /* @__PURE__ */ emeraldIcon('link', 'Link', LucideLink);
export const Link2 = /* @__PURE__ */ emeraldIcon('link-2', 'Link2', LucideLink2);
export const List = /* @__PURE__ */ emeraldIcon('list', 'List', LucideList);
export const ListChecks = /* @__PURE__ */ emeraldIcon('list-checks', 'ListChecks', LucideListChecks);
export const ListOrdered = /* @__PURE__ */ emeraldIcon('list-ordered', 'ListOrdered', LucideListOrdered);
export const ListTodo = /* @__PURE__ */ emeraldIcon('list-todo', 'ListTodo', LucideListTodo);
export const ListTree = /* @__PURE__ */ emeraldIcon('list-tree', 'ListTree', LucideListTree);
export const ListX = /* @__PURE__ */ emeraldIcon('list-x', 'ListX', LucideListX);
export const Loader2 = /* @__PURE__ */ emeraldIcon('loader-2', 'Loader2', LucideLoader2);
export const Lock = /* @__PURE__ */ emeraldIcon('lock', 'Lock', LucideLock);
export const LockOpen = /* @__PURE__ */ emeraldIcon('lock-open', 'LockOpen', LucideLockOpen);
export const Mail = /* @__PURE__ */ emeraldIcon('mail', 'Mail', LucideMail);
const MapSymbol = /* @__PURE__ */ emeraldIcon('map', 'Map', LucideMap);
export const Maximize = /* @__PURE__ */ emeraldIcon('maximize', 'Maximize', LucideMaximize);
export const Maximize2 = /* @__PURE__ */ emeraldIcon('maximize-2', 'Maximize2', LucideMaximize2);
export const Menu = /* @__PURE__ */ emeraldIcon('menu', 'Menu', LucideMenu);
export const MessageCircle = /* @__PURE__ */ emeraldIcon('message-circle', 'MessageCircle', LucideMessageCircle);
export const Minimize2 = /* @__PURE__ */ emeraldIcon('minimize-2', 'Minimize2', LucideMinimize2);
export const Minus = /* @__PURE__ */ emeraldIcon('minus', 'Minus', LucideMinus);
export const MonitorCog = /* @__PURE__ */ emeraldIcon('monitor-cog', 'MonitorCog', LucideMonitorCog);
export const MonitorOff = /* @__PURE__ */ emeraldIcon('monitor-off', 'MonitorOff', LucideMonitorOff);
export const Moon = /* @__PURE__ */ emeraldIcon('moon', 'Moon', LucideMoon);
export const MoreHorizontal = /* @__PURE__ */ emeraldIcon('more', 'MoreHorizontal', LucideMoreHorizontal);
export const Mountain = /* @__PURE__ */ emeraldIcon('mountain', 'Mountain', LucideMountain);
export const MousePointer2 = /* @__PURE__ */ emeraldIcon('mouse-pointer-2', 'MousePointer2', LucideMousePointer2);
export const MousePointerClick = /* @__PURE__ */ emeraldIcon('mouse-pointer-click', 'MousePointerClick', LucideMousePointerClick);
export const MousePointerSquareDashed = /* @__PURE__ */ emeraldIcon('mouse-pointer-square-dashed', 'MousePointerSquareDashed', LucideMousePointerSquareDashed);
export const Move = /* @__PURE__ */ emeraldIcon('move', 'Move', LucideMove);
export const Music = /* @__PURE__ */ emeraldIcon('music', 'Music', LucideMusic);
export const Newspaper = /* @__PURE__ */ emeraldIcon('newspaper', 'Newspaper', LucideNewspaper);
export const Notebook = /* @__PURE__ */ emeraldIcon('notebook', 'Notebook', LucideNotebook);
export const NotebookPen = /* @__PURE__ */ emeraldIcon('notebook-pen', 'NotebookPen', LucideNotebookPen);
export const Orbit = /* @__PURE__ */ emeraldIcon('orbit', 'Orbit', LucideOrbit);
export const PaintBucket = /* @__PURE__ */ emeraldIcon('paint-bucket', 'PaintBucket', LucidePaintBucket);
export const Paintbrush = /* @__PURE__ */ emeraldIcon('paintbrush', 'Paintbrush', LucidePaintbrush);
export const Palette = /* @__PURE__ */ emeraldIcon('palette', 'Palette', LucidePalette);
export const PanelBottom = /* @__PURE__ */ emeraldIcon('panel-bottom', 'PanelBottom', LucidePanelBottom);
export const PanelLeft = /* @__PURE__ */ emeraldIcon('panel-left', 'PanelLeft', LucidePanelLeft);
export const PanelRight = /* @__PURE__ */ emeraldIcon('panel-right', 'PanelRight', LucidePanelRight);
export const PanelTop = /* @__PURE__ */ emeraldIcon('panel-top', 'PanelTop', LucidePanelTop);
export const PanelTopOpen = /* @__PURE__ */ emeraldIcon('panel-top-open', 'PanelTopOpen', LucidePanelTopOpen);
export const PanelsTopLeft = /* @__PURE__ */ emeraldIcon('panels-top-left', 'PanelsTopLeft', LucidePanelsTopLeft);
export const PawPrint = /* @__PURE__ */ emeraldIcon('paw-print', 'PawPrint', LucidePawPrint);
export const PenLine = /* @__PURE__ */ emeraldIcon('pen-line', 'PenLine', LucidePenLine);
export const PenTool = /* @__PURE__ */ emeraldIcon('pen-tool', 'PenTool', LucidePenTool);
export const Pencil = /* @__PURE__ */ emeraldIcon('edit', 'Pencil', LucidePencil);
export const Pilcrow = /* @__PURE__ */ emeraldIcon('pilcrow', 'Pilcrow', LucidePilcrow);
export const Pill = /* @__PURE__ */ emeraldIcon('pill', 'Pill', LucidePill);
export const Pin = /* @__PURE__ */ emeraldIcon('pin', 'Pin', LucidePin);
export const PinOff = /* @__PURE__ */ emeraldIcon('pin-off', 'PinOff', LucidePinOff);
export const Pipette = /* @__PURE__ */ emeraldIcon('pipette', 'Pipette', LucidePipette);
export const Plane = /* @__PURE__ */ emeraldIcon('plane', 'Plane', LucidePlane);
export const Play = /* @__PURE__ */ emeraldIcon('play', 'Play', LucidePlay);
export const Plus = /* @__PURE__ */ emeraldIcon('plus', 'Plus', LucidePlus);
export const Puzzle = /* @__PURE__ */ emeraldIcon('puzzle', 'Puzzle', LucidePuzzle);
export const Pyramid = /* @__PURE__ */ emeraldIcon('pyramid', 'Pyramid', LucidePyramid);
export const Quote = /* @__PURE__ */ emeraldIcon('quote', 'Quote', LucideQuote);
export const Redo = /* @__PURE__ */ emeraldIcon('redo', 'Redo', LucideRedo);
export const RefreshCw = /* @__PURE__ */ emeraldIcon('refresh-cw', 'RefreshCw', LucideRefreshCw);
export const Replace = /* @__PURE__ */ emeraldIcon('replace', 'Replace', LucideReplace);
export const Rocket = /* @__PURE__ */ emeraldIcon('rocket', 'Rocket', LucideRocket);
export const RotateCcw = /* @__PURE__ */ emeraldIcon('rotate-ccw', 'RotateCcw', LucideRotateCcw);
export const Ruler = /* @__PURE__ */ emeraldIcon('ruler', 'Ruler', LucideRuler);
export const Scissors = /* @__PURE__ */ emeraldIcon('scissors', 'Scissors', LucideScissors);
export const ScrollText = /* @__PURE__ */ emeraldIcon('scroll-text', 'ScrollText', LucideScrollText);
export const Search = /* @__PURE__ */ emeraldIcon('search', 'Search', LucideSearch);
export const SearchX = /* @__PURE__ */ emeraldIcon('search-x', 'SearchX', LucideSearchX);
export const SendToBack = /* @__PURE__ */ emeraldIcon('send-to-back', 'SendToBack', LucideSendToBack);
export const Settings = /* @__PURE__ */ emeraldIcon('settings', 'Settings', LucideSettings);
export const Shapes = /* @__PURE__ */ emeraldIcon('symbols', 'Shapes', LucideShapes);
export const Shield = /* @__PURE__ */ emeraldIcon('shield', 'Shield', LucideShield);
export const ShieldCheck = /* @__PURE__ */ emeraldIcon('shield-check', 'ShieldCheck', LucideShieldCheck);
export const Skull = /* @__PURE__ */ emeraldIcon('skull', 'Skull', LucideSkull);
export const SlidersHorizontal = /* @__PURE__ */ emeraldIcon('sliders-horizontal', 'SlidersHorizontal', LucideSlidersHorizontal);
export const Smartphone = /* @__PURE__ */ emeraldIcon('smartphone', 'Smartphone', LucideSmartphone);
export const Smile = /* @__PURE__ */ emeraldIcon('smile', 'Smile', LucideSmile);
export const Snowflake = /* @__PURE__ */ emeraldIcon('snowflake', 'Snowflake', LucideSnowflake);
export const Sparkles = /* @__PURE__ */ emeraldIcon('sparkle', 'Sparkles', LucideSparkles);
export const Sprout = /* @__PURE__ */ emeraldIcon('sprout', 'Sprout', LucideSprout);
export const Square = /* @__PURE__ */ emeraldIcon('square', 'Square', LucideSquare);
export const SquareCheckBig = /* @__PURE__ */ emeraldIcon('square-check-big', 'SquareCheckBig', LucideSquareCheckBig);
export const SquareDashed = /* @__PURE__ */ emeraldIcon('square-dashed', 'SquareDashed', LucideSquareDashed);
export const SquarePlus = /* @__PURE__ */ emeraldIcon('square-plus', 'SquarePlus', LucideSquarePlus);
export const Star = /* @__PURE__ */ emeraldIcon('star', 'Star', LucideStar);
export const StretchHorizontal = /* @__PURE__ */ emeraldIcon('stretch-horizontal', 'StretchHorizontal', LucideStretchHorizontal);
export const Strikethrough = /* @__PURE__ */ emeraldIcon('strikethrough', 'Strikethrough', LucideStrikethrough);
export const Sun = /* @__PURE__ */ emeraldIcon('sun', 'Sun', LucideSun);
export const Sunrise = /* @__PURE__ */ emeraldIcon('sunrise', 'Sunrise', LucideSunrise);
export const Sunset = /* @__PURE__ */ emeraldIcon('sunset', 'Sunset', LucideSunset);
export const SwatchBook = /* @__PURE__ */ emeraldIcon('swatch-book', 'SwatchBook', LucideSwatchBook);
export const Sword = /* @__PURE__ */ emeraldIcon('sword', 'Sword', LucideSword);
export const Swords = /* @__PURE__ */ emeraldIcon('swords', 'Swords', LucideSwords);
export const Table = /* @__PURE__ */ emeraldIcon('table', 'Table', LucideTable);
export const TableColumnsSplit = /* @__PURE__ */ emeraldIcon('table-columns-split', 'TableColumnsSplit', LucideTableColumnsSplit);
export const TableRowsSplit = /* @__PURE__ */ emeraldIcon('table-rows-split', 'TableRowsSplit', LucideTableRowsSplit);
export const Tag = /* @__PURE__ */ emeraldIcon('tags', 'Tag', LucideTag);
export const Target = /* @__PURE__ */ emeraldIcon('target', 'Target', LucideTarget);
export const Telescope = /* @__PURE__ */ emeraldIcon('telescope', 'Telescope', LucideTelescope);
export const Tent = /* @__PURE__ */ emeraldIcon('tent', 'Tent', LucideTent);
export const TextCursorInput = /* @__PURE__ */ emeraldIcon('text-cursor-input', 'TextCursorInput', LucideTextCursorInput);
export const TextSelect = /* @__PURE__ */ emeraldIcon('text-select', 'TextSelect', LucideTextSelect);
export const Timer = /* @__PURE__ */ emeraldIcon('timer', 'Timer', LucideTimer);
export const ToggleLeft = /* @__PURE__ */ emeraldIcon('toggle-left', 'ToggleLeft', LucideToggleLeft);
export const ToggleRight = /* @__PURE__ */ emeraldIcon('toggle-right', 'ToggleRight', LucideToggleRight);
export const Trash2 = /* @__PURE__ */ emeraldIcon('trash', 'Trash2', LucideTrash2);
export const Trees = /* @__PURE__ */ emeraldIcon('trees', 'Trees', LucideTrees);
export const TriangleAlert = /* @__PURE__ */ emeraldIcon('triangle-alert', 'TriangleAlert', LucideTriangleAlert);
export const Trophy = /* @__PURE__ */ emeraldIcon('trophy', 'Trophy', LucideTrophy);
export const Type = /* @__PURE__ */ emeraldIcon('type', 'Type', LucideType);
export const Undo = /* @__PURE__ */ emeraldIcon('undo', 'Undo', LucideUndo);
export const Ungroup = /* @__PURE__ */ emeraldIcon('ungroup', 'Ungroup', LucideUngroup);
export const Unlink = /* @__PURE__ */ emeraldIcon('unlink', 'Unlink', LucideUnlink);
export const Upload = /* @__PURE__ */ emeraldIcon('upload', 'Upload', LucideUpload);
export const User = /* @__PURE__ */ emeraldIcon('user', 'User', LucideUser);
export const Users = /* @__PURE__ */ emeraldIcon('users', 'Users', LucideUsers);
export const Utensils = /* @__PURE__ */ emeraldIcon('utensils', 'Utensils', LucideUtensils);
export const Wallpaper = /* @__PURE__ */ emeraldIcon('wallpaper', 'Wallpaper', LucideWallpaper);
export const WandSparkles = /* @__PURE__ */ emeraldIcon('wand-sparkles', 'WandSparkles', LucideWandSparkles);
export const Waves = /* @__PURE__ */ emeraldIcon('waves', 'Waves', LucideWaves);
export const Weight = /* @__PURE__ */ emeraldIcon('weight', 'Weight', LucideWeight);
export const WholeWord = /* @__PURE__ */ emeraldIcon('whole-word', 'WholeWord', LucideWholeWord);
export const Wind = /* @__PURE__ */ emeraldIcon('wind', 'Wind', LucideWind);
export const Wine = /* @__PURE__ */ emeraldIcon('wine', 'Wine', LucideWine);
export const X = /* @__PURE__ */ emeraldIcon('close', 'X', LucideX);
export const Zap = /* @__PURE__ */ emeraldIcon('bolt', 'Zap', LucideZap);
export const ZoomIn = /* @__PURE__ */ emeraldIcon('zoom-in', 'ZoomIn', LucideZoomIn);
export const ZoomOut = /* @__PURE__ */ emeraldIcon('zoom-out', 'ZoomOut', LucideZoomOut);

export { ImageSymbol as Image, InfinitySymbol as Infinity, MapSymbol as Map };
