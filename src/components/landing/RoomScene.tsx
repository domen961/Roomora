/** `close` puts the sofa large in the middle and moves the things around it into the frame.
 *  A drawn living room with an old or a new sofa. Stands in for real before/after photos. */
export default function RoomScene({ sofa, close = false, view = close ? "250 184 680 453" : "0 0 960 640", className = "" }: { sofa: "old" | "new"; close?: boolean; view?: string; className?: string }) {
  return (
    <svg viewBox={view} preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={`block ${className}`}>
      {/* Wall and floor */}
      <rect width="960" height="640" fill="#d9cfc1" />
      <path d="M330 0H960V440H560Z" fill="#e4dbce" />
      <rect y="440" width="960" height="200" fill="#a77b52" />
      <g stroke="#94693f" strokeWidth="2">
        <path d="M0 474H960M0 520H960M0 580H960" />
        <path d="M150 440 128 474M420 440 414 474M690 440 700 474M270 474 244 520M560 474 566 520M830 474 862 520M110 520 58 580M400 520 384 580M720 520 746 580M250 580 214 640M570 580 580 640M880 580 934 640" />
      </g>
      <rect y="426" width="960" height="14" fill="#f3ede3" />
      <rect y="438" width="960" height="3" fill="#7d5733" opacity=".5" />

      {/* Window with daylight */}
      <rect x="52" y="62" width="216" height="284" rx="3" fill="#f6f1e8" />
      <rect x="66" y="76" width="188" height="256" fill="#bcd6df" />
      <path d="M66 250q44-36 92-14t96-22v118H66Z" fill="#8fae8b" />
      <path d="M66 288q60-24 110-4t78-8v56H66Z" fill="#6f9270" />
      <path d="M160 76v256M66 190h188" stroke="#f6f1e8" strokeWidth="10" />
      <rect x="42" y="342" width="236" height="14" rx="2" fill="#fbf8f2" />
      <path d="M28 44h24c10 110 4 230-10 372H16C30 280 34 160 28 44Z" fill="#c98f5a" />
      <path d="M268 44h26c-4 116 2 236 16 372h-30c-10-142-16-262-12-372Z" fill="#c98f5a" />
      <path d="M40 44c8 120 4 240-8 372M282 44c-2 120 4 240 14 372" stroke="#ad7643" strokeWidth="3" fill="none" />
      <rect x="12" y="36" width="300" height="8" rx="4" fill="#4a3a2c" />
      <path d="M210 474 420 474 520 600 230 600Z" fill="#fff3d6" opacity=".22" />

      {/* Pictures */}
      <g transform={close ? "translate(590 296) scale(.66) translate(-592 -244)" : undefined}>
      <rect x="470" y="92" width="122" height="152" fill="#3c322a" />
      <rect x="478" y="100" width="106" height="136" fill="#f4eee3" />
      <path d="M494 220c0-60 24-92 40-92s38 32 38 92Z" fill="#c8643c" />
      <circle cx="548" cy="132" r="13" fill="#e9b04c" />
      <rect x="616" y="116" width="98" height="128" fill="#3c322a" />
      <rect x="624" y="124" width="82" height="112" fill="#f4eee3" />
      <path d="M665 222c-4-40-2-60 0-84M665 196c-20-4-26-20-26-32 18 2 26 14 26 32ZM665 178c18-4 26-18 26-32-18 4-26 14-26 32Z" fill="#5d7f62" stroke="#5d7f62" strokeWidth="3" />
      </g>

      {/* Rug */}
      <ellipse cx="560" cy="566" rx="330" ry="46" fill="#7d5733" opacity=".35" />
      <ellipse cx="556" cy="560" rx="326" ry="44" fill="#ece2d2" />
      <ellipse cx="556" cy="560" rx="296" ry="36" fill="none" stroke="#cdbda5" strokeWidth="4" />

      {/* Lamp */}
      <g transform={close ? "translate(0 38)" : undefined}>
      <ellipse cx="878" cy="500" rx="38" ry="8" fill="#6b4a2b" opacity=".5" />
      <path d="M876 226v270" stroke="#2f2a26" strokeWidth="6" />
      <ellipse cx="876" cy="497" rx="30" ry="6" fill="#2f2a26" />
      <path d="M838 236 852 160h48l14 76Z" fill="#f6e3b8" />
      <path d="M876 160h24l14 76h-38Z" fill="#e8cd93" />

      </g>

      {sofa === "old" ? <OldSofa /> : <NewSofa />}

      {/* Plant */}
      <ellipse cx="318" cy="548" rx="50" ry="9" fill="#6b4a2b" opacity=".5" />
      <g fill="#4f7355">
        <path d="M314 470c-14-60-60-84-86-84 4 44 40 82 86 84Z" />
        <path d="M318 470c-24-80-6-140 14-158 20 46 16 112-14 158Z" />
        <path d="M320 470c8-56 48-88 80-88-2 46-34 84-80 88Z" />
      </g>
      <g fill="#6c9270">
        <path d="M314 470c-34-20-52-58-50-86 32 14 52 50 50 86Z" />
        <path d="M320 470c8-40 28-68 52-82 6 36-16 70-52 82Z" />
      </g>
      <path d="M284 466h68l-9 80h-50Z" fill="#f1ebe0" />
      <path d="M322 466h30l-9 80h-21Z" fill="#d8cfc0" />
    </svg>
  );
}

function OldSofa() {
  return (
    <g>
      <ellipse cx="582" cy="528" rx="196" ry="14" fill="#5b4a38" opacity=".45" />
      <path d="M430 500h18v28h-18zM716 500h18v28h-18z" fill="#4b3424" />
      <path d="M420 352q0-34 34-36 128-12 256 0 34 2 34 36v90H420Z" fill="#7f8488" />
      <path d="M582 312q66 0 128 4 34 2 34 36v90H582Z" fill="#747a7e" />
      <path d="M582 314v110" stroke="#62686c" strokeWidth="4" />
      <path d="M390 408q0-28 28-28t30 28v104h-50q-8 0-8-10ZM716 408q0-28 30-28t28 28v94q0 10-8 10h-50Z" fill="#8b9094" />
      <path d="M746 380q28 0 28 28v94q0 10-8 10h-20Z" fill="#6e7478" />
      <path d="M446 424q68-12 136 0v44H446ZM582 424q68-12 136 0v44H582Z" fill="#969b9e" />
      <path d="M446 466h272v42H446Z" fill="#767c80" />
      <path d="M582 424v44M446 468h272" stroke="#62686c" strokeWidth="4" />
      <path d="M470 446q30 12 58 0M618 448q34 10 66-2" stroke="#7b8185" strokeWidth="3" fill="none" />
      <path d="M640 306q46-4 72 4l10 112-20 42-62-6Z" fill="#a35f4d" />
      <path d="M656 306l4 150M680 306l6 156M644 350l74 6M642 396l78 6" stroke="#c98d72" strokeWidth="5" fill="none" />
    </g>
  );
}

export function NewSofa() {
  return (
    <g>
      <ellipse cx="590" cy="530" rx="236" ry="14" fill="#5b4a38" opacity=".45" />
      <path d="M396 496h10l-6 34h-8ZM774 496h10l4 34h-8Z" fill="#2e2119" />
      <path d="M388 366q0-22 22-22h176v110H388Z" fill="#c9722f" />
      <path d="M592 344h178q22 0 22 22v88H592Z" fill="#bd6828" />
      <path d="M586 344h6v110h-6z" fill="#8d4a19" />
      <path d="M404 352h166" stroke="#dd8d4c" strokeWidth="4" strokeLinecap="round" />
      <path d="M610 352h158" stroke="#d17f3f" strokeWidth="4" strokeLinecap="round" />
      <path d="M360 416q0-18 18-18h18q18 0 18 18v84h-46q-8 0-8-8ZM766 416q0-18 18-18h18q18 0 18 18v76q0 8-8 8h-46Z" fill="#cf7a37" />
      <path d="M796 398h6q18 0 18 18v76q0 8-8 8h-16Z" fill="#a95a20" />
      <path d="M414 432q0-8 8-8h168v44H414ZM590 424h168q8 0 8 8v36H590Z" fill="#dc8a47" />
      <path d="M590 424h168q8 0 8 8v36H590Z" fill="#d38040" />
      <path d="M414 468h352v32H414Z" fill="#a95a20" />
      <path d="M590 424v44" stroke="#8d4a19" strokeWidth="4" />
      <path d="M430 368l62-10 10 64-64 8Z" fill="#f0e4d0" />
      <path d="M492 358l10 64-32 4-9-63Z" fill="#dccdb4" />
      <path d="M700 362l58 8-8 56-60-6Z" fill="#46604e" />
    </g>
  );
}
