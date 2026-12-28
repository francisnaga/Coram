/** Original two-ink illustration for the public home page. */
export default function Courthouse() {
  return (
    <svg viewBox="0 0 600 480" aria-hidden="true" className="w-full text-[#10264c]" fill="var(--background)" stroke="currentColor" strokeLinejoin="round">
      <defs>
        <pattern id="engraving" width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M0 4 4 0" strokeWidth=".8" />
        </pattern>
        <pattern id="stone" width="36" height="16" patternUnits="userSpaceOnUse">
          <path d="M0 0H36M0 8H36M8 0v8m18 0v8" strokeWidth=".5" />
        </pattern>
        <g id="pillar">
          <path d="M-13 0h26v6H-13zM-10 6h20l3 143h-26z" />
          {[-8,-5,-2,1,4,7].map(x => <path key={x} d={`M${x} 10l${x/4} 135`} strokeWidth={x > 2 ? 2 : .8} />)}
          <path d="M-16 -7h32v5l-5 3h-22l-5-3zM-15 149h30v4h-30zM-17 153h34v6h-34z" />
          <path d="M-13 4h26M-15-4h30M-16 156h32" />
        </g>
        <g id="tree">
          <path d="M0 0v-30" strokeWidth="3" />
          <path d="M0-14Q-33-24-15-110L-12-118Q-9-156 0-185Q10-147 13-111L17-99Q31-22 0-14Z" fill="currentColor" />
          {Array.from({length:20},(_,i)=><path key={i} d={`M0 ${-22-i*7}l${-15+i*.69} -14m${15-i*.69} 9 7-9`} stroke="var(--background)" opacity=".6" />)}
        </g>
      </defs>
      <circle cx="346" cy="206" r="177" fill="var(--primary)" stroke="none" />
      <circle cx="346" cy="206" r="188" fill="none" stroke="var(--primary)" opacity=".5" />
      <g fill="none" strokeWidth="2" strokeLinecap="round">
        <path d="M73 125q10-3 17 4 4-10 14-11M118 92q12 0 17 8 7-13 23-12M150 131q7 1 10 5 5-8 13-9" />
      </g>
      <path d="M27 213h174m-145-5h105m-69-5h86m286-65h115m-98-5h62M5 405h580" opacity=".65" />
      <path d="M89 395V268h447v127z" />
      <path d="M89 395V268h447v127z" fill="url(#stone)" />
      <path d="M80 268h464v-8H80zM84 272h455v5H84z" />
      {[105,142,442,479,516].map(x=><g key={x} transform={`translate(${x} 293)`}>
        <path d="M-9 77V9a9 9 0 0 1 18 0v68z" fill="currentColor" />
        <path d="M0 2v75m-9-63H9M-9 35H9M-9 56H9" stroke="var(--background)" />
      </g>)}
      <path d="M146 395V214h265v181" fill="currentColor" />
      <path d="M150 395V219h255v176z" fill="url(#stone)" stroke="var(--background)" opacity=".45" />
      <path d="M254 382v-93a27 27 0 0 1 54 0v93z" stroke="var(--background)" fill="currentColor" />
      <path d="M260 382v-93a21 21 0 0 1 42 0v93M281 289v93m-21-93h42" stroke="var(--background)" fill="none" />
      {[146,200,244,318,362,416].map(x=><use key={x} href="#pillar" x={x} y="223" />)}
      <path d="M123 194h316v22H123zM117 187h328v7H117zM120 211h322v5H120z" />
      {Array.from({length:39},(_,i)=><rect key={i} x={128+i*8} y="196" width="3" height="5" fill="currentColor" />)}
      <path d="M105 187 281 100 457 187z" strokeWidth="2" />
      <path d="M123 183 281 106 439 183z" fill="url(#engraving)" />
      <path d="M145 179 281 114 417 179z" />
      <path d="M165 175 281 120 397 175z" fill="url(#engraving)" />
      <circle cx="281" cy="151" r="21" />
      <path d="M281 136v27m-8 0h16m-21-20h26m-23 0-6 12h12zm20 0-6 12h12z" strokeWidth="1.5" />
      <path d="M265 155q6 10 12 0m8 0q6 10 12 0" fill="currentColor" />
      <use href="#tree" transform="translate(65 405) scale(.84)" />
      <use href="#tree" transform="translate(34 405) scale(.53)" />
      <use href="#tree" transform="translate(533 405) scale(1.14)" />
      <use href="#tree" transform="translate(571 405) scale(.74)" />
      {Array.from({length:7},(_,i)=><path key={i} d={`M${126-i*10} ${382+i*6}h${310+i*20}v6H${126-i*10}z`} />)}
      <path d="M14 425h563m-533 6h399m-260 6h339m-426 0h63m100 6h104" />
    </svg>
  );
}
