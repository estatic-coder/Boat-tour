// Self-contained Copper Horizon sunset-graded Kerala destination SVG placeholders (no external/hotlinked images).

function makeSunsetSvgDataUri(opts: {
  title: string;
  accentTop: string;
  accentMid: string;
  accentLow: string;
  silhouette: 'boat' | 'hills' | 'fort' | 'coast' | 'lagoon';
}): string {
  const { title, accentTop, accentMid, accentLow, silhouette } = opts;
  const shape =
    silhouette === 'boat'
      ? `<path d="M0 245 Q160 228 320 242 T640 236 L640 360 L0 360 Z" fill="#07161C"/>
         <path d="M0 268 Q180 258 360 272 T640 264" stroke="#CFEFF0" stroke-opacity="0.28" stroke-width="2" fill="none"/>
         <path d="M185 236 C235 244 375 244 435 232 L415 248 L205 248 Z" fill="#14100D" stroke="#FFB27A" stroke-opacity="0.45" stroke-width="1.5"/>
         <path d="M245 235 C255 202 355 202 375 234 Z" fill="#1F120C" stroke="#E8743B" stroke-width="1.5"/>
         <circle cx="310" cy="218" r="5" fill="#FFB27A" fill-opacity="0.85"/>`
      : silhouette === 'hills'
        ? `<path d="M0 265 Q120 175 260 225 T510 195 L640 230 L640 360 L0 360 Z" fill="#1D0F0A"/>
           <path d="M0 295 Q180 215 360 265 T640 240 L640 360 L0 360 Z" fill="#0B0807"/>
           <path d="M70 250 Q160 210 250 246 M300 262 Q430 222 570 256" stroke="#FFB27A" stroke-opacity="0.24" stroke-width="2" fill="none"/>`
        : silhouette === 'fort'
          ? `<path d="M0 270 L140 270 L140 215 L175 215 L175 180 L235 180 L235 215 L290 215 Q320 175 350 215 L410 215 L410 185 L470 185 L470 270 L640 270 L640 360 L0 360 Z" fill="#120B08" stroke="#E8743B" stroke-opacity="0.35" stroke-width="1.5"/>
             <path d="M298 270 L298 232 Q320 210 342 232 L342 270 Z" fill="#FFB27A" fill-opacity="0.35"/>`
          : silhouette === 'coast'
            ? `<path d="M0 255 Q220 235 420 252 T640 245 L640 360 L0 360 Z" fill="#07161C"/>
               <path d="M0 252 Q210 240 420 254 T640 246" stroke="#FFB27A" stroke-opacity="0.5" stroke-width="2" fill="none"/>
               <path d="M90 248 L108 145 L118 145 L104 248 Z" fill="#0B0807"/>
               <path d="M112 145 Q75 130 48 158 M112 145 Q148 125 178 152 M112 145 Q116 112 148 118" stroke="#14100D" stroke-width="5" stroke-linecap="round" fill="none"/>`
            : `<path d="M0 238 Q160 222 320 238 T640 232 L640 360 L0 360 Z" fill="#0E3A44"/>
               <path d="M0 272 Q220 260 440 274 T640 268 L640 360 L0 360 Z" fill="#07161C"/>
               <ellipse cx="320" cy="248" rx="140" ry="10" fill="#FFB27A" fill-opacity="0.32"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360" role="img" aria-label="${title}">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0B0807"/>
        <stop offset="42%" stop-color="${accentLow}"/>
        <stop offset="76%" stop-color="${accentMid}"/>
        <stop offset="100%" stop-color="${accentTop}"/>
      </linearGradient>
      <radialGradient id="sun" cx="50%" cy="68%" r="48%">
        <stop offset="0%" stop-color="#FFE0BF" stop-opacity="0.92"/>
        <stop offset="35%" stop-color="#E8743B" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="#0B0807" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="vignette" cx="50%" cy="50%" r="72%">
        <stop offset="45%" stop-color="#0B0807" stop-opacity="0"/>
        <stop offset="100%" stop-color="#0B0807" stop-opacity="0.88"/>
      </radialGradient>
    </defs>
    <rect width="640" height="360" fill="url(#sky)"/>
    <rect width="640" height="360" fill="url(#sun)"/>
    <circle cx="320" cy="216" r="46" fill="#FFB27A" fill-opacity="0.72"/>
    ${shape}
    <rect width="640" height="360" fill="url(#vignette)"/>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const DESTINATION_ARTWORK = {
  alleppey: makeSunsetSvgDataUri({
    title: 'Alleppey Punnamada Backwaters at dusk',
    accentTop: '#E8743B',
    accentMid: '#8A2F0E',
    accentLow: '#261109',
    silhouette: 'boat',
  }),
  munnar: makeSunsetSvgDataUri({
    title: 'Munnar tea ridges under copper horizon',
    accentTop: '#FFB27A',
    accentMid: '#9B3A14',
    accentLow: '#1E110B',
    silhouette: 'hills',
  }),
  trivandrum: makeSunsetSvgDataUri({
    title: 'Trivandrum East Fort heritage silhouette',
    accentTop: '#F08A55',
    accentMid: '#7D290D',
    accentLow: '#1B0E0A',
    silhouette: 'fort',
  }),
  kovalam: makeSunsetSvgDataUri({
    title: 'Kovalam lighthouse coast at sunset',
    accentTop: '#FFB27A',
    accentMid: '#B2491D',
    accentLow: '#24120B',
    silhouette: 'coast',
  }),
  vembanad: makeSunsetSvgDataUri({
    title: 'Vembanad twilight lagoon',
    accentTop: '#E8743B',
    accentMid: '#6E240B',
    accentLow: '#0E3A44',
    silhouette: 'lagoon',
  }),
} as const;
