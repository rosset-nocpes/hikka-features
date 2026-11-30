import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = stripTypeScriptTypes(
  readFileSync(
    new URL(
      '../integrations/iframe-player/subtitle-format.ts',
      import.meta.url,
    ),
    'utf8',
  ),
).replaceAll(/^export /gm, '');
const { parseSubtitles, decodeSubtitles, isCaptionList } = runInNewContext(
  `${source}\n({ parseSubtitles, decodeSubtitles, isCaptionList });`,
  { TextDecoder },
);

// Results come from another realm; compare them as plain data.
const plain = (value) => JSON.parse(JSON.stringify(value));

test('reads WebVTT with tags, entities and placement', () => {
  const captions = plain(
    parseSubtitles(`WEBVTT

NOTE a comment

1
00:00:01.000 --> 00:00:02.500
<b>Bold</b> and <i>italic</i> &amp; <c.yellow>plain</c>

00:01:02.000 --> 00:01:03.000 line:0 align:start
<v Frieren>Top left
second line
`),
  );
  assert.deepEqual(captions, [
    {
      start: 1,
      end: 2.5,
      align: 2,
      spans: [
        { text: 'Bold', bold: true },
        { text: ' and ' },
        { text: 'italic', italic: true },
        { text: ' & plain' },
      ],
    },
    {
      start: 62,
      end: 63,
      align: 7,
      spans: [{ text: 'Top left\nsecond line' }],
    },
  ]);
});

test('reads SRT, with ASS placement tags some carry', () => {
  const captions = plain(
    parseSubtitles(`1\r
00:00:05,250 --> 00:00:06,000\r
{\\an8}<i>Up here</i>\r
\r
2\r
01:00:00,000 --> 01:00:01,000\r
Hour\r
`),
  );
  assert.deepEqual(captions, [
    {
      start: 5.25,
      end: 6,
      align: 8,
      spans: [{ text: 'Up here', italic: true }],
    },
    { start: 3600, end: 3601, align: 2, spans: [{ text: 'Hour' }] },
  ]);
});

test('reads ASS styles, overrides, positions and drops drawings', () => {
  const captions = plain(
    parseSubtitles(`\uFEFF[Script Info]
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, Bold, Italic, Alignment
Style: Default,Roboto,78,0,0,2
Style: Top,Roboto,78,0,-1,8

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Comment: 0,0:00:00.00,0:00:05.00,Default,,0,0,0,,Not shown
Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,Hello, {\\i1}world{\\i0}!\\NNext
Dialogue: 0,0:00:01.50,0:00:03.00,Top,,0,0,0,,{\\blur3\\be1}On top
Dialogue: 1,0:00:02.00,0:00:04.00,Default,,0,0,0,,{\\an7\\pos(192,108)\\b1}Sign
Dialogue: 0,0:00:02.00,0:00:04.00,Default,,0,0,0,,{\\an7\\pos(192,108)\\b1}Sign
Dialogue: 0,0:00:02.00,0:00:04.00,Default,,0,0,0,,{\\p1}m 0 0 l 100 0 100 100{\\p0}
Dialogue: 0,0:00:02.00,0:00:04.00,Default,,0,0,0,,{\\pos(3000,108)}Off the picture
Dialogue: 0,0:00:02.50,0:00:04.00,Default,,0,0,0,,{\\fsp2\\fs54\\fscx90\\pos(960,540)}Small
Dialogue: 0,0:00:03.00,0:00:04.00,*Top,,0,0,0,,{\\rDefault}Reset
`),
  );
  assert.deepEqual(captions, [
    {
      start: 1,
      end: 2,
      align: 2,
      spans: [
        { text: 'Hello, ' },
        { text: 'world', italic: true },
        { text: '!\nNext' },
      ],
    },
    { start: 1.5, end: 3, align: 8, spans: [{ text: 'On top', italic: true }] },
    {
      start: 2,
      end: 4,
      align: 7,
      pos: { x: 0.1, y: 0.1 },
      size: (78 / 1080) * 0.85,
      spans: [{ text: 'Sign', bold: true }],
    },
    {
      start: 2.5,
      end: 4,
      align: 2,
      pos: { x: 0.5, y: 0.5 },
      size: (54 / 1080) * 0.85,
      spans: [{ text: 'Small' }],
    },
    { start: 3, end: 4, align: 8, spans: [{ text: 'Reset' }] },
  ]);
});

test('decodes UTF-16 by its byte order mark', () => {
  const text = '\uFEFFWEBVTT';
  const bytes = new Uint8Array(text.length * 2);
  for (let index = 0; index < text.length; index++) {
    bytes[index * 2] = text.charCodeAt(index) & 255;
    bytes[index * 2 + 1] = text.charCodeAt(index) >> 8;
  }
  assert.equal(decodeSubtitles(bytes.buffer).replace(/^\uFEFF/, ''), 'WEBVTT');
});

test('accepts only caption lists', () => {
  assert.equal(isCaptionList([{ align: 2, spans: [{ text: 'a' }] }]), true);
  assert.equal(isCaptionList([{ align: 2, spans: [{ text: 1 }] }]), false);
  assert.equal(
    isCaptionList([{ align: 2, spans: [], pos: { x: '1', y: 0 } }]),
    false,
  );
  assert.equal(isCaptionList({}), false);
});
