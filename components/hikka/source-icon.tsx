import type { ComponentType, SVGProps } from 'react';

import SimpleIconsMyanimelist from '~icons/simple-icons/myanimelist';
import SimpleIconsWikipedia from '~icons/simple-icons/wikipedia';

type Glyph = ComponentType<SVGProps<SVGSVGElement>>;

/** Simple Icons' AniList, split to colour the L. */
const AniListGlyph: Glyph = (props) => (
  <svg viewBox="0 0 24 24" {...props}>
    <path
      fill="#02a9ff"
      d="M24 17.53v2.421c0 .71-.391 1.101-1.1 1.101h-5l-.057-.165L11.84 3.736c.106-.502.46-.788 1.053-.788h2.422c.71 0 1.1.391 1.1 1.1v12.38H22.9c.71 0 1.1.392 1.1 1.101z"
    />
    <path
      fill="#fff"
      d="M11.034 2.947l6.337 18.104h-4.918l-1.052-3.131H6.019l-1.077 3.131H0L6.361 2.948h4.673zm-.66 10.96l-1.69-5.014l-1.541 5.015h3.23z"
    />
  </svg>
);

/** AniDB's stacked lettering, which no icon set has. */
const AniDbGlyph: Glyph = (props) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <g strokeWidth={2.2} strokeLinejoin="round">
      <path
        stroke="#d3d5da"
        d="M3 5h3.2a1.8 1.8 0 0 1 1.8 1.8v4H4.7a1.45 1.45 0 0 1 0-2.9H8M11.7 11.9V5h2.9a1.8 1.8 0 0 1 1.8 1.8v5.1M20.5 3.9v8"
      />
      <path
        stroke="#f09a3e"
        d="M3.3 14.9h2.9a3.5 3.5 0 0 1 0 7H3.3ZM13.6 14.9h4.6a1.75 1.75 0 0 1 0 3.5h-4.6h5.2a1.75 1.75 0 0 1 0 3.5h-5.2Z"
      />
    </g>
    <circle cx={20.5} cy={1.6} r={1.3} fill="#d3d5da" />
  </svg>
);

/** Anime News Network's disc between two crescents. */
const AnnGlyph: Glyph = (props) => (
  <svg viewBox="0 0 24 24" {...props}>
    <path
      fill="#98ca3c"
      d="M14.2 4.2A7.45 7.45 0 1 0 4.2 14.2 8.1 8.1 0 0 1 14.2 4.2Z"
    />
    <circle cx={12} cy={12} r={6.5} fill="#1a6fa8" />
    <path
      fill="#1c9cd6"
      d="M9.8 19.8A7.45 7.45 0 1 0 19.8 9.8 8.1 8.1 0 0 1 9.8 19.8Z"
    />
  </svg>
);

/** Simple Icons' MangaUpdates, without the frame the icon's tile already is. */
const MangaUpdatesGlyph: Glyph = (props) => (
  <svg viewBox="1.5 1.5 21 21" fill="#ff8c15" {...props}>
    <path d="M17.291 2.095q-.712-.001-1.187.401q-.45.38-.758 1q-.334.664-.501 1.376q-.166.713-.355 1.403a232 232 0 0 1-1.283 4.68a36.5 36.5 0 0 1-1.64 4.56a35.6 35.6 0 0 1-1.093-5.059a37 37 0 0 1-.355-5.156q0-.308.047-.592q.047-.309.047-.618a1.39 1.39 0 0 0-.689-1.236a2.1 2.1 0 0 0-.688-.308q-.38-.12-.738-.12q-.499 0-.926.214a2.9 2.9 0 0 0-.759.547a3.6 3.6 0 0 0-.548.783a3.6 3.6 0 0 0-.307.879a35 35 0 0 0-.405 2.115q-.142 1.044-.45 2.112a51 51 0 0 1-.786 2.353q-.428 1.26-.832 2.543q-.405 1.28-.689 2.563q-.284 1.26-.284 2.376q0 .524.07 1.046q.096.499.335.902q.237.405.641.642q.404.26 1.02.26q.665.002 1.022-.354q.38-.333.548-.952q.214-.833.214-1.664q.023-.854.14-1.685q.143-1.14.499-2.209a30 30 0 0 1 .855-2.138q.358 1.354.762 2.66q.428 1.308.735 2.663q.119.498.214 1.02q.095.499.26.999q.215.663.666 1.21t1.213.547q.474 0 .972-.143q.524-.12.903-.451q.166-.143.31-.428c.144-.285.182-.397.261-.618a6.4 6.4 0 0 0 .38-1.187q.143-.546.262-1.116q.118-.57.284-1.116q.19-.666.427-1.307q.263-.665.525-1.306q.333-.88.618-1.782q.284-.904.545-1.807q.285 1.14.38 2.279q.095 1.141.118 2.306l.097 2.302q.07 1.14.307 2.283a2.7 2.7 0 0 0 .522 1.163q.404.474 1.166.474q.617 0 .996-.284q.38-.285.595-.712q.212-.429.284-.952q.072-.521.073-1.02v-.002q0-1.518-.237-2.989a40 40 0 0 0-.548-2.994a39 39 0 0 1-.642-3.516a30 30 0 0 1-.214-3.565q0-.38.027-.735q.047-.38.047-.76q0-.521-.238-.855a1.46 1.46 0 0 0-.57-.547a2.2 2.2 0 0 0-.81-.285a4 4 0 0 0-.855-.093" />
  </svg>
);

const MARKS: Record<
  SourcesType,
  {
    Glyph: Glyph;
    /** The brand's own background; the page's tile without one. */
    tile?: string;
    /** Wide marks are drawn larger, to look as big as the square ones. */
    wide?: boolean;
  }
> = {
  mal: {
    Glyph: SimpleIconsMyanimelist,
    tile: 'bg-[#2e51a2] text-white',
    wide: true,
  },
  anilist: { Glyph: AniListGlyph, tile: 'bg-[#19212d]' },
  anidb: { Glyph: AniDbGlyph, tile: 'bg-[#2b3052]' },
  ann: { Glyph: AnnGlyph },
  wiki: { Glyph: SimpleIconsWikipedia, wide: true },
  mu: { Glyph: MangaUpdatesGlyph },
};

/** A catalogue's logo in its own colours, on a tile sized by the caller. */
const SourceIcon = ({
  source,
  className,
}: {
  source: SourcesType;
  className?: string;
}) => {
  const {
    Glyph,
    tile = 'bg-secondary/40 text-foreground',
    wide,
  } = MARKS[source];
  return (
    <span
      className={cn(
        'border-overlay flex items-center justify-center',
        tile,
        className,
      )}
    >
      <Glyph aria-hidden className={wide ? 'size-[62%]' : 'size-[52%]'} />
    </span>
  );
};

export default SourceIcon;
