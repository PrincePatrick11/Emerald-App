import { Sun } from '../emeraldIconSet';
import { generateId } from '../helpers';
import { BODY_SYMBOLS, bodyPosition, CELESTIAL_BODIES, weekdayPlanet, type CelestialBody, type ZodiacSign } from '../astro';
import { formatWeekday, type Weekday } from '../formatDate';
import type { BlockContext, BlockSettingDef, BlockValue } from './blockType';
import { blockMoment, MOMENT_SETTING } from './moment';
import { blockTypeTextKey, readBlockSettings } from './toolkit';
import type { BlockInstance, BlockTypeId } from './types';

/**
 * The astrology block (`core.astro`): where the sun, the moon and the
 * planets stand at a moment — sign and degree, "℞" for a planet moving
 * backwards — and the planet of the moment's weekday. The moment is the
 * entry's creation or one of the block's own (`MOMENT_SETTING`); what it
 * shows is worked out wherever it is shown (`lib/astro.ts`), never stored.
 * Each body and the weekday's planet is a switch of the block's settings;
 * the seven classical ones and the weekday start on, Uranus, Neptune and
 * Pluto off.
 */
export const ASTRO_BLOCK_TYPE = 'core.astro' satisfies BlockTypeId;

export const astroBlockLabelKey = blockTypeTextKey(ASTRO_BLOCK_TYPE, 'label');

/** The key of the weekday switch and row. */
export const ASTRO_WEEKDAY = 'weekday';

const MODERN: readonly CelestialBody[] = ['uranus', 'neptune', 'pluto'];

/** The name of a body (shared with the symbol packs of the canvas). */
export function bodyLabelKey(body: CelestialBody): string {
  return `symbols.planets.${body}`;
}

/** The name of a sign (shared with the symbol packs of the canvas). */
export function signLabelKey(sign: ZodiacSign): string {
  return `symbols.zodiac.${sign}`;
}

const WEEKDAY_LABEL_KEY = blockTypeTextKey(ASTRO_BLOCK_TYPE, 'weekday');
const PLANETS_LABEL_KEY = blockTypeTextKey(ASTRO_BLOCK_TYPE, 'planets');

/** The moment and the weekday's planet on the settings field's first card, the bodies as a row of their symbols on a card of their own. */
export const ASTRO_SETTINGS: readonly BlockSettingDef[] = [
  MOMENT_SETTING,
  { key: ASTRO_WEEKDAY, labelKey: blockTypeTextKey(ASTRO_BLOCK_TYPE, 'showWeekday'), kind: 'toggle', initial: true, icon: Sun },
  ...CELESTIAL_BODIES.map((body): BlockSettingDef => ({
    key: body, labelKey: bodyLabelKey(body), kind: 'toggle', initial: !MODERN.includes(body), symbol: BODY_SYMBOLS[body],
    groupLabelKey: PLANETS_LABEL_KEY,
  })),
];

export function createAstroBlock(): BlockInstance {
  return { id: generateId(), type: ASTRO_BLOCK_TYPE, html: '', attrs: {} };
}

/** One line of the block: a body (or the weekday's planet) and where it stands. */
export interface AstroRow {
  /** A body's name, or `weekday`. */
  key: CelestialBody | typeof ASTRO_WEEKDAY;
  labelKey: string;
  value: Extract<BlockValue, { kind: 'phrase' }>;
  /** A body's sign alone ("☉ Sagittarius"), the same in every entry for the same sign — for the short info line and filters; `null` for the weekday. */
  signValue: Extract<BlockValue, { kind: 'phrase' }> | null;
  /** A body's sign, `null` for the weekday — what a view filters by. */
  sign: ZodiacSign | null;
}

/** The block's lines as its switches have them, in order — `null` without a moment (a template, an own moment not filled in). */
export function astroRows(block: BlockInstance, ctx: Pick<BlockContext, 'entryCreatedAt'>): AstroRow[] | null {
  const moment = blockMoment(block, ctx);
  if (!moment) return null;
  const on = readBlockSettings(block, ASTRO_SETTINGS);
  const rows: AstroRow[] = [];
  for (const body of CELESTIAL_BODIES) {
    if (on[body] !== true) continue;
    const { sign, degree, retrograde } = bodyPosition(body, moment);
    rows.push({
      key: body,
      labelKey: bodyLabelKey(body),
      value: {
        kind: 'phrase',
        key: blockTypeTextKey(ASTRO_BLOCK_TYPE, retrograde ? 'positionRetrograde' : 'position'),
        symbol: BODY_SYMBOLS[body],
        params: { degree: String(degree), sign: { key: signLabelKey(sign) } },
      },
      signValue: { kind: 'phrase', key: signLabelKey(sign), symbol: BODY_SYMBOLS[body] },
      sign,
    });
  }
  if (on[ASTRO_WEEKDAY] === true) {
    const planet = weekdayPlanet(moment);
    rows.push({
      key: ASTRO_WEEKDAY,
      labelKey: WEEKDAY_LABEL_KEY,
      value: {
        kind: 'phrase',
        key: blockTypeTextKey(ASTRO_BLOCK_TYPE, 'weekdayValue'),
        symbol: BODY_SYMBOLS[planet],
        params: {
          // Worded when the line is built, which is when it is shown (view, export).
          weekday: formatWeekday(moment.getDay() as Weekday, 'long'),
          planet: { key: bodyLabelKey(planet) },
        },
      },
      signValue: null,
      sign: null,
    });
  }
  return rows;
}
