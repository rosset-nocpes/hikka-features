import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = stripTypeScriptTypes(
  readFileSync(
    new URL('../integrations/iframe-player/ass-script.ts', import.meta.url),
    'utf8',
  ),
).replaceAll(/^export /gm, '');
const { prepareAss, fontFamilies } = runInNewContext(
  `${source}\n({ prepareAss, fontFamilies });`,
);

const plain = (value) => JSON.parse(JSON.stringify(value));

const dialogue = (style, text, count = 1) =>
  Array.from(
    { length: count },
    (_, index) =>
      `Dialogue: 0,0:00:0${index % 10}.00,0:00:0${index % 10}.50,${style},,0,0,0,,${text}`,
  ).join('\n');

const script = `[Script Info]
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Roboto Medium,78,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,3.9,0,2,60,60,69,0
Style: Signs,Arial,72,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,8,90,90,30,0
Style: Placed,Georgia,48,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,10,0

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${dialogue('Default', 'Talk, with a comma', 20)}
${dialogue('Signs', '{\\fnTimes New Roman}Sign', 4)}
${dialogue('Placed', '{\\pos(100,100)}Placed', 6)}
`;

const styles = (text) =>
  Object.fromEntries(
    text
      .split('\n')
      .filter((line) => line.startsWith('Style:'))
      .map((line) => {
        const fields = line.slice(6).trim().split(',');
        return [fields[0], fields];
      }),
  );

test('swaps Windows fonts for their stand-ins, styles and \\fn alike', () => {
  const out = prepareAss(script, { scale: 1, background: 'outline' });
  const all = styles(out);
  assert.equal(all.Signs[1], 'Arimo');
  assert.equal(all.Placed[1], 'Gelasio');
  assert.equal(all.Default[1], 'Roboto Medium');
  assert.match(out, /\{\\fnTinos\}Sign/);
  // The default look leaves the release's styles alone otherwise.
  assert.equal(all.Default.join(','), styles(script).Default.join(','));
});

test("puts the user's look on dialogue styles only", () => {
  const out = prepareAss(script, {
    scale: 1.5,
    color: '#ffe14d',
    background: 'box',
  });
  const all = styles(out);
  assert.equal(all.Default[2], '117');
  assert.equal(all.Default[3], '&H004DE1FF');
  assert.equal(all.Default[15], '3');
  // Signs are typeset; a style whose lines are placed by tags is too.
  assert.equal(
    all.Signs.slice(2).join(','),
    styles(script).Signs.slice(2).join(','),
  );
  assert.equal(
    all.Placed.slice(2).join(','),
    styles(script).Placed.slice(2).join(','),
  );
  // Commas inside a line's text survive.
  assert.match(out, /,,Talk, with a comma/);
});

test('lists font families with the weights the script names', () => {
  const families = plain(
    Object.fromEntries(
      fontFamilies(
        prepareAss(
          `${script}${dialogue('Default', '{\\fnRoboto Bold}Loud')}\n`,
          { scale: 1, background: 'outline' },
        ),
      ),
    ),
  );
  assert.deepEqual(families, {
    roboto: { name: 'Roboto', weights: [400, 500, 700] },
    arimo: { name: 'Arimo', weights: [400] },
    gelasio: { name: 'Gelasio', weights: [400] },
    tinos: { name: 'Tinos', weights: [400] },
  });
});
