/**
 * Checks the block format in stored content (`src/lib/blocks/blockHtml.ts`):
 * legacy content without a wrapper, round trips, unknown block types, attribute entities,
 * foreign `<section>` tags in text.
 *
 * Runs under Node without a browser — the same environment in which migrations and
 * schema-check need these functions later. That is why `blockHtml.ts` must not
 * use a `DOMParser`, and this test enforces it.
 *
 *   npm run check:blocks
 */
import { build } from 'esbuild';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const workDir = mkdtempSync(join(tmpdir(), 'emerald-blocks-'));
// Derived from this script's location, not from cwd — also works from another directory.
const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\\/g, '/').replace(/\/$/, '');

const entry = join(workDir, 'entry.ts');
writeFileSync(
  entry,
  `export { parseBlocks, serializeBlocks, createTextBlock, blockSectionHtml, neutralizeSectionTags } from '${root}/src/lib/blocks/blockHtml';
   export { TEXT_BLOCK_TYPE, BLOCK_ATTR } from '${root}/src/lib/blocks/types';
   export { parseFields, serializeFields, createFieldsBlock, isElementEmpty, isHiddenInRead } from '${root}/src/lib/blocks/fields';
   export { fieldKinds, fieldKindOf, registerFieldKind } from '${root}/src/lib/blocks/fieldKinds';
   export { instantiateDefinition, parseDefinitionElements, parseDefinitionDisplay, remapDefinitionDefaults, definitionImageRefs, definitionCategoryRefs, remapDefinitionCategories } from '${root}/src/lib/blocks/definitions';
   export { entryBlockSummary, entryBlockValue } from '${root}/src/lib/blocks/entrySummary';
   export { viewEntries } from '${root}/src/lib/views';
   export { valueCatalogOf } from '${root}/src/store/entryViews';
   export { createSigilBlock, sigilPartBlock, sigilPartId, withSigilPart, shownSigilParts, isSigilBroken, SIGIL_SETTINGS } from '${root}/src/lib/blocks/sigil';
   export { parseSigilCharge, serializeSigilCharge } from '${root}/src/lib/blocks/sigilCharge';
   export { extractUniqueLetters, parseSigilCalc, serializeSigilCalc, letterList } from '${root}/src/lib/blocks/sigilCalc';
   export { contentSearchText } from '${root}/src/lib/searchText';
   export { paintDocFromJson, paintDocToJson, emptyPaintDoc, isPaintDocEmpty, thinPoints, transformStroke, mergeDown, canMergeDown, strokeSamples, inPolygon, symmetricCopies, mirrorStroke, splitStroke } from '${root}/src/lib/paint/document';
   export { symbolFromDrawing } from '${root}/src/components/editors/canvas/symbols/fromDrawing';
   export { readUserSymbol } from '${root}/src/lib/userSymbols';
   export { group, ungroup, withGroups, moveInStack, copiesOf, align } from '${root}/src/components/editors/canvas/canvasActions';
   export { renderBlocksForExport } from '${root}/src/lib/blocks/exportRender';
   export { createPaintBlock, PAINT_BLOCK_TYPE, parseDrawing, withDrawing, withDrawingImage, drawingImage } from '${root}/src/lib/blocks/paint';
   export { resolveBlockType, blockReadState, registeredBlockType, blockWithoutLink, blockTextEditors, registerBlockType, blockTypePresets, upgradeBlock, blockSearchText, blockStorageTag, blockActionsOf, withDuplicatedBlock, copiedBlock, entryEffects, blockValueCatalog } from '${root}/src/lib/blocks/blockTypes';
   export { readBlockSettings, withBlockSetting, RefReporter, linkFromSlot, imageFromSlot, blockContext, blockBackground, withBlockBackground } from '${root}/src/lib/blocks/toolkit';
   export { linkValueTitle } from '${root}/src/lib/blocks/blockValue';
   export { compareFieldData, isOptionGone, testCondition } from '${root}/src/lib/blocks/valueConditions';
   export { blockSuggestions, resolveProperty } from '${root}/src/lib/blocks/entryProperties';
   export { createCanvasBlock, parseCanvasBlock, withCanvasScene, withCanvasParts, withCanvasStripTag, CANVAS_BLOCK_TYPE, ALTAR_BLOCK_TYPE } from '${root}/src/lib/blocks/canvas';
   export { resolveStartTemplate, instantiateTemplateBlocks, templateStart, mergeTemplateTags, areBlocksEmpty, fieldsWithTemplate, fieldsWithoutTemplate } from '${root}/src/lib/blocks/templates';
   export { internalLinkChipHtml } from '${root}/src/lib/internalLinkHtml';
   export { extractInternalLinks, withCurrentLinkTitles } from '${root}/src/lib/internalLinkHtml';
   export { toBlockRow, fromBlockRow } from '${root}/src/lib/blocks/blockRows';
   export { htmlPlainText } from '${root}/src/lib/blocks/plainText';
   export { blockRefs, blockTagsOf, blockCategoriesOf, linkedIdsOf, blockLinksOf } from '${root}/src/lib/blocks/blockRefs';
   export { blockKeepsPicture } from '${root}/src/lib/imageUsage';
   export { keyBetween, evenKeys, positionsFor, isPositionKey } from '${root}/src/lib/blocks/position';
   export { blocksOfContent, planBlockWrite, clearSavedBlocks, contentOf } from '${root}/src/lib/blockStore';
   export { contentToBlocks, blocksToContent, parseManifest, renameStoredFiles, relinkWithinFile, gentlestImageMode, storedNameStem, manifestBlockTags, categoryRowsOf, EMERALD_FORMAT_VERSION } from '${root}/src/lib/emerald/manifest';
   export { remapBlock, retagContent, remapContentRefs } from '${root}/src/lib/blocks/blockRemap';
   export { createMoonBlock, moonBlockSet, MOON_BLOCK_TYPE } from '${root}/src/lib/blocks/moon';
   export { moonPhaseOfDay, moonPhaseAt } from '${root}/src/lib/moonPhase';
   export { createBindruneBlock, bindruneBlockSet, parseBindrune, withBindrune, bindruneSigns, bindruneDrawing, withBindruneDrawing, BINDRUNE_BLOCK_TYPE, ELDER_FUTHARK, BINDRUNE_DEFAULT_WEIGHT } from '${root}/src/lib/blocks/bindrune';
   export { SYMBOLS_BY_ID } from '${root}/src/components/editors/canvas/symbols/packs';
   export { createAstroBlock, astroRows, ASTRO_BLOCK_TYPE, ASTRO_SETTINGS } from '${root}/src/lib/blocks/astro';
   export { bodyPosition, weekdayPlanet, zodiacOf } from '${root}/src/lib/astro';
   export { MOMENT_SETTING, withStoredMoment, storedMoment, blockMoment } from '${root}/src/lib/blocks/moment';
   export { IN_TEXT_SETTING, IN_PROPERTIES_SETTING } from '${root}/src/lib/blocks/placement';
   export { isOutOfText, showsInProperties } from '${root}/src/lib/blocks/blockTypes';
   export { blockDisplayOf, blockDisplaySettingsOf, displaySettingDefs, DISPLAY_KEY_PREFIX, DISPLAY_KEYS } from '${root}/src/lib/blocks/display';`
);

/** The texts a field kind writes into the readable fallback (`FallbackText.t`): yes and no. */
const yesNo = (yes, no) => (key) => ({ 'blocks.fields.yes': yes, 'blocks.fields.no': no })[key] ?? key;

const bundlePath = join(workDir, 'bundle.mjs');
let bundle;
try {
  await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: bundlePath,
    logLevel: 'warning',
  });
  bundle = await import(pathToFileURL(bundlePath).href);
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

const {
  parseBlocks, serializeBlocks, createTextBlock, neutralizeSectionTags, TEXT_BLOCK_TYPE, BLOCK_ATTR, extractInternalLinks, withCurrentLinkTitles,
  parseFields, serializeFields, createFieldsBlock, isElementEmpty, isHiddenInRead, linkFromSlot, imageFromSlot,
  fieldKinds, fieldKindOf, registerFieldKind,
  internalLinkChipHtml,
  instantiateDefinition, parseDefinitionElements, parseDefinitionDisplay, entryBlockSummary, entryBlockValue, testCondition, isOptionGone, viewEntries, valueCatalogOf,
  extractUniqueLetters, parseSigilCalc, serializeSigilCalc, letterList, contentSearchText,
  createSigilBlock, parseSigilCharge, serializeSigilCharge, sigilPartBlock, sigilPartId, withSigilPart, shownSigilParts, isSigilBroken, SIGIL_SETTINGS,
  blockBackground, withBlockBackground,
  drawingImage, withDrawingImage, renderBlocksForExport, parseDrawing, withDrawing,
  paintDocFromJson, paintDocToJson, emptyPaintDoc, isPaintDocEmpty, thinPoints, transformStroke, mergeDown, canMergeDown, strokeSamples, inPolygon, symmetricCopies, mirrorStroke, splitStroke,
  group, ungroup, withGroups, moveInStack, copiesOf, align,
  symbolFromDrawing, readUserSymbol,
  remapDefinitionDefaults, definitionImageRefs, definitionCategoryRefs, remapDefinitionCategories,
  resolveStartTemplate, instantiateTemplateBlocks,
  templateStart, mergeTemplateTags, areBlocksEmpty,
  fieldsWithTemplate, fieldsWithoutTemplate,
  createCanvasBlock, parseCanvasBlock, withCanvasScene, withCanvasParts, withCanvasStripTag, CANVAS_BLOCK_TYPE, ALTAR_BLOCK_TYPE,
  createMoonBlock, moonBlockSet, MOON_BLOCK_TYPE, moonPhaseOfDay, moonPhaseAt,
  createAstroBlock, astroRows, ASTRO_BLOCK_TYPE, ASTRO_SETTINGS, bodyPosition, weekdayPlanet, zodiacOf,
  MOMENT_SETTING, withStoredMoment, storedMoment, blockMoment, blockContext, blockTypePresets,
  IN_TEXT_SETTING, IN_PROPERTIES_SETTING, isOutOfText, showsInProperties,
  createBindruneBlock, bindruneBlockSet, parseBindrune, withBindrune, bindruneSigns, bindruneDrawing, withBindruneDrawing, BINDRUNE_BLOCK_TYPE, ELDER_FUTHARK, BINDRUNE_DEFAULT_WEIGHT, SYMBOLS_BY_ID,
  createPaintBlock, PAINT_BLOCK_TYPE, resolveBlockType,
  registerBlockType, blockReadState, registeredBlockType, blockWithoutLink, blockTextEditors, upgradeBlock, blockSearchText, blockStorageTag, blockActionsOf, withDuplicatedBlock, copiedBlock, entryEffects,
  readBlockSettings, withBlockSetting, RefReporter, linkValueTitle, compareFieldData, blockValueCatalog, blockSuggestions, resolveProperty, blockTagsOf, linkedIdsOf, blockLinksOf,
  toBlockRow, fromBlockRow, htmlPlainText, blockRefs, blockKeepsPicture, keyBetween, evenKeys, positionsFor, isPositionKey,
  blocksOfContent, planBlockWrite, clearSavedBlocks, contentOf,
  contentToBlocks, blocksToContent, parseManifest, renameStoredFiles, relinkWithinFile, gentlestImageMode, storedNameStem,
  EMERALD_FORMAT_VERSION, manifestBlockTags, remapBlock, retagContent, remapContentRefs, blockCategoriesOf, categoryRowsOf,
  blockDisplayOf, blockDisplaySettingsOf, displaySettingDefs, DISPLAY_KEY_PREFIX, DISPLAY_KEYS,
} = bundle;

const failures = [];
function check(label, ok, detail) {
  if (ok) console.log(`  ok    ${label}`);
  else {
    console.log(`  FAIL  ${label}`);
    if (detail !== undefined) console.log(`        ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
    failures.push(label);
  }
}

const roundTrips = (html) => serializeBlocks(parseBlocks(html)) === html;
const types = (blocks) => blocks.map((b) => b.type);

console.log('\n1. Legacy content without a wrapper\n');
{
  const legacy = '<p>Hallo <strong>Welt</strong></p><ul><li><p>eins</p></li></ul>'; // lang-ok
  const blocks = parseBlocks(legacy);
  check('is exactly one text block', blocks.length === 1 && blocks[0].type === TEXT_BLOCK_TYPE, blocks);
  check('with unchanged HTML', blocks[0]?.html === legacy, blocks[0]?.html);
  check('is written back byte for byte (no wrapper)', roundTrips(legacy));
  check('empty content yields no blocks', parseBlocks('').length === 0);
  check('no blocks yield empty content', serializeBlocks([]) === '');
  check('an empty text block yields empty content', serializeBlocks([createTextBlock()]) === '');
}

console.log('\n2. Several blocks\n');
{
  const blocks = [createTextBlock('<p>a</p>'), createTextBlock('<p>b</p>')];
  const html = serializeBlocks(blocks);
  check(
    'are written as sections',
    html.startsWith(`<section data-block="core.text" data-block-id="${blocks[0].id}">`),
    html
  );
  check('and come back identical (IDs, types, HTML)', isDeepStrictEqual(parseBlocks(html), blocks), parseBlocks(html));

  const hidden = [{ ...createTextBlock('<p>x</p>'), attrs: { 'data-block-hidden': '1' } }];
  const hiddenHtml = serializeBlocks(hidden);
  check('a single text block WITH an attribute stays wrapped', hiddenHtml.startsWith('<section'), hiddenHtml);
  check('and keeps the attribute', parseBlocks(hiddenHtml)[0]?.attrs['data-block-hidden'] === '1');
}

console.log('\n3. Unknown types and attributes\n');
{
  const unknown =
    '<section data-block="plugin.x" data-block-id="u1" data-block-v="3" ' +
    'data-block-data="{&quot;a&quot;:&quot;&lt;b&gt; &amp; c&quot;}"><p>Fallback</p></section>';
  const [block] = parseBlocks(unknown);
  check('type is preserved', block?.type === 'plugin.x', block);
  check('attributes are decoded', block?.attrs['data-block-data'] === '{"a":"<b> & c"}', block?.attrs);
  check('attribute order is preserved', Object.keys(block?.attrs ?? {}).join() === 'data-block-v,data-block-data');
  check('unknown block comes back byte for byte', roundTrips(unknown), serializeBlocks(parseBlocks(unknown)));

  const hostile = '<section data-block="plugin.x" data-block-id="u4" onclick="alert(1)" class="c" data-ok="2"></section>';
  const [cleaned] = parseBlocks(hostile);
  check('only data-* is passed through', isDeepStrictEqual(cleaned?.attrs, { 'data-ok': '2' }), cleaned?.attrs);

  const noId = parseBlocks('<section data-block="plugin.x"><p>x</p></section>')[0];
  check('a block without an ID gets one', typeof noId?.id === 'string' && noId.id.length > 0, noId);

  const upper = parseBlocks('<SECTION DATA-BLOCK="plugin.x" data-block-id="u6"><p>x</p></SECTION>');
  check('tag case does not matter', upper.length === 1 && upper[0].type === 'plugin.x', upper);
}

console.log('\n4. Loose content and foreign sections\n');
{
  const mixed = '<p>vor</p><section data-block="plugin.x" data-block-id="u1"><p>mitte</p></section><p>nach</p>'; // lang-ok
  const blocks = parseBlocks(mixed);
  check(
    'loose content before and after a block becomes one text block each',
    isDeepStrictEqual(types(blocks), [TEXT_BLOCK_TYPE, 'plugin.x', TEXT_BLOCK_TYPE]) &&
      blocks[0].html === '<p>vor</p>' && blocks[2].html === '<p>nach</p>', // lang-ok
    blocks
  );

  const spaced = '<section data-block="plugin.x" data-block-id="a"></section>\n  <section data-block="plugin.x" data-block-id="b"></section>';
  check('whitespace between blocks does not create a text block', parseBlocks(spaced).length === 2, parseBlocks(spaced));

  const foreign = '<section><p>x</p></section><section data-block="plugin.x" data-block-id="u2"><p>y</p></section>';
  const f = parseBlocks(foreign);
  check(
    'a <section> without data-block stays text and does not disturb the following block',
    f.length === 2 && f[0].type === TEXT_BLOCK_TYPE && f[0].html === '<section><p>x</p></section>' &&
      f[1].type === 'plugin.x' && f[1].html === '<p>y</p>',
    f
  );

  const nested = '<section data-block="plugin.x" data-block-id="u3"><section><p>i</p></section><p>j</p></section><p>k</p>';
  const n = parseBlocks(nested);
  check(
    'a section inside the block does not close it early',
    n.length === 2 && n[0].html === '<section><p>i</p></section><p>j</p>' && n[1].html === '<p>k</p>',
    n
  );

  const broken = parseBlocks('<p>a</p><section data-block="plugin.x" data-block-id="u5"><p>kaputt'); // lang-ok
  check(
    'a block that is never closed keeps the rest instead of losing it',
    broken.length === 2 && broken[1].type === 'plugin.x' && broken[1].html === '<p>kaputt', // lang-ok
    broken
  );
}

console.log('\n4b. Deception attempts\n');
{
  // This is how an older WebKit writes a chip whose target title looks like a block tag:
  // `<` in the attribute value stays unescaped.
  const trap = '<p><span data-type="internalLink" data-label="<section data-block=&quot;x&quot;>">t</span> Rest</p>';
  const html = serializeBlocks([createTextBlock('<p>a</p>'), createTextBlock(neutralizeSectionTags(trap))]);
  const blocks = parseBlocks(html);
  check(
    'a <section> in a chip attribute value does not split the text block',
    blocks.length === 2 && blocks.every((b) => b.type === TEXT_BLOCK_TYPE) && blocks[1].html.includes('Rest'),
    blocks
  );

  const dup = parseBlocks(
    '<section data-block="plugin.x" data-block-id="same"></section><section data-block="plugin.x" data-block-id="same"></section>'
  );
  check('duplicate block IDs are resolved on reading', dup.length === 2 && dup[0].id !== dup[1].id, dup);

  const quoted = parseBlocks('<section data-block="plugin.x" data-block-id="q" data-block-data="a>b"><p>x</p></section>');
  check(
    'a > in a quoted section attribute does not end the tag',
    quoted.length === 1 && quoted[0].attrs['data-block-data'] === 'a>b' && quoted[0].html === '<p>x</p>',
    quoted
  );

  const commented = parseBlocks(
    '<section data-block="plugin.x" data-block-id="c1"><p>a</p><!-- </section> --><p>b</p></section>' +
      '<!-- <section data-block="plugin.y" data-block-id="c2"> -->'
  );
  check(
    'section tags in comments do not count',
    commented.length === 2 && commented[0].html === '<p>a</p><!-- </section> --><p>b</p>' && commented[1].type === TEXT_BLOCK_TYPE,
    commented
  );

  const inAttr = parseBlocks(
    '<section data-block="plugin.x" data-block-id="h"><a href="x</section>y">l</a></section><p>danach</p>' // lang-ok
  );
  check(
    'a </section> in an attribute value does not close the block',
    inAttr.length === 2 && inAttr[0].html === '<a href="x</section>y">l</a>' && inAttr[1].html === '<p>danach</p>', // lang-ok
    inAttr
  );
}

console.log('\n4c. Field block\n');
{
  const text = { label: (el) => el.label || el.kind, t: yesNo('Ja', 'Nein') }; // lang-ok

  const fresh = parseFields(createFieldsBlock('shorttext'));
  check(
    'a new field block has one element and the default display rules',
    fresh.elements.length === 1 && fresh.elements[0].kind === 'shorttext' &&
      fresh.display.readHideEmpty === true && fresh.display.readOnly === false,
    fresh
  );
  check('an empty element is empty and hidden in read mode',
    isElementEmpty(fresh.elements[0], fresh) && isHiddenInRead(fresh.elements[0], fresh));

  const block = createFieldsBlock('shorttext');
  const model = parseFields(block);
  const el = model.elements[0];
  const written = serializeFields(block, { ...model, values: { [el.id]: '<b>fett</b> & so' } }, text); // lang-ok
  check('the value is in the JSON', JSON.parse(written.attrs[BLOCK_ATTR.data]).values[el.id] === '<b>fett</b> & so'); // lang-ok
  check('and escaped in the fallback', written.html.includes('&lt;b&gt;fett&lt;/b&gt; &amp; so') && !written.html.includes('<b>'), written.html); // lang-ok

  const reparsed = parseFields(parseBlocks(serializeBlocks([written]))[0]);
  check('round trip through the block format', reparsed.values[el.id] === '<b>fett</b> & so', reparsed); // lang-ok

  const linkBlock = createFieldsBlock('link');
  const linkModel = parseFields(linkBlock);
  const linkEl = linkModel.elements[0];
  const chip = internalLinkChipHtml({ id: '22222222-2222-2222-2222-222222222222', targetKind: 'entry', label: 'Ziel "A"' }); // lang-ok
  const withLink = serializeFields(linkBlock, { ...linkModel, slots: { [linkEl.id]: chip } }, text);
  check('the link is a slot in the markup, not in the JSON',
    withLink.html.includes(`data-block-slot="el:${linkEl.id}"`) && !(withLink.attrs[BLOCK_ATTR.data] ?? '').includes('2222'),
    withLink);
  const html = serializeBlocks([createTextBlock('<p>x</p>'), withLink]);
  check('extractInternalLinks finds the link in the field block', extractInternalLinks(html).length === 1);
  const slotBack = parseFields(parseBlocks(html)[1]).slots[linkEl.id];
  const target = linkFromSlot(slotBack);
  check('the slot reads back with its label', target?.id === '22222222-2222-2222-2222-222222222222' && target?.label === 'Ziel "A"', target); // lang-ok

  const imgBlock = createFieldsBlock('image');
  const imgModel = parseFields(imgBlock);
  const imgEl = imgModel.elements[0];
  const name = `${'ab'.repeat(32)}.png`;
  const withImg = serializeFields(imgBlock, { ...imgModel, slots: { [imgEl.id]: `<img src="${name}">` } }, text);
  check('the image is a src in the markup (image cleanup finds it)', withImg.html.includes(`src="${name}"`) && imageFromSlot(parseFields(withImg).slots[imgEl.id]) === name);

  const textBlock = createFieldsBlock('text');
  const textModel = parseFields(textBlock);
  const textEl = textModel.elements[0];
  check('an empty text element is empty', isElementEmpty(textEl, { ...textModel, slots: { [textEl.id]: '<h2></h2><ul><li><p></p></li></ul>' } }));
  const richHtml = `<h2>Titel</h2><ul><li><p>Punkt</p></li></ul><p>mit ${chip}</p>`; // lang-ok
  const withText = serializeFields(textBlock, { ...textModel, slots: { [textEl.id]: richHtml } }, text);
  const textBack = parseFields(parseBlocks(serializeBlocks([withText]))[0]);
  check('a text element is HTML in the slot and reads back',
    textBack.slots[textEl.id] === richHtml && !isElementEmpty(textEl, textBack), textBack);
  check('extractInternalLinks finds the link in the text element', extractInternalLinks(serializeBlocks([withText])).length === 1);

  const broken = parseFields({ id: 'x', type: 'core.fields', html: '', attrs: { [BLOCK_ATTR.config]: '{kaputt', [BLOCK_ATTR.data]: '[1,2' } }); // lang-ok
  check('broken JSON yields an empty block instead of an error', broken.elements.length === 0 && Object.keys(broken.values).length === 0);

  const orphanBlock = { ...block, attrs: { ...block.attrs, [BLOCK_ATTR.data]: JSON.stringify({ values: { weg: 'bleibt', [el.id]: 42 } }) } }; // lang-ok
  const orphanModel = parseFields(orphanBlock);
  check('a value of the wrong kind is discarded', orphanModel.values[el.id] === undefined);
  const orphanOut = serializeFields(orphanBlock, orphanModel, text);
  check('values without a known element are preserved', JSON.parse(orphanOut.attrs[BLOCK_ATTR.data]).values.weg === 'bleibt'); // lang-ok

  const hostile = {
    id: 'h', type: 'core.fields', html: '',
    attrs: { [BLOCK_ATTR.config]: JSON.stringify({ elements: [
      { id: 'constructor', kind: 'link', label: '' },
      { id: '__proto__', kind: 'link', label: '' },
      { id: 'toString', kind: 'shorttext', label: '' },
      { id: 'ok-1', kind: 'shorttext', label: '' },
    ] }) },
  };
  let hostileModel;
  let threw = false;
  try {
    hostileModel = parseFields(hostile);
    for (const el of hostileModel.elements) {
      isElementEmpty(el, hostileModel);
      linkFromSlot(hostileModel.slots[el.id]);
    }
    linkFromSlot(hostileModel.slots.constructor);
    imageFromSlot(hostileModel.slots.constructor);
  } catch {
    threw = true;
  }
  check('element IDs like constructor/__proto__/toString are discarded, nothing throws',
    !threw && hostileModel.elements.length === 1 && hostileModel.elements[0].id === 'ok-1', hostileModel?.elements);

  const toggleBlock = createFieldsBlock('toggle');
  const toggleModel = parseFields(toggleBlock);
  const toggleEl = toggleModel.elements[0];
  check('yes/no is never empty — unset means no',
    !isElementEmpty(toggleEl, toggleModel) && !isElementEmpty(toggleEl, { ...toggleModel, values: { [toggleEl.id]: false } }));

  const brokenConfig = parseFields({ id: 'b', type: 'core.fields', html: '', attrs: { [BLOCK_ATTR.config]: '{kaputt' } }); // lang-ok
  const brokenData = parseFields({ ...block, attrs: { ...block.attrs, [BLOCK_ATTR.data]: '"nur ein Text"' } }); // lang-ok
  check('unreadable config or data set broken', brokenConfig.broken && brokenData.broken && !model.broken);
  const unknownKind = parseFields({ id: 'k', type: 'core.fields', html: '', attrs: {
    [BLOCK_ATTR.config]: JSON.stringify({ elements: [{ id: 'a', kind: 'text', label: '' }, { id: 'b', kind: 'sigilCalc', label: '' }] }),
  } });
  check('an element of an unknown kind sets broken instead of being dropped on the next save', unknownKind.broken);

  const orphanSlot = serializeFields(block, { ...model, slots: { weg: chip } }, text);
  check('a slot without a known element survives writing',
    parseFields(orphanSlot).slots.weg === chip && extractInternalLinks(orphanSlot.html).length === 1, orphanSlot.html);

  const selectBlock = createFieldsBlock('select');
  const selectModel = parseFields(selectBlock);
  const selectEl = { ...selectModel.elements[0], options: [{ id: 'o1', label: 'Eins' }] }; // lang-ok
  check('a value with a deleted option counts as empty',
    isElementEmpty(selectEl, { ...selectModel, elements: [selectEl], values: { [selectEl.id]: 'o-geloescht' } })); // lang-ok

  const keepEmpty = { ...el, hideWhenEmpty: false };
  check('hideWhenEmpty on the element beats the block rule',
    !isHiddenInRead(keepEmpty, { ...model, elements: [keepEmpty] }) && isHiddenInRead(el, model));
}

console.log('\n4c2. Field kinds as building blocks (lib/blocks/fieldKinds.ts)\n');
{
  const locales = ['de', 'en', 'es', 'fr'].map((lang) => JSON.parse(readFileSync(`${root}/src/i18n/locales/${lang}.json`, 'utf8')));
  const textOf = (locale, key) => key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), locale);
  for (const kind of fieldKinds()) {
    const problems = [];
    if (!locales.every((locale) => typeof textOf(locale, kind.labelKey) === 'string')) problems.push('name missing in a locale');
    if (kind.storage === 'value' && (!kind.parseValue || !kind.fallbackHtml)) problems.push('a value kind checks and writes its value');
    if (!kind.startUses.every((use) => kind.uses.includes(use))) problems.push('starts with a use it cannot have');
    if (kind.textEditor && kind.storage !== 'slot') problems.push('a text editor keeps its HTML in a slot');
    if (!Number.isInteger(kind.dataVersion) || kind.dataVersion < 1) problems.push('data version');
    // A kind that cannot be empty says so in both places: no "hide when empty", and never empty when asked.
    const neverEmpty = kind.isEmpty({ element: { id: 'x', kind: kind.id, label: '' }, stored: undefined }) === false;
    if ((kind.canBeEmpty === false) !== neverEmpty) problems.push('canBeEmpty and isEmpty disagree');
    check(`the field kind "${kind.id}" brings everything along`, problems.length === 0, problems);
  }
  check('the kinds are offered in their order, text first',
    fieldKinds().map((k) => k.id).join() === 'text,shorttext,number,date,select,toggle,checklist,link,image');

  // A kind in its second data version: an element stored in the first is brought up, value and all.
  // It stays registered for the rest of the run; nothing after this enumerates the kinds.
  registerFieldKind({
    id: 'test.versioned', icon: fieldKindOf('number').icon, labelKey: 'blocks.kinds.number', dataVersion: 2, storage: 'value',
    upgrade: ({ element, value }, from) => ({
      element: { ...element, label: `${element.label} (v${from})` },
      stored: typeof value === 'string' ? Number(value) : value,
    }),
    parseValue: (raw) => (typeof raw === 'number' ? raw : undefined),
    isEmpty: ({ stored }) => typeof stored !== 'number',
    uses: [], startUses: [],
    fallbackHtml: ({ stored }) => String(stored),
    value: ({ stored }) => ({ kind: 'number', value: stored }),
  });
  const versioned = (v, value) => ({ id: 'tv', type: 'core.fields', html: '', attrs: {
    [BLOCK_ATTR.config]: JSON.stringify({ elements: [{ id: 'n', kind: 'test.versioned', label: 'Zahl', ...(v ? { v } : {}) }] }), // lang-ok
    [BLOCK_ATTR.data]: JSON.stringify({ values: { n: value } }),
  } });
  const oldBlock = versioned(undefined, '7');
  const old = parseFields(oldBlock);
  const rewritten = JSON.parse(serializeFields(oldBlock, old, { label: (e) => e.label, t: (k) => k }).attrs[BLOCK_ATTR.config]);
  check('an element of an older data version is brought up with its value, and written in the new one',
    !old.broken && old.elements[0].label === 'Zahl (v1)' && old.values.n === 7 && rewritten.elements[0].v === 2, old); // lang-ok
  const current = parseFields(versioned(2, 5));
  check('an element of the current data version is read as it is',
    !current.broken && current.elements[0].label === 'Zahl' && current.values.n === 5, current); // lang-ok
  const unknownKind = { ...oldBlock, attrs: { [BLOCK_ATTR.config]: JSON.stringify({ elements: [{ id: 'q', kind: 'test.unknown', label: '' }] }) } };
  check('an element of a newer data version leaves the block unreadable, as an unknown kind does',
    parseFields(versioned(3, 5)).broken && parseFields(unknownKind).broken);
  // A kind whose second version keeps in the JSON what its first kept as markup.
  registerFieldKind({
    id: 'test.moved', icon: fieldKindOf('number').icon, labelKey: 'blocks.kinds.shorttext', dataVersion: 2, storage: 'value',
    upgrade: ({ element, slot }) => ({ element, stored: slot ? slot.replace(/<[^>]*>/g, '') : undefined }),
    parseConfig: () => ({ id: 'hijacked', label: 'hijacked' }),
    parseValue: (raw) => (typeof raw === 'string' ? raw : undefined),
    isEmpty: ({ stored }) => !stored,
    uses: [], startUses: [],
    fallbackHtml: ({ stored }) => String(stored),
    value: ({ stored }) => ({ kind: 'text', text: stored }),
  });
  const moved = parseFields({ id: 'tm', type: 'core.fields', html: '<dl><dd data-block-slot="el:m"><p>alt</p></dd></dl>', attrs: {
    [BLOCK_ATTR.config]: JSON.stringify({ elements: [{ id: 'm', kind: 'test.moved', label: 'Feld' }] }),
  } });
  check('an upgrade gets what the field held as markup and moves it into the JSON; the old slot is gone',
    !moved.broken && moved.values.m === 'alt' && moved.slots.m === undefined, moved);
  check('a kind’s own settings never overwrite an element’s ID or label',
    moved.elements[0].id === 'm' && moved.elements[0].label === 'Feld', moved.elements[0]);
  check('a definition drops an element of a newer data version or of an unknown kind',
    parseDefinitionElements(JSON.stringify([
      { id: 'a', kind: 'test.versioned', label: '', v: 3 }, { id: 'b', kind: 'test.unknown', label: '' }, { id: 'c', kind: 'number', label: '' },
    ])).map((e) => e.id).join() === 'c');
}

console.log('\n4d. Custom blocks: copies\n');
{
  const text = { label: (el) => el.label || el.kind, t: yesNo('Ja', 'Nein') };
  const def = {
    id: 'def-1', name: 'Ritual', icon: '🕯️', sort_order: 0,
    created_at: '', updated_at: '', deleted_at: null,
    display: { readHideEmpty: true, readOnly: false },
    elements: [{ id: 'e-date', kind: 'date', label: 'Datum' }, { id: 'e-result', kind: 'shorttext', label: 'Ergebnis' }],
  };

  const copy = instantiateDefinition(def, text);
  const copyModel = parseFields(copy);
  check('a copy carries its name, no title of its own and no link to its definition',
    copyModel.name === 'Ritual' && copy.attrs['data-block-title'] === undefined
      && !copy.attrs['data-block-origin'] && !copy.attrs['data-block-rev'], copy);
  check('the element IDs of the copy are those of the definition',
    copyModel.elements.map((e) => e.id).join() === 'e-date,e-result');

  const filled = serializeFields(copy, { ...copyModel, values: { 'e-date': '2026-09-10', 'e-result': 'gut' } }, text);
  check('a copy notes which definition it came from, and keeps the note when its values change',
    copyModel.definition === def.id && parseFields(filled).definition === def.id, copy.attrs);
  check('a note of a foreign shape is not read',
    parseFields({ ...copy, attrs: { ...copy.attrs, 'data-block-config': JSON.stringify({ elements: [], definition: '../x y' }) } }).definition === undefined);
  const content = serializeBlocks([createTextBlock('<p>a</p>'), filled, createFieldsBlock('number')]);
  check('an "archived" mark of an earlier 0.2.0 build is no longer read: the field is an ordinary one',
    parseDefinitionElements(JSON.stringify([{ id: 'a', kind: 'date', label: 'A', archived: true }, { id: 'b', kind: 'date', label: 'B' }])).map((e) => e.id).join() === 'a,b');
  check('a copy from before keeps working with its old markers',
    parseFields({ ...filled, attrs: { ...filled.attrs, 'data-block-origin': 'def-1', 'data-block-rev': '1' } }).values['e-result'] === 'gut');

  const plainSummary = entryBlockSummary({ id: 'x', content: serializeBlocks([createTextBlock('<p>a</p>'), createFieldsBlock('number')]), created_at: '2026-01-01T12:00:00Z' });
  check('a summary of text and an unnamed single field is empty: off in the info line and the panel, and no name to be offered by',
    !plainSummary.effects.lockEntry && plainSummary.effects.concealed.size === 0 && plainSummary.info.short.length === 0 && plainSummary.info.long.length === 0
      && plainSummary.properties.rows.length === 0 && plainSummary.values.length === 0, plainSummary);

  // A use not stored is off: a copy whose fields carry none shows nothing outside its block.
  const bareSummary = entryBlockSummary({ id: 'x-copy', content, created_at: '2026-01-01T12:00:00Z' });
  check('a field without stored uses shows nowhere outside its block',
    bareSummary.properties.rows.length === 0 && bareSummary.info.long.length === 0 && bareSummary.values.length === 0, bareSummary);

  // As the builder writes a new field's start values: panel on, filter for short values, info line off.
  const startDef = {
    ...def,
    elements: def.elements.map((e) => ({ ...e, uses: { info: false, panel: true, values: true } })),
  };
  const startCopy = instantiateDefinition(startDef, text);
  const startContent = serializeBlocks([serializeFields(startCopy, { ...parseFields(startCopy), values: { 'e-date': '2026-09-10', 'e-result': 'gut' } }, text)]);
  const copySummary = entryBlockSummary({ id: 'x-start', content: startContent, created_at: '2026-01-01T12:00:00Z' });
  check('a copy’s fields stand in the panel as "name: value", in block order, and are not in the info line',
    copySummary.properties.rows.map((r) => `${r.label}=${r.value.kind}`).join() === 'Datum=date,Ergebnis=text'
      && copySummary.info.long.length === 0, copySummary.properties);
  check('a copy’s short fields offer their values to filter and sort by, keyed by the element',
    copySummary.values.map((v) => `${v.key}:${v.value?.kind}`).join() === 'field:e-date:date,field:e-result:text'
      && entryBlockValue({ id: 'x-start', content: startContent, created_at: '2026-01-01T12:00:00Z' }, 'field:e-date')?.iso === '2026-09-10', copySummary.values);

  // Two copies of one block in an entry: the filled one speaks, even when the empty one comes first.
  const infoDef = { ...def, elements: [{ id: 'e-date', kind: 'date', label: 'Datum', uses: { info: true, panel: true, values: true } }] };
  const emptyCopy = instantiateDefinition(infoDef, text);
  const fullCopy = serializeFields(instantiateDefinition(infoDef, text), { ...parseFields(emptyCopy), values: { 'e-date': '2026-11-01' } }, text);
  const twoCopies = { id: 'x-two', content: serializeBlocks([emptyCopy, fullCopy]), created_at: '2026-01-01T12:00:00Z' };
  check('of two copies, an empty field does not hide the filled one in the info line or the values',
    entryBlockSummary(twoCopies).info.short.map((p) => p.value.iso).join() === '2026-11-01'
      && entryBlockValue(twoCopies, 'field:e-date')?.iso === '2026-11-01', entryBlockSummary(twoCopies).info);

  // A long text holding only a rule has no text to show.
  const ruleDef = { ...def, elements: [{ id: 'e-note', kind: 'text', label: 'Notiz', uses: { info: true, panel: true } }] };
  const ruleCopy = instantiateDefinition(ruleDef, text);
  const ruleBlock = serializeFields(ruleCopy, { ...parseFields(ruleCopy), slots: { 'e-note': '<hr>' } }, text);
  const ruleSummary = entryBlockSummary({ id: 'x-rule', content: serializeBlocks([ruleBlock]), created_at: '2026-01-01T12:00:00Z' });
  check('a long text with only a rule gives no empty row or info part',
    ruleSummary.properties.rows.length === 0 && ruleSummary.info.short.length === 0, ruleSummary);

  const usesDef = {
    ...def,
    elements: parseDefinitionElements(JSON.stringify([
      { id: 'u-date', kind: 'date', label: 'Datum', uses: { info: true, panel: false, values: false } },
      { id: 'u-text', kind: 'text', label: 'Notiz', uses: { info: true, panel: true, values: true } },
      { id: 'u-pic', kind: 'image', label: 'Bild', uses: { info: true, panel: true, values: true } },
      { id: 'u-list', kind: 'checklist', label: '', uses: { info: true, panel: 'ja' } },
      { id: 'u-sel', kind: 'select', label: 'Wahl', options: [{ id: 'o1', label: 'Eins' }], uses: { panel: true, values: true } },
    ])),
  };
  check('stored uses are read per field; a value of a foreign shape is left out',
    usesDef.elements[0].uses.info === true && usesDef.elements[3].uses.panel === undefined, usesDef.elements);
  const usesCopy = instantiateDefinition(usesDef, text);
  check('a copy carries the uses of its definition', parseFields(usesCopy).elements[0].uses?.info === true, usesCopy.attrs);
  const usesModel = parseFields(usesCopy);
  const usesFilled = serializeFields(usesCopy, {
    ...usesModel,
    values: { 'u-date': '2026-12-21', 'u-list': [{ id: 'i1', text: 'a', checked: true }, { id: 'i2', text: 'b', checked: false }], 'u-sel': 'o1' },
    slots: { 'u-text': '<p>Ein <strong>langer</strong> Text</p>', 'u-pic': '<img src="x.png">' },
  }, text);
  const usesSummary = entryBlockSummary({ id: 'x-uses', content: serializeBlocks([usesFilled]), created_at: '2026-01-01T12:00:00Z' });
  check('the info line holds the fields switched on, in block order, by value; a picture never',
    usesSummary.info.short.map((p) => `${p.key}:${p.icon === undefined}`).join() === 'field:u-date:true,field:u-text:true,field:u-list:true'
      && usesSummary.info.long[1].value.text === 'Ein langer Text' && usesSummary.info.long[2].value.text === '1/2'
      && usesSummary.info.long[2].labelKey === 'blocks.kinds.checklist', usesSummary.info);
  check('the panel leaves out a field switched off there, one not stored, and a picture',
    usesSummary.properties.rows.map((r) => r.key).join() === 'field:u-text,field:u-sel', usesSummary.properties.rows);
  check('a long text and a checklist are never offered to filter by, a choice by its option’s ID',
    usesSummary.values.map((v) => v.key).join() === 'field:u-sel' && usesSummary.values[0].value.option === 'o1', usesSummary.values);
  {
    // The catalog: what a custom block offers, from its definition alone — no entry needed.
    const catalog = blockValueCatalog({ definitions: [{ id: 'd-uses', name: 'Status', icon: '🧩', elements: usesDef.elements }] });
    const own = catalog.find((g) => g.id === 'd-uses');
    check('a custom block offers the fields switched on for views, with kind and options, after the built-in blocks',
      own?.custom === true && own.name.label === 'Status' && catalog.at(-1) === own
        && own.offers.map((o) => `${o.key}:${o.kind}:${o.sortable}`).join() === 'field:u-sel:choice:true'
        && own.offers[0].options?.[0]?.id === 'o1' && own.offers[0].options[0].label === 'Eins', catalog);
    const offOnly = blockValueCatalog({ definitions: [{ id: 'd-off', name: '', icon: '', elements: [{ id: 'x', kind: 'date', label: 'D', uses: { values: false } }] }] });
    check('a custom block with nothing switched on for views is not in the catalog', !offOnly.some((g) => g.id === 'd-off'), offOnly);
    const sigilGroup = catalog.find((g) => g.id === 'core.sigil');
    check('the sigil offers "loaded" (yes/no) and its target date (a date), both sortable',
      sigilGroup?.offers.map((o) => `${o.key}:${o.kind}:${o.sortable}`).join() === 'sigil.loaded:bool:true,sigil.targetDate:date:true', sigilGroup);
    const moonGroup = catalog.find((g) => g.id === 'core.moon');
    check('the moon phase is a choice of eight, in order, not sortable',
      moonGroup?.offers[0].kind === 'choice' && moonGroup.offers[0].options.length === 8 && moonGroup.offers[0].options[0].id === 'new'
        && moonGroup.offers[0].options[4].labelKey === 'moonPhase.full' && moonGroup.offers[0].sortable === false, moonGroup);
    const astroGroup = catalog.find((g) => g.id === 'core.astro');
    check('astrology offers the signs of sun and moon as choices of twelve',
      astroGroup?.offers.map((o) => `${o.key}:${o.kind}:${o.options.length}`).join() === 'astro.sun:choice:12,astro.moon:choice:12', astroGroup);
  }

  {
    // Fields of no custom block — single fields, a template's blocks, what the
    // converter writes: offered by name and kind, by the entries holding them.
    const looseBlock = (id, elements, values = {}) => ({
      id, type: 'core.fields', html: '',
      attrs: {
        'data-block-config': JSON.stringify({ elements }),
        ...(Object.keys(values).length ? { 'data-block-data': JSON.stringify({ values }) } : {}),
      },
    });
    const on = { info: false, panel: false, values: true };
    const looseEntry = (id, block, extra = {}) => ({
      id, title: id, content: serializeBlocks([block]), created_at: '2026-01-01T12:00:00Z', updated_at: `2026-01-0${extra.n ?? 1}T12:00:00Z`,
      category_id: null, tags: [], entry_number: extra.n ?? 1,
    });
    const a = looseEntry('n-a', looseBlock('b-a', [
      { id: 'a1', kind: 'shorttext', label: 'Stimmung', uses: on },
      { id: 'a2', kind: 'number', label: 'Dauer', uses: on },
      { id: 'a3', kind: 'select', label: 'Paradigma', options: [{ id: 'x1', label: 'Chaos' }, { id: 'x2', label: 'Thelema' }], uses: on },
      { id: 'a4', kind: 'number', label: '', uses: on },
      { id: 'a5', kind: 'date', label: 'Aus', uses: { ...on, values: false } },
    ], { a1: 'ruhig', a2: 30, a3: 'x1', a4: 7, a5: '2026-01-01' }), { n: 1 });
    const b = looseEntry('n-b', looseBlock('b-b', [
      { id: 'b1', kind: 'shorttext', label: '  stimmung ', uses: on },
      { id: 'b2', kind: 'number', label: 'Dauer', uses: on },
      { id: 'b3', kind: 'select', label: 'Paradigma', options: [{ id: 'y1', label: 'chaos' }, { id: 'y2', label: 'Wicca' }], uses: on },
    ], { b1: 'unruhig', b2: 10, b3: 'y2' }), { n: 2 });
    const c = looseEntry('n-c', looseBlock('b-c', [
      { id: 'c1', kind: 'shorttext', label: 'Dauer', uses: on },
    ], { c1: 'one hour' }), { n: 3 });
    const va = entryBlockSummary(a).values;
    const vb = entryBlockSummary(b).values;
    const vc = entryBlockSummary(c).values;
    const keyOf = (values, name) => values.find((v) => v.offer?.label.trim().toLowerCase() === name && v.offer.kind !== 'text') ?? values.find((v) => v.offer?.label.trim().toLowerCase() === name);
    check('a field of no custom block is keyed by its name: the same in two entries, spaces and case aside',
      keyOf(va, 'stimmung')?.key === keyOf(vb, 'stimmung')?.key && keyOf(va, 'stimmung').key.startsWith('field:name:text:')
        && keyOf(va, 'dauer')?.key === keyOf(vb, 'dauer')?.key, [va, vb]);
    check('of one name, a field of another kind of value has a key of its own',
      vc[0]?.key.startsWith('field:name:text:') && vc[0].key !== keyOf(va, 'dauer').key, vc);
    check('an unnamed field and one switched off for views give no value',
      va.length === 3 && va.every((v) => v.offer), va);
    check('a choice compares by its option’s words, not by the field’s own IDs',
      keyOf(va, 'paradigma').value.option !== undefined && keyOf(va, 'paradigma').value.option === entryBlockSummary(looseEntry('n-b2', looseBlock('b-b2', [
        { id: 'z', kind: 'select', label: 'Paradigma', options: [{ id: 'q', label: 'CHAOS' }], uses: on }], { z: 'q' }))).values[0].value.option, va);
    check('a single field from "Add block" starts off in the info line and the panel, on for views as its kind says',
      JSON.stringify(parseFields(createFieldsBlock('number')).elements[0].uses) === JSON.stringify({ info: false, panel: false, values: true })
        && parseFields(createFieldsBlock('checklist')).elements[0].uses.values === false);

    const entries = [a, b, c];
    const noDefinitions = [];
    const catalog = valueCatalogOf(noDefinitions, entries);
    const seen = catalog.groups.find((g) => g.id === 'core.fields#entries');
    check('the entries’ fields are one group under the fields block’s name, after the built-in blocks, by name',
      seen?.custom === false && seen.name.labelKey === 'blocks.types.fields.label' && catalog.groups.at(-1) === seen
        && seen.offers.map((o) => `${o.label}:${o.kind}`).join() === 'Dauer:number,Dauer:text,Paradigma:choice,Stimmung:text', seen);
    const paradigm = seen?.offers.find((o) => o.kind === 'choice');
    check('a choice offers the words its entries have chosen, each once — not every option its fields list',
      paradigm?.options.map((o) => o.label).join() === 'Chaos,Wicca', paradigm);
    check('the catalog stays the same object while the entries bring the same',
      valueCatalogOf(noDefinitions, [...entries]) === catalog);
    const reversed = valueCatalogOf(noDefinitions, [b, a, c]).groups.find((g) => g.id === 'core.fields#entries');
    check('a name and an option’s words are spelled as most entries do, capitals first among equals — not as the first entry does',
      reversed?.offers.map((o) => o.label).join() === 'Dauer,Dauer,Paradigma,Stimmung'
        && reversed.offers.find((o) => o.kind === 'choice').options.map((o) => o.label).join() === 'Chaos,Wicca', reversed);
    {
      // An option only some entries held: once they are gone, a condition on it still filters — and matches nothing.
      const onlyA = valueCatalogOf(noDefinitions, [a, c]);
      const wicca = paradigm.options.find((o) => o.label === 'Wicca').id;
      const shown = viewEntries([a, c], { filter: { blocks: { mode: 'and', items: [{ key: paradigm.key, op: 'is', arg: wicca }] } }, sort: { by: 'updated', dir: 'desc' } },
        { categories: new Set(), tags: new Set(), values: { offers: onlyA.offers, today: '2026-06-01' } }).map((e) => e.id).join();
      check('a choice gathered from entries keeps a condition on an option no entry holds any more: it matches nothing, it does not drop out',
        onlyA.offers.get(paradigm.key)?.openOptions === true && !onlyA.offers.get(paradigm.key).options.some((o) => o.id === wicca) && shown === '', shown);
      // The last entry choosing it chooses another: the option leaves the menu, its condition is gone (red), though the field still lists it.
      const bChanged = looseEntry('n-b', looseBlock('b-b', [
        { id: 'b3', kind: 'select', label: 'Paradigma', options: [{ id: 'y1', label: 'chaos' }, { id: 'y2', label: 'Wicca' }], uses: on },
      ], { b3: 'y1' }), { n: 2 });
      const afterChange = valueCatalogOf(noDefinitions, [a, bChanged, c]);
      check('a choice option still listed but no longer chosen in any entry leaves the menu, and a condition on it reads as gone',
        !afterChange.offers.get(paradigm.key).options.some((o) => o.id === wicca)
          && isOptionGone(afterChange.offers.get(paradigm.key), { key: paradigm.key, op: 'is', arg: wicca }), afterChange.offers.get(paradigm.key));
      // Two fields choosing options of the same words: offered once.
      const twiceField = (id, chosen) => looseEntry(id, looseBlock(`b-${id}`, [
        { id: 't1', kind: 'select', label: 'Wahl', options: [{ id: 'p', label: 'Ja' }, { id: 'q', label: 'ja' }, { id: 'r', label: '' }], uses: on }], { t1: chosen }));
      const twiceOffer = valueCatalogOf(noDefinitions, [twiceField('n-t1', 'p'), twiceField('n-t2', 'q')]).groups.at(-1).offers[0];
      check('options of the same words are offered once',
        twiceOffer.options.length === 1, twiceOffer.options);
    }
    check('a catalog without entries offers no such group', !valueCatalogOf([], []).groups.some((g) => g.id === 'core.fields#entries'));

    const scope = { offers: catalog.offers, today: '2026-06-01' };
    const live = { categories: new Set(), tags: new Set(), values: scope };
    const ids = (section) => viewEntries(entries, section, live).map((e) => e.id).join();
    const dauer = keyOf(va, 'dauer').key;
    const stimmung = keyOf(va, 'stimmung').key;
    const chaos = paradigm.options.find((o) => o.label === 'Chaos').id;
    const updated = { by: 'updated', dir: 'desc' };
    check('views filter by a named field across entries: a number, a short text, a choice',
      ids({ filter: { blocks: { mode: 'and', items: [{ key: dauer, op: 'gt', arg: 20 }] } }, sort: updated }) === 'n-a'
        && ids({ filter: { blocks: { mode: 'and', items: [{ key: stimmung, op: 'contains', arg: 'RUHIG' }] } }, sort: updated }) === 'n-b,n-a'
        && ids({ filter: { blocks: { mode: 'and', items: [{ key: paradigm.key, op: 'is', arg: chaos }] } }, sort: updated }) === 'n-a');
    check('views sort by a named field; an entry without it comes last',
      ids({ filter: {}, sort: { by: 'block', key: dauer, dir: 'asc' } }) === 'n-b,n-a,n-c'
        && ids({ filter: {}, sort: { by: 'block', key: dauer, dir: 'desc' } }) === 'n-a,n-b,n-c');

    // A copy of a custom block keeps its key by element; it brings its own offer along for a vault without the definition.
    const copyDef = { id: 'd-keep', name: 'Status', icon: '', elements: [{ id: 'k-date', kind: 'date', label: 'Dauer', uses: on }] };
    const keptCopy = serializeFields(instantiateDefinition(copyDef, text), { ...parseFields(instantiateDefinition(copyDef, text)), values: { 'k-date': '2026-02-02' } }, text);
    const keptEntry = looseEntry('n-copy', keptCopy);
    const kept = entryBlockSummary(keptEntry).values;
    const withDef = valueCatalogOf([copyDef], [keptEntry]);
    const withoutDef = valueCatalogOf([], [keptEntry]);
    check('a copy of a custom block is still keyed by its element; with the definition here it is offered once, in its own group',
      kept.map((v) => v.key).join() === 'field:k-date'
        && withDef.groups.flatMap((g) => g.offers).filter((o) => o.key === 'field:k-date').length === 1
        && withDef.refs.get('field:k-date')?.group.custom === true, withDef.groups);
    check('without the definition here, the copies offer its field from the entries',
      withoutDef.offers.get('field:k-date')?.kind === 'date', withoutDef.groups);
    // Switched off in the custom block, left on in its copies ("Leave copies"): the vault's own setting decides.
    const offDef = { ...copyDef, elements: [{ ...copyDef.elements[0], uses: { ...on, values: false } }] };
    const switchedOff = valueCatalogOf([offDef], [keptEntry]);
    check('a field its custom block switched off for views is not offered from copies that still have it on',
      !switchedOff.offers.has('field:k-date'), switchedOff.groups);
  }

  check('definition columns: broken JSON yields the defaults',
    parseDefinitionElements('{kaputt').length === 0 && !('showTitle' in parseDefinitionDisplay('nope')) &&
      parseDefinitionDisplay('nope').readHideEmpty === true);
  check('definition columns: dangerous and duplicate IDs are dropped',
    parseDefinitionElements(JSON.stringify([
      { id: '__proto__', kind: 'date', label: '' }, { id: 'ok', kind: 'date', label: '' }, { id: 'ok', kind: 'number', label: '' },
    ])).map((e) => e.id).join() === 'ok');

  const [preset] = parseDefinitionElements(JSON.stringify([{
    id: 'e-list', kind: 'checklist', label: 'Schritte',
    defaultValue: [{ id: 'i1', text: 'Kerze', checked: false }, { id: 'i2', text: 'Räuchern', checked: true }, 'kaputt'], // lang-ok
  }]));
  const prefilledDef = {
    ...def,
    elements: [preset, { id: 'e-on', kind: 'toggle', label: 'An', defaultValue: true },
      { id: 'e-n', kind: 'number', label: 'N', defaultValue: 'drei' }, { id: 'e-pic', kind: 'image', label: 'Bild', defaultValue: 'x.png' }],
  };
  const parsedDefaults = parseDefinitionElements(JSON.stringify(prefilledDef.elements));
  check('default: checked by kind, an image only as a stored file name', parsedDefaults[0].defaultValue.length === 2
    && parsedDefaults[1].defaultValue === true && parsedDefaults[2].defaultValue === undefined
    && parsedDefaults[3].defaultValue === undefined, parsedDefaults);
  const pdef = { ...prefilledDef, elements: parsedDefaults };
  const prefilled = instantiateDefinition(pdef, text);
  const pm = parseFields(prefilled);
  const items = pm.values['e-list'];
  check('a new copy starts with the defaults, including the fallback',
    items?.map((i) => `${i.text}:${i.checked}`).join() === 'Kerze:false,Räuchern:true' && pm.values['e-on'] === true // lang-ok
      && prefilled.html.includes('Kerze') && prefilled.html.includes('<dd>Ja</dd>'), { values: pm.values, html: prefilled.html });
  check('the copy does not carry the default in its config, and items get their own IDs',
    !prefilled.attrs['data-block-config'].includes('defaultValue') && items.every((i) => i.id !== 'i1' && i.id !== 'i2'),
    prefilled.attrs['data-block-config']);
}

// A sigil is written as the UI writes it: each part as a block of its own, then back into the sigil block.
const withPart = (block, part, change) => withSigilPart(block, part, change(sigilPartBlock(block, part)));
function sigilOf({ calc, drawing, charge } = {}) {
  let block = createSigilBlock();
  if (calc) block = withPart(block, 'calc', (p) => serializeSigilCalc(p, calc));
  if (drawing) block = withPart(block, 'drawing', (p) => withDrawingImage(p, drawing));
  if (charge) block = withPart(block, 'charge', (p) => serializeSigilCharge(p, charge));
  return block;
}
const effectsOn = (blocks, today) => entryEffects(blocks, { today });
/** The texts the export is checked with: a key shows as `K:<key>`. */
const exportText = {
  title: (b) => `T:${b.type}`, date: (iso) => `D:${iso}`, number: (n) => `N:${n}`,
  t: (key, params) => (params ? `K:${key}${JSON.stringify(params)}` : `K:${key}`),
  yes: 'Ja', no: 'Nein', concealed: (until) => `C:${until}`, reveal: 'R', conceal: 'Z',
};
const drawnFile = `${'ab'.repeat(32)}.png`;
const calcData = { intention: 'Ich <b>bin</b>', letters: ['I', 'C'], implemented: ['I', 'X'] };
const chargeData = { loaded: true, revealDate: '2030-01-01', lock: 'entry', technique: null };

console.log('\n4f. Sigils\n');
{
  check('letter bank: each letter once, uppercase, without accents',
    extractUniqueLetters('Äpfel äpfel!').join('') === 'APFEL', extractUniqueLetters('Äpfel äpfel!')); // lang-ok

  const sigil = sigilOf({ calc: calcData, drawing: drawnFile, charge: chargeData });
  const back = parseBlocks(serializeBlocks([createTextBlock('<p>x</p>'), sigil]))[1];
  check('a sigil is one block of a type the app knows', sigil.type === 'core.sigil' && !!resolveBlockType(sigil) && !isSigilBroken(sigil), sigil);
  const calcBack = parseSigilCalc(sigilPartBlock(back, 'calc'));
  check('calculator: round trip, implemented letters only from the bank',
    calcBack.intention === 'Ich <b>bin</b>' && calcBack.letters.join() === 'I,C' && calcBack.implemented.join() === 'I', calcBack);
  check('calculator: the fallback is escaped', back.html.includes('&lt;b&gt;') && !back.html.includes('<b>'), back.html);
  check('drawing: its picture is a src in the block\'s markup', drawingImage(sigilPartBlock(back, 'drawing')) === drawnFile, back.html);
  check('charge: round trip', parseSigilCharge(sigilPartBlock(back, 'charge')).revealDate === '2030-01-01');
  check('parts are named <block>:<part>',
    sigilPartBlock(back, 'calc').id === sigilPartId(sigil.id, 'calc') && sigilPartId(sigil.id, 'drawing') === `${sigil.id}:drawing`);
  const [calcSetting, , chargeSetting] = SIGIL_SETTINGS;
  const shown = shownSigilParts(createSigilBlock());
  check('settings: a new sigil shows all three parts', shown.calc && shown.drawing && shown.charge, shown);
  const calcOff = withBlockSetting(sigil, calcSetting, false);
  check('settings: a part switched off is not shown, but keeps what it holds',
    !shownSigilParts(calcOff).calc && shownSigilParts(calcOff).drawing && parseSigilCalc(sigilPartBlock(calcOff, 'calc')).intention === 'Ich <b>bin</b>'
      && readBlockSettings(calcOff, SIGIL_SETTINGS).calc === false, calcOff.attrs);
  check('settings: a loaded charge stays shown even switched off, an unloaded one does not',
    shownSigilParts(withBlockSetting(sigil, chargeSetting, false)).charge
      && !shownSigilParts(withBlockSetting(sigilOf({ charge: { ...chargeData, loaded: false } }), chargeSetting, false)).charge);

  // The drawing's background: in the data JSON beside the parts, its picture a reference of its own.
  const backgroundPicture = `${'b7'.repeat(32)}.png`;
  const background = { fill: { kind: 'color', color: '#112233' }, image: { src: backgroundPicture, fit: 'cover' }, tint: null };
  const withBg = parseBlocks(serializeBlocks([withBlockBackground(sigil, background)]))[0];
  const bgRefs = blockRefs(withBg).filter((r) => r.role === 'background').map((r) => r.target);
  check('background: kept beside the parts, which stay as they were',
    JSON.stringify(blockBackground(withBg)) === JSON.stringify(background)
      && parseSigilCharge(sigilPartBlock(withBg, 'charge')).revealDate === '2030-01-01' && drawingImage(sigilPartBlock(withBg, 'drawing')) === drawnFile);
  check('background: its picture is a reference, an app picture is none',
    bgRefs.join() === backgroundPicture
      && !blockRefs(withBlockBackground(sigil, { ...background, image: { src: '/backgrounds/night.webp', fit: 'cover' } })).some((r) => r.role === 'background'), bgRefs);
  check('background: a part written afterwards keeps it, null takes it away',
    blockBackground(withPart(withBg, 'calc', (b) => b)) !== null && blockBackground(withBlockBackground(withBg, null)) === null);

  // The paint document: vector strokes as data JSON, the rendered image and layer images as src.
  {
    const canvas = withDrawingImage(createPaintBlock(), drawnFile);
    check('drawing: the file name is a src in the markup', drawingImage(canvas) === drawnFile && canvas.html.startsWith('<img src="'));
    const old = `${'ab'.repeat(32)}.png`;
    const render = `${'cd'.repeat(32)}.png`;
    const legacy = parseDrawing(canvas);
    check('drawing: an old image becomes the only layer, nothing lost',
      legacy.render === old && legacy.doc?.layers.length === 1 && legacy.doc.layers[0].image === old && legacy.doc.layers[0].strokes.length === 0, legacy);
    check('drawing: an empty block has neither image nor document', parseDrawing(createPaintBlock()).doc === null);

    const stroke = { id: 's1', tool: 'pen', color: '#EF4444', size: 8, points: [1.234, 2.345, 0.5, 10, 20, 0.777], pressure: true };
    const doc = { layers: [{ ...legacy.doc.layers[0], strokes: [stroke] }, { id: 'top', name: 'Oben', hidden: true, image: null, strokes: [] }] }; // lang-ok
    const saved = withDrawing(canvas, render, doc);
    const back = parseDrawing(parseBlocks(serializeBlocks([saved]))[0]);
    check('drawing: the render comes first, the layer image after it, both as src',
      drawingImage(saved) === render && saved.html.includes(`src="${old}"`) && saved.html.indexOf(render) < saved.html.indexOf(old), saved.html);
    check('drawing: round trip keeps layers, strokes, the layer image; points rounded',
      back.render === render && back.doc?.layers.length === 2 && back.doc.layers[0].image === old
        && back.doc.layers[1].name === 'Oben' && back.doc.layers[1].hidden // lang-ok
        && isDeepStrictEqual(back.doc.layers[0].strokes[0].points, [1.2, 2.3, 0.5, 10, 20, 0.78])
        && back.doc.layers[0].strokes[0].color === '#ef4444' && back.doc.layers[0].strokes[0].pressure, back);
    const exported = await renderBlocksForExport(serializeBlocks([saved]), 'pdf', exportText);
    check('drawing: the export shows only the render', exported.includes(render) && !exported.includes(old), exported);

    // Something that knows only the image (an older app) replaced it: the new image counts, as a layer.
    const replaced = { ...saved, html: `<img src="${'ef'.repeat(32)}.png" alt="">` };
    const stale = parseDrawing(replaced);
    check('drawing: an unmarked image wins over a stale document',
      stale.doc?.layers.length === 1 && stale.doc.layers[0].image === `${'ef'.repeat(32)}.png`, stale);

    const emptied = withDrawing(saved, null, null);
    check('drawing: emptied, the block holds nothing', emptied.html === '' && emptied.attrs['data-block-data'] === undefined, emptied);
    check('drawing: an empty document is empty', isPaintDocEmpty(emptyPaintDoc()) && !isPaintDocEmpty(doc));

    const junk = paintDocFromJson({ v: 1, layers: [
      { id: 'a', strokes: [{ t: 'pen', s: 9999, c: 'red; x', p: [1, 2, 3, 'x'] }, { t: 'nope', s: 2, p: [1, 2, 3] }, { t: 'line', s: 2, p: [0, 0, 0.5, 5, 5, 0.5, 9, 9, 0.5] }] },
      { id: 'a', strokes: [] }, { id: '<b>', strokes: [] },
    ] });
    check('drawing: doctored JSON is bounded and cleaned',
      junk?.layers.length === 1 && junk.layers[0].strokes.length === 2 && junk.layers[0].strokes[0].size === 120
        && junk.layers[0].strokes[0].color === '#000000' && junk.layers[0].strokes[0].points.length === 3
        && junk.layers[0].strokes[0].points[2] === 1 && junk.layers[0].strokes[1].points.length === 6, junk);
    check('drawing: not a document', paintDocFromJson({ v: 2, layers: [] }) === null && paintDocFromJson('x') === null);
    const thin = thinPoints([0, 0, 0.5, 0.1, 0.1, 0.5, 0.2, 0.2, 0.5, 5, 5, 0.5, 5.1, 5.1, 0.5]);
    check('drawing: thinning drops close points, keeps the ends', isDeepStrictEqual(thin, [0, 0, 0.5, 5, 5, 0.5, 5.1, 5.1, 0.5]), thin);

    // Layer extras and turned shapes: stored only when they differ, older documents read with the defaults.
    const extras = paintDocFromJson(paintDocToJson({ layers: [
      { id: 'a', name: '', hidden: false, locked: true, opacity: 0.456, image: null, imageRect: { x: 0, y: 0, width: 1200, height: 800 },
        strokes: [{ id: 'r', tool: 'rect', color: '#112233', size: 4, points: [10, 10, 0.5, 50, 30, 0.5], pressure: false, rotation: 0.5 }] },
    ] }));
    check('drawing: lock, opacity and a turned rectangle survive the round trip',
      extras?.layers[0].locked && extras.layers[0].opacity === 0.46 && extras.layers[0].strokes[0].rotation === 0.5, extras);
    const plain = paintDocFromJson({ v: 1, layers: [{ id: 'a', strokes: [{ t: 'pen', s: 2, p: [1, 2, 0.5] }] }] });
    check('drawing: an older layer is unlocked, opaque, its image the whole page, its strokes unturned',
      plain?.layers[0].locked === false && plain.layers[0].opacity === 1 && plain.layers[0].imageRect.width === 1200
        && plain.layers[0].strokes[0].rotation === 0, plain);
    const pen = { id: 'p', tool: 'pen', color: '#000000', size: 10, points: [0, 0, 0.5, 10, 0, 0.5], pressure: false, rotation: 0, filled: false, sides: 5, rings: [] };
    const scaled = transformStroke(pen, { dx: 5, dy: 0, scale: 2, angle: 0, cx: 0, cy: 0 });
    check('drawing: a transform moves and scales points and width', isDeepStrictEqual(scaled.points, [5, 0, 0.5, 25, 0, 0.5]) && scaled.size === 20, scaled);
    const layerOf = (id, strokes, image = null) => ({ id, name: '', hidden: false, locked: false, opacity: 1, image, imageRect: { x: 0, y: 0, width: 1200, height: 800 }, strokes });
    const two = { layers: [layerOf('low', [pen]), layerOf('up', [{ ...pen, id: 'q' }])] };
    const merged = mergeDown(two, 'up');
    check('drawing: merging down appends the strokes to the layer below',
      merged.layers.length === 1 && merged.layers[0].strokes.map((x) => x.id).join() === 'p,q', merged);
    check('drawing: a layer with eraser strokes or an image does not merge',
      !canMergeDown({ layers: [layerOf('low', []), layerOf('up', [{ ...pen, tool: 'eraser' }])] }, 'up')
        && !canMergeDown({ layers: [layerOf('low', []), layerOf('up', [], 'x.png')] }, 'up') && !canMergeDown(two, 'low'));
    const shapes = paintDocFromJson(paintDocToJson({ layers: [layerOf('s', [
      { ...pen, id: 'st', tool: 'star', sides: 7, filled: true, points: [0, 0, 0.5, 100, 100, 0.5], rings: [] },
      { ...pen, id: 'fi', tool: 'fill', points: [5, 5, 1], rings: [[0, 0, 10, 0, 10, 10, 0, 10], [2, 2, 4, 2, 4, 4]] },
    ])] }));
    const [star, fill] = shapes?.layers[0].strokes ?? [];
    check('drawing: a filled star keeps its points, a fill its outlines',
      star?.sides === 7 && star.filled && fill?.tool === 'fill' && fill.rings.length === 2 && fill.rings[1].length === 6, shapes);
    check('drawing: an older document gets outlined shapes and no fill outlines',
      plain?.layers[0].strokes[0].filled === false && plain.layers[0].strokes[0].rings.length === 0, plain);
    const left = { ...pen, points: [100, 100, 0.5, 200, 100, 0.5] };
    check('drawing: mirror symmetry adds the copy across the middle',
      isDeepStrictEqual(symmetricCopies(left, { kind: 'mirror' })[0].points, [1100, 100, 0.5, 1000, 100, 0.5])
        && symmetricCopies(left, { kind: 'quad' }).length === 3 && symmetricCopies(left, { kind: 'radial', rays: 6 }).length === 5
        && symmetricCopies(left, { kind: 'off' }).length === 0);
    check('drawing: a mirrored polygon mirrors its turn',
      mirrorStroke({ ...pen, tool: 'polygon', rotation: 0.3, points: [0, 0, 0.5, 10, 10, 0.5] }, 'x', 600).rotation === -0.3);
    const long = { ...pen, points: [0, 0, 0.5, 10, 0, 0.5, 20, 0, 0.5, 30, 0, 0.5, 40, 0, 0.5, 50, 0, 0.5] };
    const split = splitStroke(long, (x) => x >= 15 && x <= 35);
    check('drawing: a freehand stroke is cut where it leaves the area, the pieces meeting',
      split?.pieces.length === 3 && split.inside.length === 1
        && isDeepStrictEqual(split.inside[0].points, [10, 0, 0.5, 20, 0, 0.5, 30, 0, 0.5, 40, 0, 0.5])
        && split.pieces[0].points.length === 9 && splitStroke({ ...pen, tool: 'line', points: [0, 0, 0.5, 50, 0, 0.5] }, () => true) === null, split);
    check('drawing: a lasso takes a stroke with a point inside it',
      inPolygon(5, 5, [0, 0, 10, 0, 10, 10, 0, 10]) && !inPolygon(15, 5, [0, 0, 10, 0, 10, 10, 0, 10])
        && strokeSamples({ ...pen, tool: 'ellipse', points: [0, 0, 0.5, 20, 10, 0.5] }).length === 16);
  }

  {
    const el = (id, z, extra = {}) => ({ id, type: 'shape', x: 0, y: 0, width: 10, height: 10, rotation: 0, opacity: 1, locked: false, hidden: false, z, props: {}, ...extra });
    const scene = [el('a', 0), el('b', 1), el('c', 2), el('d', 3)];
    const order = (els) => [...els].sort((p, q) => p.z - q.z).map((e) => e.id).join('');
    const grouped = group(scene, ['a', 'c'], 'g');
    check('canvas: a group is stacked together where its topmost member was',
      order(grouped) === 'bacd' && grouped.filter((e) => e.group === 'g').length === 2, order(grouped));
    check('canvas: one member pulls in its group, ungrouping dissolves it',
      withGroups(grouped, ['a']).sort().join() === 'a,c' && ungroup(grouped, ['c']).every((e) => !e.group));
    check('canvas: a locked element stays out of a group',
      group([el('a', 0), el('b', 1, { locked: true })], ['a', 'b'], 'g').every((e) => !e.group));
    check('canvas: moving in the stack keeps the moved ones together',
      order(moveInStack(scene, ['a', 'b'], 2)) === 'cdab' && order(moveInStack(scene, ['d'], 0)) === 'dabc');
    let n = 0;
    const copies = copiesOf(grouped.filter((e) => e.group), grouped, 10, () => `n${n++}`);
    const pair = [el('a', 0, { x: 100, y: 0, group: 'g' }), el('b', 1, { x: 200, y: 0, group: 'g' }), el('c', 2, { x: 500, y: 300 })];
    const lined = align(pair, ['a', 'b', 'c'], 'left', { width: 1000, height: 600 });
    check('canvas: aligning moves a group as one, its members keeping their distance',
      lined[1].x - lined[0].x === 100 && lined[0].x === 100 && lined[2].x === 100, lined.map((e) => e.x));
    const sketch = emptyPaintDoc();
    sketch.layers[0].strokes = [
      { id: 'p', tool: 'pen', color: '#ff0000', size: 20, points: [100, 100, 0.5, 300, 200, 0.5, 500, 100, 0.5], pressure: false, rotation: 0, filled: false, sides: 5, rings: [] },
      { id: 'l', tool: 'line', color: '#00ff00', size: 10, points: [100, 400, 0.5, 500, 400, 0.5], pressure: false, rotation: 0, filled: false, sides: 5, rings: [] },
      { id: 'e', tool: 'eraser', color: '#000000', size: 40, points: [2000, 2000, 0.5, 2100, 2100, 0.5], pressure: false, rotation: 0, filled: false, sides: 5, rings: [] },
    ];
    const made = symbolFromDrawing(sketch);
    const coords = (d) => (d.match(/-?[0-9.]+/g) ?? []).map(Number);
    check('symbols: a drawing becomes lines and filled parts inside the box, the eraser left out',
      made && made.d.startsWith('M') && made.solid.length > 0 && coords(made.d + made.solid).every((n) => n >= -0.01 && n <= 100.01)
        && Math.abs(made.weight - 10 * (88 / 420)) < 0.2 && symbolFromDrawing(emptyPaintDoc()) === null, made);
    check('symbols: an own symbol from a file needs an id and plain path data',
      readUserSymbol({ id: 'a', name: 'x', d: 'M0 0L10 10', solid: '', weight: 99 })?.weight === 16
        && readUserSymbol({ id: 'b', d: '<svg/>' }) === null && readUserSymbol({ d: 'M0 0L1 1' }) === null);
    check('canvas: copies of a group form a new group of their own',
      copies.length === 2 && copies[0].group && copies[0].group !== 'g' && copies[0].group === copies[1].group, copies);
  }

  const odd = parseSigilCharge({ id: 'v', type: 'sigil.charge', html: '', attrs: { 'data-block-data': JSON.stringify({ loaded: 'ja', revealDate: 'morgen', lock: 'alles' }) } });
  check('charge: nonsense falls back to safe values', !odd.loaded && odd.revealDate === null && odd.lock === 'entry', odd);

  const calcId = sigilPartId(sigil.id, 'calc');
  const drawId = sigilPartId(sigil.id, 'drawing');
  const painting = withDrawingImage(createPaintBlock(), `${'99'.repeat(32)}.png`);
  const before = effectsOn([sigil, painting], '2029-12-31');
  const after = effectsOn([sigil, painting], '2030-01-01');
  check('loaded before the date: calculator and drawing concealed and locked, the entry locked by the sigil',
    before.concealed.get(calcId) === '2030-01-01' && before.concealed.has(drawId) && before.lockEntry && before.lockedBy.has(sigil.id)
      && before.locked.has(calcId) && before.locked.has(drawId), before);
  check('the charge leaves everything else alone (a painting, the charge itself)',
    !before.concealed.has(painting.id) && !before.locked.has(painting.id) && !before.concealed.has(sigilPartId(sigil.id, 'charge'))
      && !before.concealed.has(sigil.id), before);
  check('on the reveal day: visible, but still locked', after.concealed.size === 0 && after.lockEntry && after.locked.has(calcId), after);
  const sigilOnly = effectsOn([sigilOf({ calc: calcData, charge: { ...chargeData, lock: 'sigil' } })], '2029-01-01');
  check('lock "only this sigil": entry editable, calculator and drawing not', !sigilOnly.lockEntry && sigilOnly.locked.size === 2, sigilOnly);
  const noDate = sigilOf({ calc: calcData, charge: { ...chargeData, revealDate: null } });
  const noDateFx = effectsOn([noDate], '2099-01-01');
  check('loaded without a target date: hidden until unloaded',
    noDateFx.concealed.has(sigilPartId(noDate.id, 'calc')) && noDateFx.concealed.get(sigilPartId(noDate.id, 'calc')) === null, noDateFx);
  const other = sigilOf({ calc: { ...calcData, intention: 'Offen' } });
  const twoFx = effectsOn([sigil, other], '2029-12-31');
  check('a charge conceals only its own sigil\'s parts',
    !twoFx.concealed.has(sigilPartId(other.id, 'calc')) && !twoFx.locked.has(sigilPartId(other.id, 'calc')), twoFx);
  const unloaded = withPart(sigil, 'charge', (p) => serializeSigilCharge(p, { ...parseSigilCharge(p), loaded: false }));
  const unloadedFx = effectsOn([unloaded], '2029-12-31');
  check('unloading conceals and locks nothing any more',
    unloadedFx.concealed.size === 0 && unloadedFx.locked.size === 0 && !unloadedFx.lockEntry, unloadedFx);
  const hiddenSigil = { ...sigil, attrs: { ...sigil.attrs, [BLOCK_ATTR.hidden]: '1' } };
  check('a hidden sigil (the eye) still conceals and locks', effectsOn([hiddenSigil], '2029-12-31').concealed.has(calcId));
  const broken = { ...sigil, attrs: { ...sigil.attrs, [BLOCK_ATTR.data]: '{kaputt' } };
  check('an unreadable sigil does nothing to the entry and is marked as unreadable',
    isSigilBroken(broken) && effectsOn([broken], '2029-12-31') === effectsOn([], '2029-12-31'));
  check('switching the loaded charge off does not lift its effect',
    effectsOn([withBlockSetting(sigil, chargeSetting, false)], '2029-12-31').concealed.has(calcId));

  const content = serializeBlocks([createTextBlock('<p>Notiz</p>'), sigil]);
  const found = contentSearchText(content, '2029-12-31');
  check('search: the concealed calculator is not found, the rest of the entry is',
    found.includes('Notiz') && !found.includes('Ich') && found.includes('2030-01-01'), found);
  check('search: after the target date the calculator is found',
    contentSearchText(content, '2030-02-01').includes('Ich <b>bin</b>'), contentSearchText(content, '2030-02-01'));
  check('search: a calculator switched off is not found',
    !contentSearchText(serializeBlocks([withBlockSetting(unloaded, calcSetting, false)]), '2029-12-31').includes('Ich'));
  check('search: the block alone reads alike',
    !blockSearchText(sigil, { today: '2029-12-31' }).includes('Ich') && blockSearchText(unloaded, { today: '2029-12-31' }).includes('Ich'));
  const oddlyEncoded = content.replace(/&quot;/g, '&#34;');
  check('search: differently encoded content conceals all the same', !contentSearchText(oddlyEncoded, '2029-12-31').includes('Ich'));
  check('a sigil in the journal hides itself the same way',
    !contentSearchText(serializeBlocks([createTextBlock('<p>Tagebuch</p>'), sigil]), '2029-12-31').includes('Ich'));

  const secret = { ...createTextBlock('<p>geheim</p>'), attrs: { 'data-block-hidden': '1' } };
  const exportedContent = serializeBlocks([createTextBlock('<p>sichtbar</p>'), secret, sigil]);
  const exported = await renderBlocksForExport(exportedContent, 'pdf', exportText, { today: '2029-12-31' });
  check('export: hidden blocks and the concealed parts are missing, the charge stays',
    exported.includes('sichtbar') && !exported.includes('geheim') && !exported.includes('Ich') && !exported.includes('<img')
      && exported.includes('<dt>K:blocks.types.sigil.targetDate</dt><dd>D:2030-01-01</dd>') && exported.includes('<p class="export-note">K:blocks.types.sigil.loaded</p>'), exported);
  check('export: no sections, the parts under their headings, no title of its own',
    !exported.includes('<section') && exported.includes('<h4 class="export-part">K:blocks.types.sigil.parts.charge</h4><dl>')
      && !exported.includes('<h4 class="export-part">K:blocks.types.sigil.parts.calc</h4>') && !exported.includes('T:core.sigil') && !exported.includes('T:core.text'), exported);
  const revealed = await renderBlocksForExport(exportedContent, 'pdf', exportText, { today: '2030-02-01' });
  check('export after the target date: calculator and drawing (with alt text) are included, in stored order',
    revealed.includes('<h4 class="export-part">K:blocks.types.sigil.parts.calc</h4><p>Ich &lt;b&gt;bin')
      && revealed.includes(`<h4 class="export-part">K:blocks.types.sigil.parts.drawing</h4><img src="${drawnFile}" alt="K:blocks.types.sigil.parts.drawing" data-export-placeholder="1">`)
      && revealed.indexOf('parts.calc') < revealed.indexOf('parts.drawing</h4>') && revealed.indexOf('parts.drawing</h4>') < revealed.indexOf('parts.charge'), revealed);
  for (const format of ['pdf', 'markdown']) {
    const out = await renderBlocksForExport(exportedContent, format, exportText, { today: '2029-12-31' });
    check(`export (${format}): a concealed part is missing, with no cover`, out === exported && !out.includes('export-concealed'), out);
  }
  const html = await renderBlocksForExport(exportedContent, 'html', exportText, { today: '2029-12-31' });
  check('export (HTML): the concealed parts are there, covered under their headings, with a switch',
    html.includes('<h4 class="export-part">K:blocks.types.sigil.parts.calc</h4><div class="export-concealed"><p class="export-concealed-cover"><span>C:2030-01-01</span><button type="button" class="export-concealed-toggle" data-reveal="R" data-conceal="Z">R</button></p><div class="export-concealed-body"><p>Ich &lt;b&gt;bin')
      && html.includes(`<div class="export-concealed-body"><img src="${drawnFile}"`)
      && (html.match(/class="export-concealed"/g) ?? []).length === 2, html);
  check('export (HTML): hidden blocks stay missing, the charge stays open',
    !html.includes('geheim') && html.includes('<p class="export-note">K:blocks.types.sigil.loaded</p>')
      && !/export-concealed-body"><h4 class="export-part">K:blocks\.types\.sigil\.parts\.charge/.test(html), html);
  const noDateHtml = await renderBlocksForExport(serializeBlocks([noDate]), 'html', exportText, { today: '2099-01-01' });
  check('export (HTML): without a target date the cover has no date',
    noDateHtml.includes('<p class="export-concealed-cover"><span>C:null</span>'), noDateHtml);
  check('export (HTML): after the target date nothing is covered',
    await renderBlocksForExport(exportedContent, 'html', exportText, { today: '2030-02-01' }) === revealed, await renderBlocksForExport(exportedContent, 'html', exportText, { today: '2030-02-01' }));
  check('export (HTML): a part switched off stays missing even concealed',
    !(await renderBlocksForExport(serializeBlocks([withBlockSetting(sigil, calcSetting, false)]), 'html', exportText, { today: '2029-12-31' })).includes('Ich'));
  check('export: a part switched off is not exported',
    !(await renderBlocksForExport(serializeBlocks([withBlockSetting(unloaded, calcSetting, false)]), 'pdf', exportText, { today: '2029-12-31' })).includes('Ich'));
  const brokenOut = await renderBlocksForExport(serializeBlocks([broken]), 'html', exportText, { today: '2029-12-31' });
  check('export: an unreadable sigil goes out as the notice, never with what it holds',
    brokenOut === '<p>K:blocks.unreadable.broken</p>', brokenOut);
  const brokenCharge = withSigilPart(sigil, 'charge', { ...sigilPartBlock(sigil, 'charge'), attrs: { [BLOCK_ATTR.data]: '"kaputt"' } }); // lang-ok
  check('a sigil whose charge cannot be read is unreadable as a whole', isSigilBroken(brokenCharge) && blockReadState(brokenCharge) === 'broken');
  check('the stored row text holds a concealed calculator too: the row outlives the day',
    toBlockRow(sigil).text.includes('Ich <b>bin</b>'), toBlockRow(sigil).text);

  const sigilEntry = (id, c) => ({ id, content: c, created_at: '2029-12-01T12:00:00Z' });
  const summary = entryBlockSummary(sigilEntry('sigil-one', content), '2029-12-31');
  check('the summary knows the sigil\'s effect (locked)', summary.effects.lockEntry && summary.effects.concealed.has(calcId), summary.effects);
  check('the sigil puts its target date into both forms of the info line',
    ['short', 'long'].every((form) => summary.info[form].length === 1 && summary.info[form][0].key === 'sigil.targetDate'
      && summary.info[form][0].value.iso === '2030-01-01'), summary.info);
  check('one sigil adds one target date row to the properties panel (#188)',
    summary.properties.rows.length === 1 && summary.properties.rows[0].labelKey === 'blocks.types.sigil.targetDate'
      && summary.properties.rows[0].value.iso === '2030-01-01' && summary.properties.icon === null, summary.properties);
  check('the sigil offers its target date and whether it is loaded',
    entryBlockValue(sigilEntry('sigil-one', content), 'sigil.targetDate')?.iso === '2030-01-01'
      && entryBlockValue(sigilEntry('sigil-one', content), 'sigil.loaded')?.value === true
      && summary.values.map((v) => v.key).join() === 'sigil.loaded,sigil.targetDate', summary.values);
  {
    // Two sigils: an unloaded one first, then a loaded one — the loaded one's date speaks, as in the info line.
    const unloadedFirst = sigilOf({ charge: { ...chargeData, loaded: false, revealDate: '2031-01-01' } });
    const loadedSecond = sigilOf({ charge: { ...chargeData, revealDate: '2032-06-01' } });
    const both = sigilEntry('two-sigils', serializeBlocks([unloadedFirst, loadedSecond]));
    const twoSummary = entryBlockSummary(both, '2029-12-31');
    check('of two sigils the loaded one gives the value to sort by, as in the info line',
      entryBlockValue(both, 'sigil.targetDate')?.iso === '2032-06-01' && twoSummary.info.long[0]?.value.iso === '2032-06-01'
        && entryBlockValue(both, 'sigil.loaded')?.value === true,
      { values: twoSummary.values, info: twoSummary.info.long });
  }
  const hiddenSummary = entryBlockSummary(sigilEntry('sigil-hidden', serializeBlocks([hiddenSigil])), '2029-12-31');
  check('a hidden sigil still shows its target date in lists and still sorts by it, but adds no panel row',
    hiddenSummary.info.short[0]?.value.iso === '2030-01-01' && hiddenSummary.values.find((v) => v.key === 'sigil.targetDate')?.value?.iso === '2030-01-01'
      && hiddenSummary.properties.rows.length === 0, hiddenSummary);
  const noCharge = withBlockSetting(unloaded, chargeSetting, false);
  const noChargeSummary = entryBlockSummary(sigilEntry('sigil-no-charge', serializeBlocks([noCharge])), '2029-12-31');
  check('with the charge switched off there is no target date anywhere',
    noChargeSummary.info.short.length === 0 && noChargeSummary.properties.rows.length === 0 && noChargeSummary.values.length === 0, noChargeSummary);

  {
    // Duplicating: the copy right after, loaded as well, its charge acting on the copy's parts.
    const stack = withDuplicatedBlock([createTextBlock('<p>a</p>'), sigil], sigil.id, 'dup-sigil');
    const dupFx = effectsOn(stack, '2029-12-31');
    check('a duplicated sigil comes right after its original, loaded, concealing its own parts',
      stack[2]?.id === 'dup-sigil' && dupFx.concealed.has(sigilPartId('dup-sigil', 'calc')) && dupFx.concealed.has(calcId)
        && parseSigilCalc(sigilPartBlock(stack[2], 'calc')).intention === 'Ich <b>bin</b>', dupFx);
  }

  const fieldsBlock = {
    id: 'fx', type: 'core.fields', html: '',
    attrs: {
      'data-block-config': JSON.stringify({
        elements: [
          { id: 'e1', kind: 'date', label: 'Datum' },
          { id: 'e2', kind: 'number', label: 'Leer' },
          { id: 'e4', kind: 'number', label: 'Menge' },
          { id: 'e6', kind: 'image', label: 'Foto' },
        ],
        display: { readHideEmpty: true },
      }),
      'data-block-data': JSON.stringify({ values: { e1: '2030-05-01', e4: 3 } }),
    },
    html: `<dl><dt>Foto</dt><dd data-block-slot="el:e6"><img src="${'ef'.repeat(32)}.png"></dd></dl>`,
  };
  const titled = { ...createTextBlock('<p>mit Titel</p>'), attrs: { 'data-block-title': 'Abend' } }; // lang-ok
  const untitled = { ...createTextBlock('<p>ohne Titel</p>'), attrs: { 'data-block-show-title': '1' } }; // lang-ok
  const fieldsOut = await renderBlocksForExport(serializeBlocks([fieldsBlock, titled, untitled]), 'pdf', exportText, { today: '2030-01-01' });
  check('export: fields as in read mode — formatted, without empty ones',
    fieldsOut.includes('<dt>Datum</dt><dd>D:2030-05-01</dd>') && fieldsOut.includes('<dt>Menge</dt><dd>N:3</dd>')
      && !fieldsOut.includes('Leer'), fieldsOut);
  check('export: a picture of an image field is named after its row',
    fieldsOut.includes(`<dt>Foto</dt><dd><img src="${'ef'.repeat(32)}.png" alt="Foto" data-export-placeholder="1"></dd>`), fieldsOut);
  check('export: a block with a title of its own carries it as its heading', fieldsOut.includes('<h3>Abend</h3><p>mit Titel</p>'), fieldsOut); // lang-ok
  check('export: a block without a title of its own has no heading, whatever an old switch says',
    fieldsOut.includes('<p>ohne Titel</p>') && !fieldsOut.includes('T:core.text'), fieldsOut); // lang-ok

  check('letter list: at most 500, only short strings',
    letterList([...Array(2000).fill('A'), 'x'.repeat(9), 3]).length === 500 && letterList(['AB', 'x'.repeat(9), 3]).join() === 'AB');
  const t0 = Date.now();
  parseSigilCharge({ id: 'v', type: 'sigil.charge', html: '<p '.repeat(50000), attrs: {} });
  check('charge technique regex stays fast on crafted markup', Date.now() - t0 < 500, `${Date.now() - t0} ms`);
  {
    // Opening tags without a closing one (an imported file): reading stays linear.
    const t1 = Date.now();
    sigilPartBlock({ ...createSigilBlock(), html: '<div data-sigil-part="calc">x'.repeat(40000) }, 'calc');
    parseSigilCharge({ id: 'v', type: 'sigil.charge', html: '<p data-block-slot="technique">x'.repeat(40000), attrs: {} });
    check('sigil slots stay fast on unclosed crafted markup', Date.now() - t1 < 500, `${Date.now() - t1} ms`);
  }
}

console.log('\n4g. Link and image defaults with markup\n');
{
  const linkTargetId = 'b1111111-1111-1111-1111-111111111111';
  const img = `${'cd'.repeat(32)}.png`;
  const text = {
    title: (b) => `T:${b.type}`, date: (iso) => iso, number: String, t: (key) => key,
    yes: 'Ja', no: 'Nein', concealed: (until) => `C:${until}`, reveal: 'R', conceal: 'Z',
  };
  const fallbackText = { label: (e) => e.label, t: yesNo('Ja', 'Nein') };

  const elements = parseDefinitionElements(JSON.stringify([
    { id: 'lnk', kind: 'link', label: 'Quelle', defaultValue: { id: linkTargetId, targetKind: 'entry', label: 'Artikel' } },
    { id: 'pic', kind: 'image', label: 'Bild', defaultValue: `bilder/${img}` },
    { id: 'lnk2', kind: 'link', label: 'Kaputt', defaultValue: { id: 'nicht-uuid', targetKind: 'entry', label: 'x' } }, // lang-ok
    { id: 'pic2', kind: 'image', label: 'Fremd', defaultValue: 'javascript:alert(1)' },
    // The altar field is gone (v62 made it a link field); one left over is dropped.
    { id: 'alt', kind: 'altar', label: 'Altar' },
  ]));
  const byId = Object.fromEntries(elements.map((e) => [e.id, e]));
  check('defaults: link and image are read, image as a plain file name',
    byId.lnk.defaultValue?.targetKind === 'entry' && byId.pic.defaultValue === img, elements);
  check('defaults: links only valid targets, images only stored files; an altar field is no element',
    byId.lnk2.defaultValue === undefined && byId.pic2.defaultValue === undefined && !byId.alt);

  const def = {
    id: 'def-slots', name: 'Ritualplatz', icon: '🕯️', sort_order: 0,
    created_at: '', updated_at: '', deleted_at: null,
    display: { readHideEmpty: true, readOnly: false }, elements,
  };
  const copy = instantiateDefinition(def, fallbackText);
  const cm = parseFields(copy);
  check('a new copy carries chip and image in its slots',
    linkFromSlot(cm.slots.lnk)?.id === linkTargetId && imageFromSlot(cm.slots.pic) === img && !cm.slots.lnk2 && !cm.slots.pic2, cm.slots);
  check('the links of the copy are in the content (link table, backlinks)',
    extractInternalLinks(serializeBlocks([copy])).length === 1);
  check('export: the link field shows its chip', (await renderBlocksForExport(serializeBlocks([copy]), 'pdf', text)).includes('data-target-kind="entry"'));

  const remapped = parseDefinitionElements(remapDefinitionDefaults(
    JSON.stringify(elements), (name) => (name === img ? `${'ef'.repeat(32)}.png` : name),
    (t) => ({ id: `abcd1234-${t.id}`, label: 'Neu' }),
  ));
  const rm = Object.fromEntries(remapped.map((e) => [e.id, e]));
  check('import: image defaults follow the stored images, link defaults the new IDs',
    rm.pic.defaultValue === `${'ef'.repeat(32)}.png` && rm.lnk.defaultValue?.id === `abcd1234-${linkTargetId}` && rm.lnk.defaultValue?.label === 'Neu', remapped);
  check('the images of the defaults are known', definitionImageRefs(elements).join() === img);
}

console.log('\n4g2. The paint block\n');
{
  const paint = createPaintBlock();
  const render = `${'5a'.repeat(32)}.png`;
  const saved = withDrawing(paint, render, emptyPaintDoc());
  const back = parseDrawing(parseBlocks(serializeBlocks([saved]))[0]);
  check('paint: a type of its own, known to the app, a drawing like the sigil\'s',
    paint.type === PAINT_BLOCK_TYPE && !!resolveBlockType(paint));
  check('paint: picture and document survive the round trip', back.render === render && !!back.doc, back);
  const text = {
    title: () => 'Painting', date: (iso) => iso, number: String, t: (key) => key,
    yes: '', no: '', concealed: () => '', reveal: '', conceal: '',
  };
  check('paint: the export shows the picture', (await renderBlocksForExport(serializeBlocks([saved]), 'pdf', text)).includes(render));
  check('paint: an empty one exports nothing of it', !(await renderBlocksForExport(serializeBlocks([paint]), 'pdf', text)).includes('<img'));
}

console.log('\n5. What is derived from the content sees through the blocks\n');
{
  const chip =
    '<span data-type="internalLink" class="internal-link" data-id="11111111-1111-1111-1111-111111111111" ' +
    'data-target-kind="entry" data-label="A">A</span>';
  const html = serializeBlocks([createTextBlock('<p>ohne</p>'), createTextBlock(`<p>${chip}</p>`)]); // lang-ok
  const links = extractInternalLinks(html);
  check('extractInternalLinks finds chips in wrapped text blocks', links.length === 1 && links[0].targetKind === 'entry', links);
  const taskChip = internalLinkChipHtml({ id: '33333333-3333-3333-3333-333333333333', targetKind: 'task', label: 'T' });
  const taskLinks = extractInternalLinks(serializeBlocks([createTextBlock(`<p>${taskChip}</p>`)]));
  check('a task chip is written and read back as a task', taskChip.includes('data-target-kind="task"') && taskLinks.length === 1 && taskLinks[0].targetKind === 'task', taskLinks);
}

console.log('\n6. Templates: start template, insertion\n');
{
  const tpl = (id, content = '') => ({ id, name: id, icon: '', title: '', content, tags: [], sort_order: 0, created_at: '', updated_at: '', deleted_at: null });
  const own = tpl('own');
  const standard = tpl('standard');
  const all = [standard, own];
  check('start: the category\'s own start template before the default',
    resolveStartTemplate(all, { template_id: 'own' }, 'standard')?.id === 'own');
  check('start: a category without one gets the default',
    resolveStartTemplate(all, { template_id: null }, 'standard')?.id === 'standard');
  check('start: no category gets the default',
    resolveStartTemplate(all, null, 'standard')?.id === 'standard');
  check('start: a start template in the trash (not among the active) falls back to the default',
    resolveStartTemplate(all, { template_id: 'trashed' }, 'standard')?.id === 'standard');
  check('start: neither — none',
    resolveStartTemplate(all, { template_id: null }, null) === null && resolveStartTemplate(all, null, 'gone') === null);

  // Insertion: new IDs, everything else as it is — a loaded sigil arrives loaded, acting on its own new parts.
  const sigilBlock = sigilOf({ drawing: `${'ef'.repeat(32)}.png`, charge: { ...chargeData, revealDate: null } });
  const sigilTpl = tpl('sigil-tpl', serializeBlocks([createTextBlock('<p>Absicht</p>'), sigilBlock]));
  const first = instantiateTemplateBlocks(sigilTpl);
  const second = instantiateTemplateBlocks(sigilTpl);
  check('insertion: no block remembers the template', first.every((b) => !b.attrs['data-template-origin']), first.map((b) => b.attrs));
  check('insertion: new block IDs, different ones the second time too',
    first.every((b, i) => b.id !== parseBlocks(sigilTpl.content)[i].id && b.id !== second[i].id));
  const insertedFx = effectsOn(first, '2029-12-31');
  check('insertion: the copy stays loaded and conceals its own new drawing, which came along',
    insertedFx.concealed.has(sigilPartId(first[1].id, 'drawing')) && !insertedFx.concealed.has(sigilPartId(sigilBlock.id, 'drawing'))
      && drawingImage(sigilPartBlock(first[1], 'drawing')) === `${'ef'.repeat(32)}.png`, insertedFx);
  const existing = sigilOf({ drawing: `${'12'.repeat(32)}.png` });
  check('appended: the entry\'s own sigil stays visible',
    !effectsOn([existing, ...first], '2029-12-31').concealed.has(sigilPartId(existing.id, 'drawing')));
  check('the built-in sigil template\'s block shows all its parts', Object.values(shownSigilParts(createSigilBlock())).every(Boolean));

  // Title and tags when undoing a template.
  const journalStd = { ...sigilTpl, id: 'journal-std', title: 'Tagebuch', tags: ['tag-j'] };

  // Tags are IDs: the same ID is the same tag, there is no other spelling.
  const cleared = fieldsWithoutTemplate({ title: 'Tagebuch', tags: ['eigen', 'tag-j'] }, journalStd);
  check('fields without template: title empty again, its tags gone',
    cleared.title === '' && cleared.tags.join() === 'eigen', cleared);
  const withNew = fieldsWithTemplate(cleared, { title: ' Artikel ', tags: ['eigen', 'neu'] });
  check('fields with template: title only without a custom one, tags without duplicates',
    withNew.title === 'Artikel' && withNew.tags.join() === 'eigen,neu', withNew);
  check('fields with template: a custom title stays',
    fieldsWithTemplate({ title: 'Mein Titel', tags: [] }, { title: 'Artikel', tags: [] }).title === 'Mein Titel');
  check('fields with template: without a custom title that of the template is used',
    fieldsWithTemplate({ title: '  ', tags: [] }, { title: 'Artikel', tags: [] }).title === 'Artikel');

  check('empty: no content', areBlocksEmpty(parseBlocks('')));
  check('empty: only empty paragraphs', areBlocksEmpty(parseBlocks('<p></p><p style="text-align: center"><br></p>')));
  check('not empty: text', !areBlocksEmpty(parseBlocks('<p>x</p>')));
  check('not empty: an image', !areBlocksEmpty(parseBlocks(`<p><img src="${'a'.repeat(64)}.png"></p>`)));
  check('not empty: a field block', !areBlocksEmpty(parseBlocks(serializeBlocks([createFieldsBlock('shorttext')]))));

  const start = templateStart({ ...sigilTpl, title: '  Ritual ', tags: ['a'], tasks: [{ id: 't1', title: 'Candles' }] });
  check('start from template: title trimmed, tags and task titles copied, content inserted',
    start.title === 'Ritual' && start.tasks.join() === 'Candles' && start.tags.join() === 'a' && parseBlocks(start.content).length === 2, start);
  check('start without template: empty, the title too',
    JSON.stringify(templateStart(null)) === JSON.stringify({ title: '', content: '', tags: [], tasks: [], templateId: null }));
  check('merge tags without duplicate IDs', mergeTemplateTags(['a', 'b'], ['a', 'c']).join() === 'a,b,c');

  check('empty blocks', areBlocksEmpty([createTextBlock('<p></p>')]) && !areBlocksEmpty([createTextBlock('<p>x</p>')]));
}

console.log('\nCanvas block\n');
{
  const pic = `${'a'.repeat(64)}.png`;
  const bg = `${'b'.repeat(64)}.webp`;
  const render = `${'c'.repeat(64)}.png`;
  const image = (id, file) => ({ id, type: 'image', x: 10, y: 20, width: 100, height: 50, rotation: 0, opacity: 1, locked: false, hidden: false, z: 0, ref: file, props: { src: file, emoji: '' } });
  const fresh = createCanvasBlock();
  const parsed = parseCanvasBlock(fresh);
  check('a new canvas: empty, every part but "Images" below on, no render',
    fresh.type === CANVAS_BLOCK_TYPE && parsed.scene.elements.length === 0 && !parsed.parts.images
      && parsed.parts.shapes && parsed.parts.drawing && parsed.render === null, parsed);
  const altar = parseCanvasBlock(createCanvasBlock(ALTAR_BLOCK_TYPE));
  check('a new altar: the same canvas, with "Images" below', altar.parts.images && altar.parts.shapes, altar.parts);
  check('an altar without config still has "Images" below',
    parseCanvasBlock({ id: 'a', type: ALTAR_BLOCK_TYPE, html: '', attrs: {} }).parts.images);
  check('"Images" below a new altar or canvas have no tag chosen; the altar type keeps its pictures under "Altar Library", a canvas has no storage',
    altar.stripTag === null && parsed.stripTag === null
      && blockStorageTag(createCanvasBlock(ALTAR_BLOCK_TYPE))?.id === 'altar-library' && blockStorageTag(fresh) === null,
    [altar.stripTag, parsed.stripTag]);
  const allTags = withCanvasStripTag(createCanvasBlock(ALTAR_BLOCK_TYPE), '');
  const otherTag = withCanvasParts(withCanvasStripTag(allTags, 'venus'), { ...altar.parts, shapes: false });
  check('the strip\'s tag is kept: cleared stays cleared, another one survives a change of parts',
    parseCanvasBlock(allTags).stripTag === '' && parseCanvasBlock(otherTag).stripTag === 'venus'
      && !parseCanvasBlock(otherTag).parts.shapes, parseCanvasBlock(otherTag));
  check('a foreign tag value counts as none set',
    parseCanvasBlock({ ...allTags, attrs: { ...allTags.attrs, 'data-block-config': JSON.stringify({ tag: '<x>' }) } }).stripTag === null);

  const scene = { ...parsed.scene, elements: [image('i1', pic), image('i2', pic)], background: { fill: { kind: 'none' }, image: { src: bg, fit: 'cover' }, tint: null } };
  const full = withCanvasScene(fresh, scene, render);
  check('the inner HTML: the render first, then each picture once, then the background',
    full.html === `<img src="${render}" alt="" data-canvas="render"><img src="${pic}" alt="" data-canvas="image"><img src="${bg}" alt="" data-canvas="background">`, full.html);
  const back = parseCanvasBlock(parseBlocks(serializeBlocks([full]))[0]);
  check('scene and render survive the round trip', back.render === render && back.scene.elements.length === 2 && back.scene.elements[0].ref === pic, back);

  const off = parseCanvasBlock(withCanvasParts(full, { ...parsed.parts, drawing: false, images: true })).parts;
  check('parts are kept', off.drawing === false && off.images === true);

  const broken = { ...fresh, attrs: { ...fresh.attrs, [BLOCK_ATTR.data]: '{nope' } };
  check('unreadable data is broken', parseCanvasBlock(broken).broken);
  // Deleting a picture from "Images": a canvas keeps it as part of its scene, a text shows "Image no longer available" instead.
  check('a canvas keeps its picture and its background when they are deleted from "Images"',
    blockKeepsPicture(full, pic) && blockKeepsPicture(full, bg));
  check('a text block does not keep a picture it shows',
    !blockKeepsPicture(createTextBlock(`<p>x</p><img src="${pic}" alt="">`), pic));
  const foreign = { ...fresh, attrs: { ...fresh.attrs, [BLOCK_ATTR.data]: JSON.stringify({ width: 1e9, elements: [{ id: 'x y', type: 'image' }, { id: 'ok', type: 'shape', x: 'a' }] }) } };
  const read = parseCanvasBlock(foreign).scene;
  check('foreign data: sizes bounded, bad ids left out, numbers filled in',
    read.width === 8192 && read.elements.length === 1 && read.elements[0].x === 0, read);

  const exported = await renderBlocksForExport(serializeBlocks([full]), 'pdf', { title: () => 'Canvas' });
  check('the export shows the rendered picture', exported.includes(render) && !exported.includes(`src="${pic}"`), exported);
  // Without a kept picture the app draws one (not here, without a page); Markdown only names it.
  const unrendered = serializeBlocks([withCanvasScene(createCanvasBlock(ALTAR_BLOCK_TYPE), scene, null)]);
  const unrenderedMd = await renderBlocksForExport(unrendered, 'markdown', { title: () => 'Altar' });
  check('an altar without a kept picture: Markdown names it, nothing of its pictures goes out',
    unrenderedMd.includes('alt="Altar" data-export-placeholder="1"') && !unrenderedMd.includes(pic), unrenderedMd);
  check('an altar without a kept picture: no picture drawn without a page',
    (await renderBlocksForExport(unrendered, 'pdf', { title: () => 'Altar' })) === '');
}

console.log('\n7. Blocks as rows (blocks, block_refs)\n');
{
  const pic = `${'1'.repeat(64)}.png`;
  const layerPic = `${'2'.repeat(64)}.png`;
  const render = `${'3'.repeat(64)}.png`;
  const bg = `${'4'.repeat(64)}.jpg`;
  const def = `${'5'.repeat(64)}.webp`;
  const linked = '33333333-3333-3333-3333-333333333333';
  const chip = internalLinkChipHtml({ id: linked, targetKind: 'entry', label: 'Ziel' }); // lang-ok
  const fallback = { label: (e) => e.label, t: yesNo('Yes', 'No') };

  const linkBlock = createFieldsBlock('link');
  const linkModel = parseFields(linkBlock);
  const withLink = serializeFields(linkBlock, { ...linkModel, slots: { [linkModel.elements[0].id]: chip } }, fallback);
  const imageBlock = createFieldsBlock('image');
  const imageModel = parseFields(imageBlock);
  const withImage = serializeFields(imageBlock, { ...imageModel, slots: { [imageModel.elements[0].id]: `<img src="${pic}">` } }, fallback);
  const paint = withDrawing(createPaintBlock(), render, { layers: [{ ...emptyPaintDoc().layers[0], image: layerPic }] });
  const canvasBase = createCanvasBlock();
  const canvas = withCanvasScene(canvasBase, {
    ...parseCanvasBlock(canvasBase).scene,
    elements: [{ id: 'i1', type: 'image', x: 0, y: 0, width: 10, height: 10, rotation: 0, opacity: 1, locked: false, hidden: false, z: 0, ref: pic, props: { src: pic, emoji: '' } }],
    background: { fill: { kind: 'none' }, image: { src: bg, fit: 'cover' }, tint: null },
  }, render);
  const withDefault = {
    ...createFieldsBlock('image'),
    attrs: { [BLOCK_ATTR.config]: JSON.stringify({ elements: [{ id: 'img', kind: 'image', label: 'Bild', defaultValue: def }] }) }, // lang-ok
  };
  const sigilPart = withPart(createSigilBlock(), 'drawing',
    (p) => withDrawing(p, render, { layers: [{ ...emptyPaintDoc().layers[0], id: 'L1', image: layerPic }] }));
  const oddAttrs = {
    id: 'odd', type: 'x.future',
    html: `<p>Neu ${chip}</p>`, // lang-ok
    attrs: { 'data-block-origin': 'abc', [BLOCK_ATTR.hidden]: '0', [BLOCK_ATTR.version]: 'v2', 'data-zz': 'ä"<', [BLOCK_ATTR.title]: '' }, // lang-ok
  };
  const titled = {
    ...createTextBlock(`<h2>Kopf</h2><p>eins<strong>zwei</strong> &amp; ${chip}</p><img src="${pic}">`), // lang-ok
    attrs: { [BLOCK_ATTR.title]: 'Mein Text', [BLOCK_ATTR.hidden]: '1', [BLOCK_ATTR.version]: '3' }, // lang-ok
  };
  const samples = [titled, withLink, withImage, paint, canvas, withDefault, sigilPart, oddAttrs, createTextBlock('<p>x</p>'),
    createSigilBlock()];

  const roundTripsAsRow = (b) => {
    const back = fromBlockRow({ ...toBlockRow(b) });
    // Next to a second block, so that a plain text block is written with its section too.
    const other = { id: 'other', type: 'core.text', html: '', attrs: {} };
    return serializeBlocks([back, other]) === serializeBlocks([b, other]) && back.id === b.id && back.type === b.type;
  };
  check('every kind of block comes back from its row as the same string', samples.every(roundTripsAsRow),
    samples.filter((b) => !roundTripsAsRow(b)).map((b) => b.type));
  const oddRow = toBlockRow(oddAttrs);
  check('values the app does not write that way stay in attrs, the known ones get columns',
    oddRow.hidden === 0 && oddRow.version === null && oddRow.title === '' && JSON.parse(oddRow.attrs)['data-block-hidden'] === '0'
      && JSON.parse(oddRow.attrs)['data-block-v'] === 'v2' && JSON.parse(oddRow.attrs)['data-block-origin'] === 'abc', oddRow);
  const titledRow = toBlockRow(titled);
  check('hidden, title and version have columns of their own',
    titledRow.hidden === 1 && titledRow.title === 'Mein Text' && !('show_title' in titledRow) && titledRow.version === 3 && titledRow.attrs === '{}', titledRow); // lang-ok
  const reordered = { ...titled, attrs: Object.fromEntries(Object.entries(titled.attrs).reverse()) };
  check('the instance attributes are written in one order, however the block holds them',
    serializeBlocks([reordered, oddAttrs]) === serializeBlocks([titled, oddAttrs]));
  const foreignRow = fromBlockRow({ id: 'f', type: 'core.text', html: '', attrs: '{"onclick":"x","data-ok":"1","data-block":"y","data-n":5}' });
  check('a row\'s attrs keep only data-* strings, never the type or the ID', JSON.stringify(foreignRow.attrs) === '{"data-ok":"1"}', foreignRow.attrs);
  check('unreadable attrs JSON loses only itself', Object.keys(fromBlockRow({ id: 'f', type: 'core.text', html: '', attrs: '{nope' }).attrs).length === 0);

  const titledCurrent = { ...titled, attrs: {} };
  check('search text: tags gone, words kept apart by block elements, chips their own word, entities decoded',
    blockSearchText(titledCurrent) === 'Kopf einszwei & Ziel', blockSearchText(titledCurrent)); // lang-ok
  check('search text: a block in a newer format finds nothing', blockSearchText(titled) === '');
  check('search text: a fields block reads as its fallback', blockSearchText(withLink).includes('Ziel'), blockSearchText(withLink)); // lang-ok
  check('search text: a canvas and a drawing have none', blockSearchText(canvas) === '' && blockSearchText(paint) === '');
  check('search text: an unknown type finds nothing — its markup may hold what it conceals', blockSearchText({ id: 'u', type: 'x.y', html: '<p>Fremd</p>', attrs: {} }) === ''); // lang-ok
  check('the row text is the block search text', toBlockRow(titled).text === blockSearchText(titled));

  const withoutVersion = (b) => ({ ...b, attrs: Object.fromEntries(Object.entries(b.attrs).filter(([k]) => k !== 'data-block-v')) });
  const refs = (b) => blockRefs(b).map((r) => `${r.kind}:${r.target === linked ? 'L' : r.target.slice(0, 1)}:${r.role}`).sort().join(' ');
  check('refs: a text block points at its chip and its picture', refs(withoutVersion(titled)) === 'image:1:content link:L:content', refs(withoutVersion(titled)));
  check('refs: the same text block in a newer format (v3) keeps its picture as its own', refs(titled) === 'image:1:default link:L:content', refs(titled));
  check('refs: link and image fields', refs(withLink) === 'link:L:content' && refs(withImage) === 'image:1:content', [refs(withLink), refs(withImage)]);
  check('refs: a drawing has its render and its layers', refs(paint) === 'image:2:layer image:3:render', refs(paint));
  check('refs: a canvas has its pictures, its background and its render', refs(canvas) === 'image:1:content image:3:render image:4:background', refs(canvas));
  check('refs: a prefill is a default', refs(withDefault) === 'image:5:default', refs(withDefault));
  check('refs: a sigil\'s drawing part is a drawing', refs(sigilPart) === 'image:2:layer image:3:render', refs(sigilPart));
  check('refs: an unknown type shows what its markup shows', refs(oddAttrs) === 'link:L:content', refs(oddAttrs));
  check('refs: no duplicates', blockRefs({ ...titled, html: titled.html + titled.html }).length === 2);
  {
    const t0 = performance.now();
    blockRefs({ id: 'x', type: 'core.text', html: '<span'.repeat(200000), attrs: {} });
    const ms = Math.round(performance.now() - t0);
    check('refs: stay fast on a long run of <span without a >', ms < 500, `${ms} ms`);
  }


  const even = evenKeys(5);
  check('positions: evenly spread keys ascend and are valid', even.every((k, i) => isPositionKey(k) && (i === 0 || even[i - 1] < k)), even);
  const many = evenKeys(5000);
  check('positions: thousands still ascend and stay short', many.every((k, i) => i === 0 || many[i - 1] < k) && many.every((k) => k.length <= 3));
  let lo = null;
  let hi = null;
  let ok = true;
  for (let i = 0; i < 200; i++) {
    const k = keyBetween(lo, hi);
    if ((lo !== null && !(lo < k)) || (hi !== null && !(k < hi)) || !isPositionKey(k)) ok = false;
    if (i % 2) lo = k; else hi = k;
  }
  check('positions: there is always a key in between', ok);
  const prev = new Map([['a', 'A'], ['b', 'M'], ['c', 'Z'], ['d', 'k']]);
  const moved = positionsFor(prev, ['a', 'c', 'b', 'd']);
  check('positions: moving one block changes one key', moved.filter((k, i) => k !== prev.get(['a', 'c', 'b', 'd'][i])).length === 1
    && moved.every((k, i) => i === 0 || moved[i - 1] < k), moved);
  const inserted = positionsFor(prev, ['a', 'n', 'b', 'c', 'd']);
  check('positions: inserting one keeps every other key', inserted.filter((k, i) => k !== prev.get(['a', 'n', 'b', 'c', 'd'][i])).length === 1
    && inserted.every((k, i) => i === 0 || inserted[i - 1] < k), inserted);
  const appended = positionsFor(prev, ['a', 'b', 'c', 'd', ...Array.from({ length: 1000 }, (_, i) => `n${i}`)]);
  check('positions: a thousand appended stay short and ascend', appended.every((k, i) => (i === 0 || appended[i - 1] < k) && k.length < 20));

  // The write plan against a database that has nothing saved yet.
  const db = { select: async () => [] };
  const owner = { kind: 'entry', id: 'e1' };
  clearSavedBlocks();
  const stack = [titled, withLink, paint];
  const first = await planBlockWrite(db, owner, stack, 'T1');
  first.commit();
  const upserts = (plan) => plan.statements.filter(([q]) => q.includes('INSERT INTO blocks')).length;
  check('write: a new stack writes every block, with its references',
    upserts(first) === 3 && first.statements.some(([q]) => q.includes('INSERT OR IGNORE INTO block_refs')) && first.content === serializeBlocks(stack));
  const typed = [{ ...titled, html: titled.html + '<p>mehr</p>' }, withLink, paint]; // lang-ok
  const second = await planBlockWrite(db, owner, typed, 'T2');
  check('write: a keystroke writes only its block', upserts(second) === 1 && second.changed === 1
    && second.statements.every(([, v]) => !v.includes(withLink.id) && !v.includes(paint.id)), second.statements.map(([q]) => q.slice(0, 40)));
  second.commit();
  const noop = await planBlockWrite(db, owner, typed, 'T3');
  check('write: nothing changed, nothing written', noop.statements.length === 0 && noop.changed === 0);
  const swapped = await planBlockWrite(db, owner, [typed[0], typed[2], typed[1]], 'T4');
  check('write: a move writes one position', swapped.statements.length === 1 && swapped.statements[0][0].startsWith('UPDATE blocks SET position'), swapped.statements);
  swapped.commit();
  const removed = await planBlockWrite(db, owner, [typed[0], typed[2]], 'T5');
  check('write: a removed block is deleted', removed.statements.length === 1 && removed.statements[0][0].startsWith('DELETE FROM blocks'), removed.statements);
  const ascending = [...first.statements, ...second.statements, ...swapped.statements].every(([q]) => {
    const n = [...q.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
    return n.every((v, i) => i === 0 || v >= n[i - 1] || n.slice(0, i).includes(v));
  });
  check('write: placeholders ascend in every statement', ascending);

  const one = createTextBlock('<p>nur Text</p>'); // lang-ok
  check('a single plain text block keeps the ID it was saved under, though its content carries none',
    blocksOfContent(serializeBlocks([one]), [one.id])[0].id === one.id && blocksOfContent(serializeBlocks([one]), null)[0].id !== one.id);
  check('content of no blocks is empty', contentOf([]) === '');

  // Markup from imports and other devices: crafted tags without a `>`, quotes that never close,
  // a script without its end. Reading them must stay fast — this runs when a vault opens.
  const crafted = ['<script', '<a ', '<a "', '<section data-block="x" a="', '<!--', '<!-- a', "<p a='", '<style>'];
  let slowest = 0;
  for (const piece of crafted) {
    const input = piece.repeat(Math.ceil(400_000 / piece.length)) + '>';
    const started = performance.now();
    parseBlocks(input);
    htmlPlainText(input);
    slowest = Math.max(slowest, performance.now() - started);
  }
  check('crafted markup of 400 KB is read in well under a second', slowest < 1000, `${Math.round(slowest)} ms`);
  const afterUnclosed = parseBlocks('<p title="x <section data-block="core.text" data-block-id="q1">body</section>');
  check('a quote left open before a block does not hide the section of that block', afterUnclosed.some((blk) => blk.id === 'q1'),
    afterUnclosed.map((blk) => blk.id));
  check('plain text: script and style content is dropped, an unclosed script is not',
    htmlPlainText('<p>a</p><script>x()</script><style>p{}</style><p>b</p>') === 'a b'
      && htmlPlainText('<p>a</p><script>x').includes('x'), htmlPlainText('<p>a</p><script>x()</script><style>p{}</style><p>b</p>'));
  check('plain text: a chip inside a word still stands apart, formatting does not',
    htmlPlainText(`ab${chip}cd <b>fe</b>tt`) === 'ab Ziel cd fett', htmlPlainText(`ab${chip}cd <b>fe</b>tt`)); // lang-ok
}

console.log('\n7b. Block interfaces: registry, toolkit, copies, actions, settings, properties\n');

{
  let twice = false;
  try {
    registerBlockType(resolveBlockType(createTextBlock('')));
  } catch {
    twice = true;
  }
  check('a type ID registers once', twice);

  // A type of the test's own, as an extension would register one.
  registerBlockType({
    id: 'test.tagger', origin: 'plugin', icon: resolveBlockType(createTextBlock('')).icon, labelKey: 'x', descriptionKey: 'x',
    group: 'text', dataVersion: 2,
    upgrade: (b, from) => ({ ...b, attrs: { ...b.attrs, 'data-block-data': JSON.stringify({ from }) } }),
    properties: {
      mayContribute: (c) => c.includes('test.tagger'),
      tags: () => ['moon-tag', '<bad>'],
      icon: () => '🌕',
      rows: (_b, ctx) => [{ key: 'day', labelKey: 'x', value: { kind: 'date', iso: ctx.entryDate ?? '' } }],
      overridable: { icon: false },
    },
    listInfo: {
      mayContribute: (c) => c.includes('test.tagger'),
      parts: () => [
        { key: 'both', rank: 0, icon: resolveBlockType(createTextBlock('')).icon, labelKey: 'x', value: { kind: 'text', text: 'b' } },
        { key: 'long', rank: 0, icon: resolveBlockType(createTextBlock('')).icon, labelKey: 'x', value: { kind: 'text', text: 'l' }, forms: ['long'] },
      ],
    },
    settings: [
      { key: 'show', labelKey: 'x', kind: 'toggle', initial: true },
      { key: 'mode', labelKey: 'x', kind: 'select', options: [{ value: 'a', labelKey: 'a' }, { value: 'b', labelKey: 'b' }], initial: 'a' },
    ],
  });
  const tagger = { id: 'tg', type: 'test.tagger', html: '', attrs: {} };

  // A type that conceals another block as a whole, as an extension might: covered in HTML, missing elsewhere.
  registerBlockType({
    id: 'test.veil', origin: 'plugin', icon: resolveBlockType(createTextBlock('')).icon, labelKey: 'x', descriptionKey: 'x',
    group: 'text', dataVersion: 1,
    entryEffect: { mayContribute: (c) => c.includes('test.veil'), read: () => ({ concealed: new Map([['veiled', '2031-01-01']]) }) },
  });
  const veiled = { ...createTextBlock('<p>darunter</p>'), id: 'veiled', attrs: { 'data-block-title': 'Schleier' } }; // lang-ok
  const veilContent = serializeBlocks([{ id: 'vl', type: 'test.veil', html: '', attrs: {} }, veiled, createTextBlock('<p>offen</p>')]);
  const veilPdf = await renderBlocksForExport(veilContent, 'pdf', exportText, { today: '2030-01-01' });
  const veilHtml = await renderBlocksForExport(veilContent, 'html', exportText, { today: '2030-01-01' });
  check('export: a block concealed as a whole is missing in PDF, the rest stays',
    !veilPdf.includes('darunter') && !veilPdf.includes('Schleier') && veilPdf.includes('offen'), veilPdf);
  check('export: a block concealed as a whole is covered in HTML, its title above the cover',
    veilHtml.includes('<h3>Schleier</h3><div class="export-concealed"><p class="export-concealed-cover"><span>C:2031-01-01</span>')
      && veilHtml.includes('<div class="export-concealed-body"><p>darunter</p></div>') && veilHtml.includes('offen'), veilHtml);
  check('a block\'s tags are references of kind tag; a malformed ID is left out',
    JSON.stringify(blockRefs(tagger)) === JSON.stringify([{ kind: 'tag', target: 'moon-tag', role: 'tag' }]), blockRefs(tagger));
  check('the tags of a stack come from its blocks', blockTagsOf([tagger, createTextBlock('<p>x</p>')]).join() === 'moon-tag');

  const up = upgradeBlock(tagger);
  check('an older block is brought up to its type\'s data version',
    up.attrs['data-block-v'] === '2' && JSON.parse(up.attrs['data-block-data']).from === 1, up);
  check('a current block stays as it is', upgradeBlock(up) === up);
  const newer = { ...tagger, attrs: { 'data-block-v': '3' } };
  check('a block from a newer version has no type here and is not touched', resolveBlockType(newer) === undefined && upgradeBlock(newer) === newer);

  const defs = resolveBlockType(tagger).settings;
  const start = readBlockSettings(tagger, defs);
  check('settings start at their start values', start.show === true && start.mode === 'a', start);
  const set = withBlockSetting(withBlockSetting(tagger, defs[0], false), defs[1], 'b');
  const read = readBlockSettings(set, defs);
  check('a setting is stored with the block and read back', read.show === false && read.mode === 'b', set.attrs);
  check('values back at their start are not stored',
    withBlockSetting(withBlockSetting(set, defs[0], true), defs[1], 'a').attrs['data-block-settings'] === undefined);
  check('a stored value that does not fit its description reads as the start value',
    readBlockSettings({ ...tagger, attrs: { 'data-block-settings': '{"show":"yes","mode":"z"}' } }, defs).mode === 'a');
  check('settings travel through a row and the content',
    fromBlockRow(toBlockRow(set)).attrs['data-block-settings'] === set.attrs['data-block-settings']
      && parseBlocks(serializeBlocks([set]))[0].attrs['data-block-settings'] === set.attrs['data-block-settings']);

  const ctx = { entryId: 'e', entryDate: '2026-11-25', entryCreatedAt: '2026-11-25T08:00:00.000Z', today: '2026-11-25' };
  const suggested = blockSuggestions([tagger], ctx);
  const icon = resolveProperty('🔥', suggested.icon, '📓');
  check('a block\'s icon that may not be overridden stands before the user\'s',
    icon?.value === '🌕' && icon.source === 'block' && icon.blockId === 'tg', icon);
  const overridable = { ...suggested.icon, overridable: true };
  check('the user\'s value stands before an overridable block value, that before the category\'s',
    resolveProperty('🔥', overridable, '📓')?.source === 'user' && resolveProperty('', overridable, '📓')?.source === 'block'
      && resolveProperty(null, blockSuggestions([], ctx).icon, '📓')?.source === 'category');
  check('a hidden block suggests nothing', blockSuggestions([{ ...tagger, attrs: { 'data-block-hidden': '1' } }], ctx).icon === null);
  check('a block\'s rows come with its context',
    suggested.rows.length === 1 && suggested.rows[0].value.iso === '2026-11-25' && suggested.rows[0].blockId === 'tg', suggested.rows);
  const taggerSummary = entryBlockSummary({ id: 'tagger-entry', content: serializeBlocks([tagger]), created_at: '2026-11-25T12:00:00Z' });
  check('a part meant for the long form only stays out of the short one',
    taggerSummary.info.short.map((p) => p.key).join() === 'both' && taggerSummary.info.long.map((p) => p.key).join() === 'both,long',
    taggerSummary.info);
  check('the summary carries what the visible blocks suggest', taggerSummary.properties.icon?.value === '🌕', taggerSummary.properties);
}

{
  const empty = createCanvasBlock();
  check('an empty canvas offers nothing to save', blockActionsOf(empty, { reading: false }).length === 0);
  const filled = withCanvasScene(empty, { ...parseCanvasBlock(empty).scene, background: { fill: { kind: 'solid', color: '#000000' }, image: null, tint: null } }, null);
  check('a canvas with something on it offers "Save as picture", while reading too',
    blockActionsOf(filled, { reading: true }).map((a) => a.id).join() === 'savePicture' && blockActionsOf(filled, { reading: false }).length === 1);
  check('a text block has no actions', blockActionsOf(createTextBlock('<p>x</p>'), { reading: false }).length === 0);

  const target = '44444444-4444-4444-4444-444444444444';
  const chip = internalLinkChipHtml({ id: target, targetKind: 'entry', label: 'Ziel' }); // lang-ok
  const content = serializeBlocks([createTextBlock(`<p>${chip}</p>`), createCanvasBlock()]);
  check('linked entries come from the blocks\' references', [...linkedIdsOf(content)].join() === target);

  // Hidden (the eye), a block counts its links only where its type says so; its references stay.
  const hiddenText = { ...createTextBlock(`<p>${chip}</p>`), attrs: { [BLOCK_ATTR.hidden]: '1' } };
  check('a hidden block adds nothing to the linked entries',
    linkedIdsOf(serializeBlocks([hiddenText, createCanvasBlock()])).size === 0, [...linkedIdsOf(serializeBlocks([hiddenText]))]);
  check('a hidden block still reports its links (it only does not count them)',
    blockRefs(hiddenText).some((r) => r.kind === 'link' && r.target === target), blockRefs(hiddenText));
  {
    // The target kind travels with every link: a chip to a task is a link to a task.
    const taskChip = internalLinkChipHtml({ id: target, targetKind: 'task', label: 'Aufgabe' }); // lang-ok
    const refs = blockRefs(createTextBlock(`<p>${chip} ${taskChip}</p>`)).filter((r) => r.kind === 'link');
    check('a link reference carries its target kind (entry / task)',
      refs.length === 2 && refs.some((r) => r.targetKind === 'entry') && refs.some((r) => r.targetKind === 'task'), refs);
    check('blockLinksOf: each target once, with its kind',
      JSON.stringify(blockLinksOf(createTextBlock(`<p>${taskChip} ${taskChip}</p>`))) === JSON.stringify([{ id: target, targetKind: 'task' }]));
    check('blockLinksOf: nothing of a hidden block whose type does not count it', blockLinksOf(hiddenText).length === 0);
  }
  registerBlockType({
    id: 'test.linker', origin: 'plugin', icon: resolveBlockType(createTextBlock('')).icon, labelKey: 'x', descriptionKey: 'x',
    group: 'text', dataVersion: 1, linksWhenHidden: true,
    refs: (b, report) => report.links(b.html),
  });
  const hiddenLinker = { id: 'lk', type: 'test.linker', html: `<p>${chip}</p>`, attrs: { [BLOCK_ATTR.hidden]: '1' } };
  check('a hidden block whose type allows it still counts its links',
    [...linkedIdsOf(serializeBlocks([hiddenLinker]))].join() === target);
  check('the same rule for the link directory', blockLinksOf(hiddenLinker).map((l) => l.id).join() === target);

  // A block this version cannot read counts by what it stores, everywhere alike; hidden, by its registered type.
  const foreign = { id: 'fx', type: 'plugin.unknown', html: `<p>${chip}</p>`, attrs: {} };
  check('a block this version cannot read counts its stored links',
    [...linkedIdsOf(serializeBlocks([foreign]))].join() === target);
  check('hidden and of no registered type, it adds nothing',
    linkedIdsOf(serializeBlocks([{ ...foreign, attrs: { [BLOCK_ATTR.hidden]: '1' } }])).size === 0);
  const newerLinker = { ...hiddenLinker, attrs: { ...hiddenLinker.attrs, 'data-block-v': '2' } };
  check('hidden and too new to read, a type that allows it still counts — as the database does by the stored type',
    !resolveBlockType(newerLinker) && [...linkedIdsOf(serializeBlocks([newerLinker]))].join() === target);

  // The export names a link field's target by its current title, as lists and the panel do.
  {
    const fieldText = { label: (el) => el.label || el.kind, t: yesNo('Ja', 'Nein') }; // lang-ok
    const linkBlock = createFieldsBlock('link');
    const model = parseFields(linkBlock);
    const linkChip = internalLinkChipHtml({ id: target, targetKind: 'entry', label: 'Alter Titel' }); // lang-ok
    const textChip = internalLinkChipHtml({ id: target, targetKind: 'entry', label: 'Im Text & alt' }); // lang-ok
    const linked = serializeBlocks([
      serializeFields(linkBlock, { ...model, slots: { [model.elements[0].id]: linkChip } }, fieldText),
      createTextBlock(`<p>vor ${textChip} nach</p>`),
    ]);
    const titleOf = (l) => (l.id === target && l.targetKind === 'entry' ? 'Neuer <Titel>' : undefined); // lang-ok
    // The export path: the blocks' parts, then the chips named as the app names them (`collectExportDataFor`).
    const renamed = withCurrentLinkTitles(await renderBlocksForExport(linked, 'html', { ...exportText, linkTitle: titleOf }), titleOf);
    check('export: a link field and a chip in a text show their target\'s current title',
      renamed.split('data-label="Neuer &lt;Titel&gt;">Neuer &lt;Titel&gt;</span>').length === 3
        && !renamed.includes('Alter Titel') && !renamed.includes('Im Text') && renamed.includes('<p>vor ') && renamed.includes(' nach</p>'), renamed); // lang-ok
    const goneHtml = await renderBlocksForExport(linked, 'markdown', { ...exportText, linkTitle: () => undefined });
    check('export: a gone target keeps the title stored with the link',
      withCurrentLinkTitles(goneHtml, () => undefined) === goneHtml && goneHtml.includes('Alter Titel'), goneHtml); // lang-ok
    check('a link value names its target by the same lookup',
      linkValueTitle({ id: target, targetKind: 'entry', label: 'Alter Titel' }, titleOf) === 'Neuer <Titel>'); // lang-ok
  }

  const reporter = new RefReporter();
  reporter.image('not-a-picture.txt');
  reporter.icon('🙂');
  reporter.link('', 'entry');
  check('the reporter drops what is no reference', reporter.refs.length === 0, reporter.refs);
}

{
  const empty = createCanvasBlock();
  const none = withCanvasScene(empty, { ...parseCanvasBlock(empty).scene, background: { fill: { kind: 'none' }, image: null, tint: null } }, null);
  check('a canvas whose background draws nothing offers nothing to save', blockActionsOf(none, { reading: true }).length === 0);

  // A canvas from a newer app: its render and background stay what they are, and "Images" leaves it alone.
  const pic = 'b'.repeat(64) + '.png';
  const render = 'c'.repeat(64) + '.png';
  const drawn = withCanvasScene(empty, { ...parseCanvasBlock(empty).scene, elements: [] , background: { fill: { kind: 'none' }, image: { src: pic, fit: 'cover' }, tint: null } }, render);
  const tooNew = { ...drawn, attrs: { ...drawn.attrs, 'data-block-v': '9' } };
  const roles = blockRefs(tooNew).map((r) => `${r.kind}:${r.role}`).sort().join(' ');
  check('a known type in a newer format keeps its pictures as its own, not as shown ones', roles === 'image:default image:default', roles);
  const unknownPic = { id: 'u', type: 'x.y', html: `<img src="${pic}" alt="">`, attrs: {} };
  check('the pictures of an unknown type count as its own, so deleting one for good keeps its file',
    blockRefs(unknownPic).every((r) => r.role === 'default'));

  // One rule for every block this app cannot read (`blockReadState`), with no knowledge of any type.
  const fresh = createCanvasBlock();
  const brokenCanvas = { ...fresh, attrs: { ...fresh.attrs, [BLOCK_ATTR.data]: '{nope' } };
  const states = [fresh, { ...fresh, attrs: { ...fresh.attrs, 'data-block-v': '9' } }, unknownPic, brokenCanvas,
    { ...createFieldsBlock('number'), attrs: { [BLOCK_ATTR.config]: '{kaputt' } }, { ...createPaintBlock(), attrs: { [BLOCK_ATTR.data]: '[' } }].map(blockReadState); // lang-ok
  check('readable, newer (a newer format, an unknown type) and broken (damaged data of canvas, fields, paint)',
    states.join() === 'readable,newer,newer,broken,broken,broken', states);
  check('an unreadable block is asked nothing of its type: no actions, no settings, no effect, no search text',
    resolveBlockType(brokenCanvas) === undefined && blockActionsOf(brokenCanvas, { reading: true }).length === 0
      && blockSearchText(brokenCanvas) === '' && entryEffects([brokenCanvas], { today: '2030-01-01' }).lockEntry === false);
  check('its registered type still names it', registeredBlockType(brokenCanvas)?.id === CANVAS_BLOCK_TYPE);
  const unreadableOut = await renderBlocksForExport(serializeBlocks([unknownPic, brokenCanvas]), 'pdf', exportText);
  check('the export shows the notice of each, never its content',
    unreadableOut === '<p>K:blocks.unreadable.newer</p><p>K:blocks.unreadable.broken</p>', unreadableOut);
}

console.log('\n7c. Interfaces that keep the app free of any one type\n');
{
  const T = (key) => `K:${key}`;
  const target = '44444444-4444-4444-8444-444444444444';
  const otherId = '55555555-5555-4555-8555-555555555555';
  const chipTo = (id) => internalLinkChipHtml({ id, targetKind: 'entry', label: 'Z' });
  const custom = {
    id: 'cf', type: 'core.fields', html: '',
    attrs: { [BLOCK_ATTR.config]: JSON.stringify({ name: 'Buch', icon: '📚', elements: [ // lang-ok
      { id: 'l1', kind: 'link', label: 'Quelle' }, { id: 't1', kind: 'text', label: 'Notiz' }, { id: 'l2', kind: 'link', label: 'Andere' }, // lang-ok
    ] }) },
  };
  const model = parseFields(custom);
  const filled = serializeFields(custom, { ...model, slots: { l1: chipTo(target), t1: `<p>siehe ${chipTo(target)} und ${chipTo(otherId)}</p>`, l2: chipTo(otherId) } }, { label: (e) => e.label, t: yesNo('J', 'N') }); // lang-ok
  const without = parseFields(blockWithoutLink(filled, target, T));
  check('removing a link (11): the link field holding it is emptied, a chip in a text field becomes its word, other links stay',
    !without.slots.l1 && without.slots.l2 === chipTo(otherId) && !without.slots.t1.includes(target) && without.slots.t1.includes(otherId) && without.slots.t1.includes('Z'),
    without.slots);
  check('removing a link a block does not hold gives the same block', blockWithoutLink(filled, '66666666-6666-4666-8666-666666666666', T) === filled);
  check('removing a link from a type without the interface gives the same block', blockWithoutLink(createTextBlock(`<p>${chipTo(target)}</p>`), target, T).html.includes(target));
  check('text editors (15): a text block is one itself, a custom block holds its text fields, a canvas none',
    blockTextEditors(createTextBlock('<p>a</p>')).join() === '' && blockTextEditors(createTextBlock('<p>a</p>')).length === 1
      && blockTextEditors(filled).join() === 't1' && blockTextEditors(createCanvasBlock()).length === 0);
}

console.log('\n7c2. Display: alignment, size, read views (interface 16)\n');
{
  const Icon = resolveBlockType(createTextBlock('')).icon;
  registerBlockType({
    id: 'test.figure', origin: 'plugin', icon: Icon, labelKey: 'x', descriptionKey: 'x', group: 'media', dataVersion: 1,
    settings: [{ key: 'frame', labelKey: 'x', kind: 'toggle', initial: true }],
    display: {
      align: { initial: 'center' },
      size: { initial: 'medium', options: ['small', 'medium', 'large'] },
      views: { options: [{ id: 'full', labelKey: 'v.full' }, { id: 'image', labelKey: 'v.image', icon: Icon }], initial: 'full' },
    },
  });
  const figure = { id: 'fg', type: 'test.figure', html: '', attrs: {} };
  const defs = blockDisplaySettingsOf(figure);
  const [alignDef, sizeDef, viewDef] = defs;
  const frameDef = resolveBlockType(figure).settings[0];
  const start = { align: 'center', size: 'medium', view: 'full' };
  check('a type offering all three gets alignment, size and read view, in that order, as choices under display.* keys',
    defs.map((d) => d.key).join() === [DISPLAY_KEYS.align, DISPLAY_KEYS.size, DISPLAY_KEYS.view].join() && defs.every((d) => d.kind === 'select'),
    defs.map((d) => d.key));
  check('alignment offers left, centre and right as icons; size the sizes the type lists; the views come from the type',
    alignDef.options.map((o) => o.value).join() === 'left,center,right' && alignDef.options.every((o) => o.icon)
      && sizeDef.options.map((o) => o.value).join() === 'small,medium,large'
      && viewDef.options.map((o) => `${o.value}:${o.labelKey}:${!!o.icon}`).join() === 'full:v.full:false,image:v.image:true');
  check('nothing stored: every choice is the type\'s start value', isDeepStrictEqual({ ...blockDisplayOf(figure) }, start), blockDisplayOf(figure));
  const set = withBlockSetting(withBlockSetting(withBlockSetting(figure, alignDef, 'left'), sizeDef, 'large'), viewDef, 'image');
  check('a choice is stored with the block\'s settings and read back',
    isDeepStrictEqual({ ...blockDisplayOf(set) }, { align: 'left', size: 'large', view: 'image' })
      && JSON.parse(set.attrs['data-block-settings'])[DISPLAY_KEYS.align] === 'left', set.attrs);
  const framed = withBlockSetting(set, frameDef, false);
  check('display choices and the type\'s own settings live side by side',
    readBlockSettings(framed, [frameDef]).frame === false && blockDisplayOf(framed).align === 'left');
  check('back at the start values, nothing is stored',
    withBlockSetting(withBlockSetting(withBlockSetting(set, alignDef, 'center'), sizeDef, 'medium'), viewDef, 'full').attrs['data-block-settings'] === undefined);
  const odd = { ...figure, attrs: { 'data-block-settings': JSON.stringify({ [DISPLAY_KEYS.size]: 'wide', [DISPLAY_KEYS.align]: 'middle', [DISPLAY_KEYS.view]: 'gone' }) } };
  check('a stored value the type does not offer is its start value', isDeepStrictEqual({ ...blockDisplayOf(odd) }, start), blockDisplayOf(odd));
  const brokenJson = { ...figure, attrs: { 'data-block-settings': '{kaputt' } }; // lang-ok
  check('unreadable settings: the start values', isDeepStrictEqual({ ...blockDisplayOf(brokenJson) }, start));
  check('a type that offers nothing has no display choices and an empty display',
    blockDisplaySettingsOf(createTextBlock('<p>x</p>')).length === 0 && Object.keys(blockDisplayOf(createTextBlock('<p>x</p>'))).length === 0);
  check('a block this app cannot read offers none', blockDisplaySettingsOf({ ...figure, attrs: { 'data-block-v': '9' } }).length === 0);
  check('one size or one view offers nothing to choose',
    displaySettingDefs({ size: { initial: 'wide', options: ['wide'] }, views: { options: [{ id: 'a', labelKey: 'a' }], initial: 'a' } }).length === 0);
  check('all four sizes where the type names none',
    displaySettingDefs({ size: { initial: 'small' } })[0].options.map((o) => o.value).join() === 'small,medium,large,wide');

  const builtIns = [...new Map(blockTypePresets().map((p) => resolveBlockType(p.create())).filter(Boolean).map((d) => [d.id, d])).values()];
  check('no built-in type\'s own setting uses a display key',
    builtIns.every((d) => (d.settings ?? []).every((s) => !s.key.startsWith(DISPLAY_KEY_PREFIX))), builtIns.map((d) => d.id));
  const locales = ['de', 'en', 'es', 'fr'].map((lang) => JSON.parse(readFileSync(`${root}/src/i18n/locales/${lang}.json`, 'utf8')));
  const textOf = (locale, key) => key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), locale);
  const allDisplay = displaySettingDefs({ align: { initial: 'left' }, size: { initial: 'small' } });
  const keys = [
    ...allDisplay.flatMap((d) => [d.labelKey, ...d.options.map((o) => o.labelKey)]), 'blocks.display.view',
    ...builtIns.flatMap((d) => (d.display?.views?.options ?? []).map((v) => v.labelKey)),
    // A type's own settings, the headings over its cards, their "?" and a choice's options in the settings field.
    ...builtIns.flatMap((d) => (d.settings ?? []).flatMap((s) => [s.labelKey, s.groupLabelKey, s.hintKey, ...(s.options ?? []).map((o) => o.labelKey)].filter(Boolean))),
    // A type's actions: in the menu, and as a row of the settings field — its name and the word on its button.
    ...builtIns.flatMap((d) => (d.actions ?? []).flatMap((a) => [a.labelKey, a.nameKey].filter(Boolean))), 'blocks.canvas.saveButton',
  ];
  const missing = keys.filter((key) => !locales.every((locale) => typeof textOf(locale, key) === 'string'));
  check('the display texts, every built-in read view\'s name, every built-in setting\'s and action\'s texts in the settings field are in all four locales', missing.length === 0, missing);

  // The figures share one display offer (`figureDisplay`).
  const offer = (id) => builtIns.find((d) => d.id === id)?.display;
  const figures = ['core.sigil', 'core.bindrune', 'core.canvas', 'core.altar', 'core.paint'];
  check('every figure offers alignment and all four sizes',
    figures.every((id) => offer(id)?.align && offer(id)?.size && !offer(id).size.options), figures.map((id) => [id, offer(id)]));
  for (const id of ['core.sigil', 'core.bindrune']) {
    check(`${id} offers "the picture alone" beside the whole block, the whole block to start with`,
      offer(id)?.views?.options.map((v) => v.id).join() === 'full,picture' && offer(id).views.initial === 'full', offer(id)?.views);
  }
  check('canvas, altar and paint show only their picture anyway: no read views',
    ['core.canvas', 'core.altar', 'core.paint'].every((id) => !offer(id)?.views));
  const startOf = (id) => `${offer(id)?.align?.initial}/${offer(id)?.size?.initial}`;
  for (const id of ['core.canvas', 'core.altar', 'core.paint']) check(`${id} starts centred and as wide as the text`, startOf(id) === 'center/wide', startOf(id));
  for (const id of ['core.sigil', 'core.bindrune']) check(`${id} starts large at the left`, startOf(id) === 'left/large', startOf(id));
  // A figure read complete takes the column's width, its picture beside its values: alignment and size act on its picture alone.
  for (const id of ['core.sigil', 'core.bindrune']) {
    const meta = builtIns.find((d) => d.id === id);
    const plain = { id: 'f1', type: id, html: '', attrs: {} };
    const viewDef = displaySettingDefs(meta.display).find((d) => d.key === DISPLAY_KEYS.view);
    const sized = { ...plain, attrs: { 'data-block-settings': JSON.stringify({ [DISPLAY_KEYS.size]: 'small', [DISPLAY_KEYS.align]: 'right' }) } };
    const picture = withBlockSetting(sized, viewDef, 'picture');
    check(`${id} complete: wide without alignment on the shell (so it clears like a figure), and only the view offered in its settings field`,
      blockDisplayOf(sized, meta).align === undefined && blockDisplayOf(sized, meta).size === 'wide'
        && blockDisplaySettingsOf(sized, meta).map((d) => d.key).join() === DISPLAY_KEYS.view, blockDisplayOf(sized, meta));
    check(`${id} as its picture alone: alignment and size act and are offered`,
      blockDisplayOf(picture, meta).align === 'right' && blockDisplayOf(picture, meta).size === 'small'
        && blockDisplaySettingsOf(picture, meta).length === 3, blockDisplayOf(picture, meta));
  }
  // The moon phase offers read views only: it stands in the text like a field, neither aligned nor sized.
  const viewsOnly = { 'core.moon': ['short,large', 'short'] };
  for (const [id, [views, initial]] of Object.entries(viewsOnly)) {
    const o = offer(id);
    check(`${id} offers the read views ${views}, starting with ${initial}, and no alignment or size`,
      o?.views?.options.map((v) => v.id).join() === views && o.views.initial === initial && !o.align && !o.size, o);
  }
  check('astrology offers no display: its values stand in the text like fields, one read view', !offer('core.astro'));
  check('the text block and the fields block offer no display: they are text and rows already',
    !offer('core.text') && !offer('core.fields'));
  check('no other built-in type offers a display yet',
    builtIns.filter((d) => d.display).map((d) => d.id).sort().join() === [...figures, ...Object.keys(viewsOnly)].sort().join(), builtIns.filter((d) => d.display).map((d) => d.id));
}

console.log('\n7d. A link field names its target by its current title (#192)\n');
{
  const a = '77777777-7777-4777-8777-777777777777';
  const b = '88888888-8888-4888-8888-888888888888';
  const linkCopy = (id, target, label) => ({
    id, type: 'core.fields',
    html: `<dl><dt>Quelle</dt><dd data-block-slot="el:src">${internalLinkChipHtml({ id: target, targetKind: 'entry', label })}</dd></dl>`, // lang-ok
    // A copy of a custom block: its field is keyed by the element.
    attrs: { 'data-block-config': JSON.stringify({ elements: [{ id: 'src', kind: 'link', label: 'Quelle', uses: { info: true, panel: true, values: true } }], definition: 'd-src' }) }, // lang-ok
  });
  const entryWith = (id, block) => ({ id, content: serializeBlocks([block]), created_at: '2026-01-01T12:00:00Z' });
  const one = entryBlockSummary(entryWith('l1', linkCopy('k1', a, 'Altname'))); // lang-ok
  const value = one.values.find((v) => v.key === 'field:src')?.value;
  check('the link value carries the target and its kind, not only the stored name',
    value?.kind === 'link' && value.id === a && value.targetKind === 'entry' && value.label === 'Altname', value); // lang-ok
  // The live titles after a rename: `a` is now "Zebra", `b` (stored as "Anton") is gone.
  const titles = new Map([[`entry:${a}`, 'Zebra']]);
  const titleOf = (link) => titles.get(`${link.targetKind}:${link.id}`);
  const panelRow = one.properties.rows[0]?.value;
  const infoPart = one.info.long[0]?.value;
  check('after a rename the info line, the panel and the values show the current title',
    linkValueTitle(value, titleOf) === 'Zebra' && linkValueTitle(panelRow, titleOf) === 'Zebra' && linkValueTitle(infoPart, titleOf) === 'Zebra', { panelRow, infoPart });
  const gone = entryBlockSummary(entryWith('l2', linkCopy('k2', b, 'Anton'))).values[0].value;
  check('a target that is gone shows the name stored with the link', linkValueTitle(gone, titleOf) === 'Anton');
  // Stored "Altname" < "Anton" — by the current titles "Anton" (gone, stored) < "Zebra".
  const linkData = (v) => ({ kind: 'link', id: v.id, targetKind: v.targetKind, label: v.label });
  const sorted = [value, gone].map(linkData).sort((x, y) => compareFieldData(x, y, undefined, titleOf)).map((v) => linkValueTitle(v, titleOf));
  check('sorting by the field goes by the current titles', sorted.join() === 'Anton,Zebra', sorted);
  // "Links to" finds an entry by any of its links: several chips in one slot, or several blocks of one key (#370).
  const c = '99999999-9999-4999-8999-999999999999';
  const linksTo = (entry, id) => testCondition(entryBlockValue(entry, 'field:src'), { key: 'field:src', op: 'linksTo', arg: { id, targetKind: 'entry', label: '' } }, '2026-01-01');
  const chip = (id) => internalLinkChipHtml({ id, targetKind: 'entry', label: 'X' }); // lang-ok
  const twoInOne = linkCopy('k3', a, 'A');
  twoInOne.html = twoInOne.html.replace('</dd>', `${chip(b)}</dd>`);
  const multi = entryWith('l3', twoInOne);
  check('a condition on a link field finds the entry by its second link, not only the first',
    linksTo(multi, a) && linksTo(multi, b) && !linksTo(multi, c));
  const twoBlocks = { id: 'l4', content: serializeBlocks([linkCopy('k4', a, 'A'), linkCopy('k5', b, 'B')]), created_at: '2026-01-01T12:00:00Z' };
  check('and by the link of a second field under the same key', linksTo(twoBlocks, a) && linksTo(twoBlocks, b) && !linksTo(twoBlocks, c));
  check('sorting still takes the first link', entryBlockValue(multi, 'field:src')?.id === a);
  {
    // Entries and views imported without their custom block: the copies still carry the link field, and a saved "links to" condition still finds them.
    const listed = [multi, twoBlocks].map((e) => ({ ...e, title: e.id, updated_at: e.created_at, category_id: null, tags: [] }));
    const noDefinition = valueCatalogOf([], listed);
    const section = { filter: { blocks: { mode: 'and', items: [{ key: 'field:src', op: 'linksTo', arg: { id: b, targetKind: 'entry', label: '' } }] } }, sort: { by: 'updated', dir: 'desc' } };
    const found = viewEntries(listed, section, { categories: new Set(), tags: new Set(), values: { offers: noDefinition.offers, today: '2026-06-01' } }).map((e) => e.id).sort().join();
    check('without its custom block in the vault, a saved "links to" condition still finds the entries by their copies',
      noDefinition.offers.get('field:src')?.kind === 'link' && found === 'l3,l4', { found, offer: noDefinition.offers.get('field:src') });
  }
}

console.log('\n7e. Tags a block gives travel by name (#186)\n');
{
  // A test type that gives the tags its data names — no built-in block gives any yet.
  registerBlockType({
    id: 'test.datatags', origin: 'plugin', icon: () => null, labelKey: 'x', descriptionKey: 'x', group: 'fields', dataVersion: 1,
    properties: {
      mayContribute: (content) => content.includes('test.datatags'),
      tags: (block) => { try { return JSON.parse(block.attrs['data-block-data']).tags ?? []; } catch { return []; } },
      overridable: { icon: true },
    },
  });
  const tagger = { id: 'tg', type: 'test.datatags', html: '', attrs: { [BLOCK_ATTR.data]: JSON.stringify({ tags: ['t-file'], note: 't-other' }) } };
  const content = serializeBlocks([createTextBlock('<p>t-file</p>'), tagger]);
  check('a block gives its tags (blockTagsOf)', blockTagsOf(parseBlocks(content)).join() === 't-file');

  // Export: the file names the tags the blocks give, by name; one without a name (gone) stays out.
  const names = new Map([['t-file', 'Ritual']]);
  const carried = manifestBlockTags([content, serializeBlocks([{ ...tagger, id: 'tg2', attrs: { [BLOCK_ATTR.data]: JSON.stringify({ tags: ['t-gone'] }) } }])], (id) => names.get(id));
  check('export: the block tags go along by ID and name, a tag without a name stays out', JSON.stringify(carried) === JSON.stringify([{ id: 't-file', name: 'Ritual' }]), carried);
  const file = {
    format: 'emerald', version: EMERALD_FORMAT_VERSION, kind: 'items', exportedAt: '', links: [], omittedImages: [], blockDefinitions: [], images: [],
    items: [{ kind: 'template', id: 'tp', name: 'T', title: '', createdAt: '', updatedAt: '', icon: '', tags: [], blocks: contentToBlocks(content) }],
    blockTags: [...carried, { id: 'bad id', name: 'x' }, { id: 't-empty', name: '  ' }, { id: 't-file', name: 'twice' }, 'nope'],
  };
  const read = parseManifest(JSON.stringify(file));
  check('the manifest reads the block tags, foreign values dropped, each ID once', JSON.stringify(read.blockTags) === JSON.stringify(carried), read.blockTags);

  // Import: the tag of that name here (`ensureTag` in the app) — the blocks are pointed at it, nothing else that looks like an ID.
  const here = new Map([['t-file', 't-here'], ['t-other', 't-wrong']]);
  const imported = retagContent(blocksToContent(read.items[0].blocks), (id) => here.get(id));
  const back = parseBlocks(imported);
  check('import: the block gives the tag here; another value of the same shape and the text stay',
    blockTagsOf(back).join() === 't-here' && JSON.parse(back[1].attrs[BLOCK_ATTR.data]).note === 't-other' && back[0].html.includes('t-file'), imported);
  check('import: a content whose blocks give no mapped tag stays the same string', retagContent(content, () => undefined) === content);
  check('remapBlock leaves a type without tags alone', remapBlock(createTextBlock('<p>t-file</p>'), { tags: () => 'x' }).html === '<p>t-file</p>');
}

console.log("\n7f. A link field's category filter follows the categories on import (#179)\n");
{
  const filter = (ids) => ({ categoryIds: ids, includeUncategorized: false });
  const linkEl = (ids) => ({ id: 'ln', kind: 'link', label: '', linkCategories: filter(ids) });
  const block = {
    id: 'lf', type: 'core.fields', html: '',
    attrs: {
      [BLOCK_ATTR.config]: JSON.stringify({ elements: [linkEl(['c-file', 'dreams']), { id: 'tx', kind: 'shorttext', label: 'c-other' }] }),
      // A value the block holds that equals a category its filter names: no setting, so it stays.
      [BLOCK_ATTR.data]: JSON.stringify({ tx: 'c-file' }),
    },
  };
  const content = serializeBlocks([createTextBlock('<p>c-file</p>'), block]);
  check('the link field reports its filter as categories, not kept in block_refs',
    blockCategoriesOf(parseBlocks(content)).join() === 'c-file,dreams'
      && blockRefs(block).filter((r) => r.kind === 'category').every((r) => r.role === 'filter'), blockRefs(block));

  // Export: the file names them like an entry's category; reading drops foreign values and repeats.
  const named = [{ id: 'c-file', name: 'Plants', icon: '🌿', builtin: false }, { id: 'dreams', name: 'Dreams', icon: '🌙', builtin: false }];
  const file = {
    format: 'emerald', version: EMERALD_FORMAT_VERSION, kind: 'items', exportedAt: '', links: [], omittedImages: [], blockDefinitions: [], images: [], blockTags: [],
    items: [{ kind: 'template', id: 'tp', name: 'T', title: '', createdAt: '', updatedAt: '', icon: '', tags: [], blocks: contentToBlocks(content) }],
    blockCategories: [...named, { id: 'bad id', name: 'x' }, { id: 'c-empty', name: ' ' }, { id: 'c-file', name: 'twice' }, 'nope'],
  };
  const read = parseManifest(JSON.stringify(file));
  check('the manifest reads the categories the blocks name, foreign values dropped, each ID once',
    JSON.stringify(read.blockCategories) === JSON.stringify(named), read.blockCategories);
  const rows = categoryRowsOf(read.items, (icon) => icon, read.blockCategories);
  check('they become category rows for the import beside the entries\' own', rows.map((r) => `${r.id}:${r.name}`).join() === 'c-file:Plants,dreams:Dreams', rows);
  check('a manifest without them reads as none', parseManifest(JSON.stringify({ ...file, blockCategories: undefined })).blockCategories.length === 0);

  // Import: the filter points at the categories here; a label equal to an ID the blocks do not name, and the text, stay.
  const here = new Map([['c-file', 'c-here'], ['c-other', 'c-wrong']]);
  const imported = remapContentRefs(blocksToContent(read.items[0].blocks), { categories: (id) => here.get(id) });
  const back = parseBlocks(imported);
  const model = parseFields(back[1]);
  check('import: the copy\'s filter points at the category here, an unmapped one stays, a held value equal to the ID stays',
    JSON.stringify(model.elements[0].linkCategories) === JSON.stringify(filter(['c-here', 'dreams']))
      && model.elements[1].label === 'c-other' && back[0].html.includes('c-file')
      && JSON.parse(back[1].attrs[BLOCK_ATTR.data]).tx === 'c-file', { elements: model.elements, data: back[1].attrs[BLOCK_ATTR.data] });
  check('import: a content whose blocks name no mapped category stays the same string', remapContentRefs(content, { categories: () => undefined }) === content);

  // A custom block's definition: the same, in its elements' JSON.
  const elements = JSON.stringify([linkEl(['c-file']), { id: 'tx', kind: 'shorttext', label: 'c-other', defaultValue: 'c-file' }]);
  check('a definition reports the categories its elements name', definitionCategoryRefs(parseDefinitionElements(elements)).join() === 'c-file');
  const remapped = JSON.parse(remapDefinitionCategories(elements, (id) => here.get(id)));
  check("import: the definition's filter points at the category here, the label and a prefill equal to the ID stay",
    JSON.stringify(remapped[0].linkCategories) === JSON.stringify(filter(['c-here'])) && remapped[1].label === 'c-other'
      && remapped[1].defaultValue === 'c-file', remapped);
  check('import: a definition without a filter comes back as it was', remapDefinitionCategories('[]', () => 'x') === '[]');
}

console.log('\n8. .emerald manifest (lib/emerald/manifest.ts)\n');
{
  const idA = '11111111-1111-4111-8111-111111111111';
  const idB = '22222222-2222-4222-8222-222222222222';
  const newA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const newB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const outside = '33333333-3333-4333-8333-333333333333';
  const pic = `${'ab'.repeat(32)}.png`;
  const kept = `${'cd'.repeat(32)}.jpg`;
  const chipTo = (id, label) => internalLinkChipHtml({ id, targetKind: 'entry', label });

  // Two entries of one file that link to each other, plus a link outside and pictures.
  const contentA = serializeBlocks([
    { ...createTextBlock(`<p>see ${chipTo(idB, 'B')} and ${chipTo(outside, 'Elsewhere')}</p><img src="${pic}">`), id: 'blk-a' },
  ]);
  const fields = createFieldsBlock('shorttext');
  const contentB = serializeBlocks([
    { ...createTextBlock(`<p>back to ${chipTo(idA, 'A')}</p><img src="${kept}">`), id: 'blk-b' },
    { ...fields, attrs: { ...fields.attrs, [BLOCK_ATTR.data]: JSON.stringify({ slots: { l: `link:${idA}` } }) } },
  ]);
  const manifest = {
    format: 'emerald', version: EMERALD_FORMAT_VERSION, kind: 'items', exportedAt: '2026-11-14T00:00:00.000Z',
    items: [
      { kind: 'entry', id: idA, title: 'A', number: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '', icon: '🌙',
        category: { id: 'c-ritual', name: 'Ritual', icon: '🕯️', builtin: false }, tags: ['x'], blocks: contentToBlocks(contentA) },
      { kind: 'entry', id: idB, title: 'B', number: 2, createdAt: '', updatedAt: '', icon: '', category: null, tags: [],
        blocks: contentToBlocks(contentB) },
      { kind: 'template', id: 'tpl', name: 'T', title: 'New', createdAt: '', updatedAt: '', icon: '📄', tags: [], blocks: [],
        tasks: [{ title: ' Candles ' }, { title: '' }, 'x', { title: 'Note', due: 'later' }] },
    ],
    links: [{ id: outside, kind: 'entry', title: 'Elsewhere' }],
    omittedImages: [pic],
    blockDefinitions: [{ id: 'def-1', name: 'Plant' }, { id: '../x' }, 'x'],
  };
  const parsed = parseManifest(JSON.stringify(manifest));
  check('a manifest round-trips through JSON', typeof parsed === 'object' && parsed.items.length === 3 && parsed.links.length === 1, parsed);
  check('a category goes with its ID; a custom block only with a harmless one',
    parsed.items[0].category?.id === 'c-ritual' && parsed.blockDefinitions.map((d) => d.id).join() === 'def-1', parsed.blockDefinitions);
  const withTasks = (tasks) => parseManifest(JSON.stringify({ ...manifest, items: [{ ...manifest.items[2], tasks }] }));
  check('a template\'s tasks come by title, in order; a file without them reads as none',
    JSON.stringify(parsed.items[2].tasks) === JSON.stringify([{ title: 'Candles' }, { title: 'Note' }])
      && withTasks(undefined).items[0].tasks.length === 0, parsed.items[2].tasks);
  const many = (n) => Array.from({ length: n }, () => ({ title: 'a' }));
  check('a file with more tasks than allowed is refused',
    withTasks(many(10_000)).items?.[0].tasks.length === 10_000 && withTasks(many(10_001)) === 'tooLarge');
  check('block rows give back the content byte for byte',
    blocksToContent(parsed.items[0].blocks) === contentA && blocksToContent(parsed.items[1].blocks) === contentB,
    blocksToContent(parsed.items[1].blocks));

  const idMap = new Map([[idA, newA], [idB, newB]]);
  const importedA = relinkWithinFile(blocksToContent(parsed.items[0].blocks), idMap);
  const importedB = relinkWithinFile(blocksToContent(parsed.items[1].blocks), idMap);
  const targets = (html) => extractInternalLinks(html).map((l) => l.id);
  check('two entries of one file stay linked to each other (chips)',
    targets(importedA).includes(newB) && targets(importedB).includes(newA) && !importedA.includes(idB) && !importedB.includes(idA),
    { a: targets(importedA), b: targets(importedB) });
  check('a field block’s link slot follows too', importedB.includes(`link:${newA}`), importedB);
  check('a link outside the file is left for the title lookup', targets(importedA).includes(outside));

  const placeholder = `${'ef'.repeat(32)}.png`;
  const stored = `${'01'.repeat(32)}.jpg`;
  const byStem = new Map([[storedNameStem(pic), placeholder], [storedNameStem(kept), stored]]);
  const renamedA = renameStoredFiles(importedA, byStem);
  const renamedB = renameStoredFiles(importedB, byStem);
  check('a left-out picture becomes the placeholder', renamedA.includes(placeholder) && !renamedA.includes(pic), renamedA);
  check('a picture of the file gets its new name', renamedB.includes(stored) && !renamedB.includes(kept), renamedB);
  check('a picture compressed to another type is found by its hash',
    renameStoredFiles(`<img src="${'ab'.repeat(32)}.webp">`, byStem).includes(placeholder));

  check('the gentlest picture setting wins', gentlestImageMode('placeholder', 'none') === 'none'
    && gentlestImageMode('strong', 'balanced') === 'balanced');

  {
    // A concealed sigil travels whole in .emerald (.vault.emerald copies the rows as they are): it arrives concealed.
    const concealedContent = serializeBlocks([createTextBlock('<p>Notiz</p>'), sigilOf({ calc: calcData, drawing: drawnFile, charge: chargeData })]);
    const sigilFile = parseManifest(JSON.stringify({ ...manifest, items: [{ ...manifest.items[0], blocks: contentToBlocks(concealedContent) }] }));
    const arrived = relinkWithinFile(blocksToContent(sigilFile.items[0].blocks), idMap);
    const arrivedFx = entryEffects(parseBlocks(arrived), { today: '2029-12-31' });
    check('.emerald: a concealed sigil goes along whole, byte for byte, and arrives concealed and locked',
      arrived === concealedContent && arrived.includes('Ich &lt;b&gt;bin') && arrived.includes(drawnFile)
        && arrivedFx.lockEntry && arrivedFx.concealed.size === 2, arrived);
  }

  check('an older manifest is named as such', parseManifest(JSON.stringify({ ...manifest, version: 6 })) === 'oldVersion');
  check('a newer manifest is named as such', parseManifest(JSON.stringify({ ...manifest, version: EMERALD_FORMAT_VERSION + 1 })) === 'newVersion');
  check('a vault file is no file of entries', parseManifest(JSON.stringify({ ...manifest, kind: 'vault' })) === 'unsupported');
  check('no JSON, another format or no item is refused',
    parseManifest('nope') === 'unsupported' && parseManifest('{"format":"x","version":7}') === 'unsupported'
      && parseManifest(JSON.stringify({ ...manifest, items: [] })) === 'unsupported');
  const hostile = parseManifest(JSON.stringify({ ...manifest, items: [
    { kind: 'entry', id: idA, title: 7, tags: ['ok', 3, null], category: { name: 5 }, blocks: [{ id: 'b', type: 'core.text', html: '<p>x</p>', hidden: 'yes', version: -1 }, { type: 'core.text' }, 'x'] },
    { kind: 'script', id: 'x' },
    null,
  ] }));
  check('more items than the limit are refused as too large',
    parseManifest(JSON.stringify({ ...manifest, items: Array.from({ length: 1001 }, () => manifest.items[2]) })) === 'tooLarge');
  check('more picture details than the limit are refused as too large',
    parseManifest(JSON.stringify({ ...manifest, images: Array.from({ length: 50_001 }, () => ({ file: pic })) })) === 'tooLarge');
  const details = parseManifest(JSON.stringify({ ...manifest, images: [
    { file: pic, name: '  Moon ', note: 7, tags: [' a ', 'a', '', 5, 'x'.repeat(101), ...Array.from({ length: 200 }, (_, i) => `t${i}`)] },
    { file: '../evil.png', name: 'x' },
    'x',
    null,
  ] }));
  check('picture details from a foreign file: a stored name only, the name trimmed, tags bounded and once each',
    typeof details === 'object' && details.images.length === 1 && details.images[0].name === 'Moon' && details.images[0].note === ''
      && details.images[0].tags.length === 100 && details.images[0].tags[0] === 'a' && !details.images[0].tags.some((t) => t.length > 100),
    typeof details === 'object' ? details.images : details);
  check('a file without picture details reads as none', typeof parseManifest(JSON.stringify(manifest)) === 'object'
    && parseManifest(JSON.stringify(manifest)).images.length === 0);
  const shortId = parseManifest(JSON.stringify({ ...manifest, items: [{ ...manifest.items[0], id: 'e' }, manifest.items[2]] }));
  const twice = parseManifest(JSON.stringify({ ...manifest, items: [manifest.items[0], { ...manifest.items[1], id: idA }] }));
  check('an item ID that appears twice is taken once', typeof twice === 'object' && twice.items.length === 1, twice);
  check('an entry whose ID is no UUID is dropped', typeof shortId === 'object' && shortId.items.length === 1 && shortId.items[0].kind === 'template', shortId);
  check('re-linking replaces whole IDs only, in one pass',
    relinkWithinFile(`x${idA}y ${idA.slice(0, 8)}`, idMap) === `x${newA}y ${idA.slice(0, 8)}`);
  // A copy an older merge import made carries its ID with an 8-character prefix.
  const mergedId = `mf3k2x9q-${idB}`;
  const merged = parseManifest(JSON.stringify({ ...manifest, items: [{ ...manifest.items[0], id: mergedId }] }));
  check('an entry copied by an older merge (prefixed ID) is read', typeof merged === 'object' && merged.items[0]?.id === mergedId, merged);
  const mergedMap = new Map([[mergedId, newB], [idA, newA]]);
  check('a prefixed ID is re-linked whole',
    relinkWithinFile(`a ${mergedId} b data-id="${mergedId}"`, mergedMap) === `a ${newB} b data-id="${newB}"`);
  check('a link to an older merge copy outside the file keeps its ID, even when its original is in the file',
    relinkWithinFile(`data-id="abcdefgh-${idA}" link:${idA}`, mergedMap) === `data-id="abcdefgh-${idA}" link:${newA}`);
  check('a prefix is not cut out of a longer run of characters',
    relinkWithinFile(`xabcdefgh-${idA}`, mergedMap) === `xabcdefgh-${newA}`);
  check('foreign values of the wrong type are dropped, not trusted',
    typeof hostile === 'object' && hostile.items.length === 1 && hostile.items[0].title === ''
      && hostile.items[0].tags.join() === 'ok' && hostile.items[0].category === null
      && hostile.items[0].blocks.length === 1 && hostile.items[0].blocks[0].hidden === 0 && hostile.items[0].blocks[0].version === null,
    hostile);
}

console.log('\n9. Moon phase block (lib/blocks/moon.ts, kinds/moon.ts)\n');
{
  check('the phase of a day, taken at its noon',
    moonPhaseOfDay('2025-01-14') === 'full' && moonPhaseOfDay('2025-01-29') === 'new',
    [moonPhaseOfDay('2025-01-14'), moonPhaseOfDay('2025-01-29')]);
  check('no phase outside an entry or for a malformed day', moonPhaseOfDay(null) === null && moonPhaseOfDay('2025-1-3') === null);
  const [moon, text] = moonBlockSet();
  check('the template set: a moon phase, then text', moon.type === MOON_BLOCK_TYPE && text.type === 'core.text');
  check('the block stores nothing', moon.html === '' && Object.keys(moon.attrs).length === 0);
  const content = serializeBlocks([moon, createTextBlock('<p>Traum</p>')]);
  check('it survives the content and a row', parseBlocks(content)[0]?.type === MOON_BLOCK_TYPE
    && fromBlockRow(toBlockRow(moon)).type === MOON_BLOCK_TYPE);
  const entry = { id: 'moon-e', content, created_at: new Date(2025, 0, 14, 22, 30).toISOString() };
  const summary = entryBlockSummary(entry, '2026-11-25');
  check('it suggests the symbol of the entry\'s day as an overridable icon',
    summary.properties.icon?.value === '🌕' && summary.properties.icon.overridable === true, summary.properties.icon);
  check('the user\'s own icon comes first', resolveProperty('🔥', summary.properties.icon, '📓')?.value === '🔥');
  check('one row for the panel, worded as symbol and name',
    summary.properties.rows.length === 1 && summary.properties.rows[0].value.key === 'moonPhase.full'
      && summary.properties.rows[0].value.symbol === '🌕', summary.properties.rows);
  check('both info lines carry it: short as symbol and name without the block icon, long with its label',
    summary.info.long.length === 1 && summary.info.long[0].icon !== undefined
      && summary.info.short.length === 1 && summary.info.short[0].icon === undefined
      && summary.info.short[0].value.symbol === '🌕', summary.info);
  check('a value to filter by: the phase as a choice', entryBlockValue(entry, 'moon.phase')?.option === 'full');
  const later = entryBlockSummary({ ...entry, created_at: new Date(2025, 0, 29, 9).toISOString() }, '2026-11-25');
  check('another creation day, another phase — the summary follows the date', later.properties.icon?.value === '🌑', later.properties.icon);
  const hidden = { ...moon, attrs: { 'data-block-hidden': '1' } };
  check('hidden, it suggests no icon', entryBlockSummary({ ...entry, id: 'moon-h', content: serializeBlocks([hidden]) }, '2026-11-25').properties.icon === null);
  const out = await renderBlocksForExport(content, 'pdf', exportText, { today: '2026-11-25', createdAt: entry.created_at });
  check('the export shows it as a row', out.includes('🌕 K:moonPhase.full'), out);
  check('the export outside an entry leaves it out', !(await renderBlocksForExport(content, 'pdf', exportText, { today: '2026-11-25' })).includes('moonPhase'));
  const template = { entryId: null, entryDate: null, entryCreatedAt: null, today: '2026-11-25' };
  const iconOf = (block, ctx) => resolveBlockType(block)?.properties?.icon?.(block, ctx);
  check('a template\'s block shows no phase', iconOf(moon, template) === null);

  // Where it shows: two switches, by default only in the properties; a type without them always in the text and the properties.
  check('a new moon phase shows only in the properties', isOutOfText(moon) && showsInProperties(moon));
  const both = withBlockSetting(moon, IN_TEXT_SETTING, true);
  check('switched into the text, it shows in both', !isOutOfText(both) && showsInProperties(both) && both.attrs['data-block-settings'] !== undefined);
  check('switched back, nothing is stored', withBlockSetting(both, IN_TEXT_SETTING, false).attrs['data-block-settings'] === undefined);
  const textOnly = withBlockSetting(both, IN_PROPERTIES_SETTING, false);
  check('only in the text: no row in the properties', !isOutOfText(textOnly) && !showsInProperties(textOnly));
  const nowhere = withBlockSetting(moon, IN_PROPERTIES_SETTING, false);
  check('both off is allowed: it shows nowhere', isOutOfText(nowhere) && !showsInProperties(nowhere));
  const nowhereEntry = { id: 'moon-n', content: serializeBlocks([nowhere]), created_at: new Date(2025, 0, 14, 22, 30).toISOString() };
  check('switched out of the properties, it adds no row there', entryBlockSummary(nowhereEntry, '2026-11-25').properties.rows.length === 0);
  check('a type without the switches is in the text and the properties', !isOutOfText(createTextBlock('<p>x</p>')) && showsInProperties(createTextBlock('<p>x</p>')));

  // An own moment: the phase at that date and time, kept in the block's data.
  const own = withBlockSetting(moon, MOMENT_SETTING, 'custom');
  check('with an own moment not filled in, no phase', iconOf(own, template) === null && iconOf(own, blockContext(entry)) === null);
  const dated = withStoredMoment(own, '2025-01-29T13:30');
  check('the own moment\'s phase, in an entry of another day and in a template',
    iconOf(dated, blockContext(entry)) === '🌑' && iconOf(dated, template) === '🌑');
  check('the moment is taken with its hour', moonPhaseAt(new Date(2025, 0, 29, 13, 30)) === 'new');
  const reread = parseBlocks(serializeBlocks([dated]))[0];
  check('the own moment survives the content and a row',
    storedMoment(reread) === '2025-01-29T13:30' && storedMoment(fromBlockRow(toBlockRow(dated))) === '2025-01-29T13:30'
      && readBlockSettings(reread, [MOMENT_SETTING]).moment === 'custom');
  check('a malformed moment is no moment', storedMoment(withStoredMoment(own, '2025-02-30T10:00')) === null
    && storedMoment({ ...own, attrs: { ...own.attrs, 'data-block-data': '{"moment":"tomorrow"}' } }) === null);
  check('a year below 100, as typed digit by digit, is still a moment', storedMoment(withStoredMoment(own, '0020-01-29T13:30')) === '0020-01-29T13:30');
  check('cleared, the moment is gone', storedMoment(withStoredMoment(dated, null)) === null);
  check('back on the entry\'s creation, the entry\'s day counts again',
    iconOf(withBlockSetting(dated, MOMENT_SETTING, 'created'), blockContext(entry)) === '🌕');
  check('unreadable data makes the block unreadable', blockReadState({ ...own, attrs: { 'data-block-data': '{' } }) === 'broken');
  const ownOut = await renderBlocksForExport(serializeBlocks([dated]), 'pdf', exportText, { today: '2026-11-25', createdAt: entry.created_at });
  check('the export follows the own moment', ownOut.includes('🌑 K:moonPhase.new'), ownOut);
}

console.log('\n10. Astrology block (lib/astro.ts, lib/blocks/astro.ts, kinds/astro.ts)\n');
{
  // Geocentric apparent ecliptic longitudes of date from JPL Horizons (observer 500@399, quantity 31).
  const EPHEMERIS = [
    ['2000-01-01T12:00:00Z', { sun: 280.369, moon: 223.324, mercury: 271.889, venus: 241.566, mars: 327.963, jupiter: 25.253, saturn: 40.396, uranus: 314.809, neptune: 303.193, pluto: 251.455 }],
    ['2020-12-20T18:00:00Z', { sun: 269.319, moon: 345.430, mercury: 269.662, venus: 246.334, mars: 22.835, jupiter: 300.263, saturn: 300.377, uranus: 36.980, neptune: 348.299, pluto: 293.830 }],
    ['2022-12-08T00:00:00Z', { sun: 255.855, moon: 73.928, mercury: 271.605, venus: 267.287, mars: 76.187, jupiter: 359.139, saturn: 320.328, uranus: 45.793, neptune: 352.650, pluto: 296.957 }],
    ['2024-04-12T00:00:00Z', { sun: 22.578, moon: 66.444, mercury: 22.509, venus: 8.441, mars: 345.566, jupiter: 49.766, saturn: 344.800, uranus: 51.339, neptune: 358.305, pluto: 302.002 }],
    ['2025-05-25T00:00:00Z', { sun: 64.051, moon: 33.972, mercury: 57.770, venus: 18.388, mars: 137.375, jupiter: 86.444, saturn: 359.989, uranus: 57.705, neptune: 1.728, pluto: 303.724 }],
    ['2025-08-15T00:00:00Z', { sun: 142.439, moon: 36.303, mercury: 125.045, venus: 107.323, mars: 185.029, jupiter: 104.624, saturn: 1.060, uranus: 61.256, neptune: 1.746, pluto: 302.114 }],
  ];
  const offBy = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  for (const [iso, bodies] of EPHEMERIS) {
    const misses = Object.entries(bodies)
      .map(([body, lon]) => [body, offBy(bodyPosition(body, new Date(iso)).longitude, lon)])
      // Sun and moon within 3 arcminutes, the planets within 0.1°.
      .filter(([body, off]) => off > (body === 'sun' || body === 'moon' ? 0.05 : 0.1));
    check(`the positions on ${iso.slice(0, 10)} agree with the ephemeris`, misses.length === 0, misses);
  }
  // Retrograde by the known stations: Mercury 1–25 Apr 2024, Mars 30 Oct 2022 – 12 Jan 2023,
  // Saturn from 13 Jul 2025 and until 12 Jan 2000, Neptune from 4 Jul 2025, Pluto from 4 May 2025.
  const retro = (body, iso) => bodyPosition(body, new Date(iso)).retrograde;
  check('retrograde while the planet moves backwards',
    retro('mercury', '2024-04-12T00:00:00Z') && retro('mars', '2022-12-08T00:00:00Z') && retro('saturn', '2025-08-15T00:00:00Z')
      && retro('neptune', '2025-08-15T00:00:00Z') && retro('pluto', '2025-05-25T00:00:00Z') && retro('saturn', '2000-01-01T12:00:00Z'));
  check('direct otherwise',
    !retro('mercury', '2024-05-15T00:00:00Z') && !retro('jupiter', '2022-12-08T00:00:00Z') && !retro('uranus', '2025-08-15T00:00:00Z')
      && !retro('mars', '2024-04-12T00:00:00Z') && !retro('pluto', '2024-04-12T00:00:00Z'));
  check('never for the sun and the moon', !retro('sun', '2025-08-15T00:00:00Z') && !retro('moon', '2025-08-15T00:00:00Z'));
  const sun = bodyPosition('sun', new Date('2000-01-01T12:00:00Z'));
  const moonAt = bodyPosition('moon', new Date('2000-01-01T12:00:00Z'));
  check('sign and degree: sun 10° Capricorn, moon 13° Scorpio on 1 Jan 2000',
    sun.sign === 'capricorn' && sun.degree === 10 && moonAt.sign === 'scorpio' && moonAt.degree === 13, [sun, moonAt]);
  check('the sun enters Capricorn at the solstice (21 Dec 2024, 09:20 UT)',
    bodyPosition('sun', new Date('2024-12-21T08:30:00Z')).sign === 'sagittarius' && bodyPosition('sun', new Date('2024-12-21T10:15:00Z')).sign === 'capricorn');
  check('a longitude\'s sign, around the circle', zodiacOf(0).sign === 'aries' && zodiacOf(359.99).sign === 'pisces'
    && zodiacOf(-1).sign === 'pisces' && zodiacOf(30).sign === 'taurus' && zodiacOf(45.7).degree === 15);
  // 1 Jan 2000 was a Saturday, 2 Jan a Sunday, 4 Jan a Tuesday — in the system's time zone.
  check('the weekday\'s planet', weekdayPlanet(new Date(2000, 0, 1, 12)) === 'saturn' && weekdayPlanet(new Date(2000, 0, 2, 12)) === 'sun'
    && weekdayPlanet(new Date(2000, 0, 4, 12)) === 'mars');

  const astro = createAstroBlock();
  check('the block stores nothing to start with', astro.type === ASTRO_BLOCK_TYPE && astro.html === '' && Object.keys(astro.attrs).length === 0);
  check('it is offered in "Add block"', blockTypePresets().some((p) => p.id === 'astro'));
  const created = new Date(2000, 0, 1, 12).toISOString();
  const entry = { id: 'astro-e', content: serializeBlocks([astro]), created_at: created };
  const ctx = blockContext(entry);
  const at = new Date(created);
  const rows = astroRows(astro, ctx);
  check('the seven classical bodies and the weekday to start with, in order',
    rows?.map((r) => r.key).join() === 'sun,moon,mercury,venus,mars,jupiter,saturn,weekday', rows?.map((r) => r.key));
  const settingOf = (key) => ASTRO_SETTINGS.find((d) => d.key === key);
  check('Uranus, Neptune and Pluto start switched off',
    ['uranus', 'neptune', 'pluto'].every((k) => settingOf(k)?.initial === false) && settingOf('weekday')?.initial === true);
  check('each body\'s switch carries the body\'s symbol, the weekday its label',
    ASTRO_SETTINGS.filter((d) => d.kind === 'toggle' && d.key !== 'weekday').every((d) => typeof d.symbol === 'string' && d.symbol.length > 0)
      && settingOf('weekday')?.symbol === undefined && settingOf('sun')?.symbol === '☉' && settingOf('pluto')?.symbol === '♇');
  const sunRow = rows?.find((r) => r.key === 'sun');
  check('a line: symbol, degree and sign',
    sunRow?.value.symbol === '☉' && sunRow.value.params?.degree === String(bodyPosition('sun', at).degree)
      && sunRow.value.params?.sign?.key === `symbols.zodiac.${bodyPosition('sun', at).sign}`, sunRow);
  check('a retrograde planet is marked', rows?.find((r) => r.key === 'saturn')?.value.key === 'blocks.types.astro.positionRetrograde'
    && rows?.find((r) => r.key === 'jupiter')?.value.key === 'blocks.types.astro.position');
  const weekday = rows?.find((r) => r.key === 'weekday');
  check('the weekday\'s line names day and planet',
    weekday?.value.symbol === '♄' && weekday.value.params?.weekday === 'Saturday'
      && weekday.value.params?.planet?.key === 'symbols.planets.saturn', weekday);
  let switched = withBlockSetting(astro, settingOf('pluto'), true);
  switched = withBlockSetting(switched, settingOf('sun'), false);
  switched = withBlockSetting(switched, settingOf('weekday'), false);
  check('the switches show and hide lines',
    astroRows(switched, ctx)?.map((r) => r.key).join() === 'moon,mercury,venus,mars,jupiter,saturn,pluto');
  const none = ASTRO_SETTINGS.filter((d) => d.kind === 'toggle').reduce((b, d) => withBlockSetting(b, d, false), astro);
  check('all switched off: no lines', astroRows(none, ctx)?.length === 0);
  check('no moment in a template', astroRows(astro, { entryCreatedAt: null }) === null);

  const summary = entryBlockSummary(entry, '2026-11-25');
  const sunSign = `symbols.zodiac.${bodyPosition('sun', at).sign}`;
  const moonSign = `symbols.zodiac.${bodyPosition('moon', at).sign}`;
  check('the panel shows only the sun and the moon', summary.properties.rows.map((r) => r.key).join() === 'astro.sun,astro.moon', summary.properties.rows);
  check('it suggests no icon', summary.properties.icon === null);
  check('the info line: the sun and the moon, short by sign, long with the degree',
    summary.info.short.map((p) => p.value.key).join() === `${sunSign},${moonSign}`
      && summary.info.long.length === 2 && summary.info.long[0].value.params?.degree === String(bodyPosition('sun', at).degree), summary.info);
  check('the signs as values to filter by', `symbols.zodiac.${entryBlockValue(entry, 'astro.moon')?.option}` === moonSign);
  const noLights = withBlockSetting(withBlockSetting(astro, settingOf('sun'), false), settingOf('moon'), false);
  const noLightsSummary = entryBlockSummary({ ...entry, id: 'astro-n', content: serializeBlocks([noLights]) }, '2026-11-25');
  check('without sun and moon, the panel and the info line stay empty',
    noLightsSummary.properties.rows.length === 0 && noLightsSummary.info.long.length === 0 && noLightsSummary.info.short.length === 0);

  const out = await renderBlocksForExport(serializeBlocks([withBlockSetting(astro, settingOf('pluto'), true)]), 'pdf', exportText, { today: '2026-11-25', createdAt: created });
  check('the export shows every line switched on',
    ['symbols.planets.sun', 'symbols.planets.saturn', 'symbols.planets.pluto', 'blocks.types.astro.weekday', '♄ K:blocks.types.astro.positionRetrograde'].every((k) => out.includes(k))
      && !out.includes('symbols.planets.uranus'), out);
  check('the export outside an entry leaves it out',
    !(await renderBlocksForExport(serializeBlocks([astro]), 'pdf', exportText, { today: '2026-11-25' })).includes('symbols.planets'));

  // An own moment, in a template too.
  const own = withStoredMoment(withBlockSetting(astro, MOMENT_SETTING, 'custom'), '2000-01-02T12:00');
  check('the own moment counts, in a template and in an entry of another day',
    astroRows(own, { entryCreatedAt: null })?.find((r) => r.key === 'weekday')?.value.symbol === '☉'
      && blockMoment(own, ctx)?.getTime() === new Date(2000, 0, 2, 12).getTime());
  const reread = parseBlocks(serializeBlocks([own]))[0];
  check('it survives the content', storedMoment(reread) === '2000-01-02T12:00' && astroRows(reread, ctx)?.length === 8);
}

console.log('\n11. Bindrune block (lib/blocks/bindrune.ts, kinds/bindrune.ts)\n');
{
  const runeLocales = ['de', 'en', 'es', 'fr'].map((lang) => JSON.parse(readFileSync(`${root}/src/i18n/locales/${lang}.json`, 'utf8')));
  const signs = ELDER_FUTHARK.map((r) => r.sign).join('');
  check('the elder futhark: 24 runes, each once, all in the Runic block of Unicode',
    ELDER_FUTHARK.length === 24 && new Set(ELDER_FUTHARK.map((r) => r.id)).size === 24
      && [...signs].every((c) => c.codePointAt(0) >= 0x16A0 && c.codePointAt(0) <= 0x16FF) && new Set([...signs]).size === 24, signs);
  check('every rune has a name in every locale, and no meaning any more', runeLocales.every((json) =>
    ELDER_FUTHARK.every((r) => json.blocks?.runes?.elder?.[r.id]?.name?.trim() && json.blocks.runes.elder[r.id].meaning === undefined)));
  check('every rune has its shape in the rune pack of the symbol library, which the block draws',
    ELDER_FUTHARK.every((r) => SYMBOLS_BY_ID.get(`runes.${r.id}`)?.d));
  check('"Add block" offers it', blockTypePresets().some((p) => p.id === 'bindrune' && p.create().type === BINDRUNE_BLOCK_TYPE));
  check('the runes block is gone', !blockTypePresets().some((p) => p.id === 'runes') && blockReadState({ id: 'r', type: 'core.runes', html: '', attrs: {} }) === 'newer');
  const [bindrune, text] = bindruneBlockSet();
  check('the bindrune set: bindrune, text', [bindrune, text].map((b) => b.type).join() === 'core.bindrune,core.text');
  check('a new block holds no rune and is readable',
    parseBindrune(bindrune).runes.length === 0 && parseBindrune(bindrune).weight === BINDRUNE_DEFAULT_WEIGHT && blockReadState(bindrune) === 'readable');
  const byId = (id) => ELDER_FUTHARK.find((r) => r.id === id);
  const tt = (key) => `K:${key}`;
  const look = { visible: true, opacity: 100, weight: BINDRUNE_DEFAULT_WEIGHT };
  const chosen = withBindrune(bindrune, { ...look, runes: [byId('ansuz'), byId('tiwaz'), byId('ansuz')], opacity: 45, weight: 9 }, tt);
  const data = JSON.parse(chosen.attrs['data-block-data']);
  check('runes by ID in the order chosen, each once; opacity and weight stored where not at the start',
    JSON.stringify(data) === JSON.stringify({ runes: ['ansuz', 'tiwaz'], opacity: 45, weight: 9 }), data);
  check('back at the start, opacity and weight are not stored',
    JSON.stringify(JSON.parse(withBindrune(chosen, { ...look, runes: [byId('fehu')] }, tt).attrs['data-block-data'])) === JSON.stringify({ runes: ['fehu'] }));
  check('a readable line of the shown runes in the markup',
    chosen.html === '<p data-bindrune="names">ᚨ K:blocks.runes.elder.ansuz.name · ᛏ K:blocks.runes.elder.tiwaz.name</p>', chosen.html);
  const back = parseBlocks(serializeBlocks([chosen]))[0];
  check('it survives the content and a row', bindruneSigns(back) === 'ᚨᛏ' && bindruneSigns(fromBlockRow(toBlockRow(back))) === 'ᚨᛏ'
    && parseBindrune(back).opacity === 45 && parseBindrune(back).weight === 9 && parseBindrune(back).visible);
  const hiddenAll = withBindrune(chosen, { ...parseBindrune(chosen), visible: false }, tt);
  check('hidden all at once: stored once, no signs, no names line, the runes stay chosen',
    JSON.parse(hiddenAll.attrs['data-block-data']).hidden === true && bindruneSigns(hiddenAll) === '' && !hiddenAll.html.includes('names')
      && parseBindrune(hiddenAll).runes.length === 2 && !parseBindrune(hiddenAll).visible);
  const clamped = withBindrune(bindrune, { ...look, runes: [byId('fehu')], opacity: 3, weight: 40 }, tt);
  check('opacity and weight are kept in their range', parseBindrune(clamped).opacity === 10 && parseBindrune(clamped).weight === 16
    && blockReadState(clamped) === 'readable');
  for (const [label, odd] of [
    ['an unknown rune', { runes: ['nope'] }],
    ['a rune twice', { runes: ['fehu', 'fehu'] }],
    ['a rune as an object', { runes: [{ id: 'fehu' }] }],
    ['runes that are no list', { runes: 'fehu' }],
    ['an opacity out of range', { runes: ['fehu'], opacity: 0 }],
    ['hidden that is no yes', { runes: ['fehu'], hidden: 'no' }],
    ['a weight out of range', { weight: 99 }],
  ]) {
    const block = { ...bindrune, attrs: { 'data-block-data': JSON.stringify(odd) } };
    check(`${label}: the block is unreadable and kept as it is`, blockReadState(block) === 'broken' && parseBindrune(block).runes.length === 0);
  }
  // The drawing: a block of its own inside, its pictures first in the markup, the names after them.
  const render = `${'c4'.repeat(32)}.png`;
  const bgPicture = `${'d5'.repeat(32)}.png`;
  const painted = withBindruneDrawing(chosen, withDrawing(bindruneDrawing(chosen), render, emptyPaintDoc()));
  check('the drawing goes in without touching the runes', painted.html.startsWith(`<img src="${render}"`) && painted.html.endsWith('</p>')
    && bindruneSigns(painted) === 'ᚨᛏ' && JSON.parse(painted.attrs['data-block-data']).drawing !== undefined, painted.html);
  check('the drawing reads back', parseDrawing(bindruneDrawing(painted)).render === render && drawingImage(bindruneDrawing(painted)) === render);
  const fewer = withBindrune(painted, { ...parseBindrune(painted), runes: parseBindrune(painted).runes.slice(0, 1) }, tt);
  check('changing the runes keeps the drawing', drawingImage(bindruneDrawing(fewer)) === render
    && fewer.html.endsWith('<p data-bindrune="names">ᚨ K:blocks.runes.elder.ansuz.name</p>'), fewer.html);
  const emptied = withBindruneDrawing(painted, withDrawing(bindruneDrawing(painted), null, null));
  check('an emptied drawing leaves the names alone', !emptied.html.includes('<img') && emptied.html.includes('data-bindrune="names"')
    && JSON.parse(emptied.attrs['data-block-data']).drawing === undefined);
  const withBg = withBlockBackground(painted, { fill: { kind: 'none' }, image: { src: bgPicture, fit: 'cover' } });
  const refs = blockRefs(withBg);
  check('a background is kept and reported, as are the drawing\'s pictures',
    blockBackground(withBg)?.image?.src === bgPicture && [render, bgPicture].every((f) => JSON.stringify(refs).includes(f)), refs);
  check('without a background none is stored', blockBackground(withBlockBackground(withBg, null)) === null);
  check('the search finds the chosen runes\' names, hidden ones too',
    ['Ansuz', 'Tiwaz'].every((name) => blockSearchText(hiddenAll).includes(name)) && blockSearchText(chosen).split('Ansuz').length === 2, blockSearchText(chosen));
  const entry = { id: 'bindrune-e', content: serializeBlocks([chosen]), created_at: new Date(2026, 10, 29).toISOString() };
  const summary = entryBlockSummary(entry, '2026-11-29');
  check('the info line shows the shown runes\' signs in one line, in both forms',
    summary.info.short.length === 1 && summary.info.short[0].value.text === 'ᚨᛏ' && summary.info.long[0]?.value.text === 'ᚨᛏ', summary.info);
  const hidden = { ...chosen, attrs: { ...chosen.attrs, 'data-block-hidden': '1' } };
  check('hidden, it adds nothing to the info line', entryBlockSummary({ ...entry, id: 'bindrune-h', content: serializeBlocks([hidden]) }, '2026-11-29').info.short.length === 0);
  const exported = async (block) => renderBlocksForExport(serializeBlocks([block]), 'pdf', exportText, { today: '2026-11-29' });
  const full = await exported(painted);
  check('the export: the picture, then the shown runes with sign and name',
    full.indexOf(render) >= 0 && full.indexOf(render) < full.indexOf('<ol>')
      && full.includes('<ol><li>ᚨ K:blocks.runes.elder.ansuz.name</li><li>ᛏ K:blocks.runes.elder.tiwaz.name</li></ol>'), full);
  check('an empty block goes into no export', (await exported(bindrune)).trim() === '');
}

console.log('');

if (failures.length) {
  console.error(`${failures.length} check(s) failed:`);
  failures.forEach((f) => console.error(`  - ${f}`));
  process.exit(1);
}
console.log('All checks passed.\n');
