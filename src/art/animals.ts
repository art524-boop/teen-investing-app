// Stage 15: the app's own animals, drawn by hand in the garden's style (flat shapes, warm shadows,
// round dark eyes). Each is a head on a 64 x 64 tile; the tile's colour comes from lib/avatars.ts.
const eye = (x: number, y: number, r = 2.9) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1d1a18"/><circle cx="${x + r * 0.35}" cy="${y - r * 0.4}" r="${(r * 0.34).toFixed(1)}" fill="#fff"/>`
const eyes = (dx: number, y: number, r?: number) => eye(32 - dx, y, r) + eye(32 + dx, y, r)
const cheeks = (dx: number, y: number, c = '#f0a08c') => `<g fill="${c}" opacity=".45"><circle cx="${32 - dx}" cy="${y}" r="3.4"/><circle cx="${32 + dx}" cy="${y}" r="3.4"/></g>`
const smile = (y: number, w = 4, c = '#1d1a18') => `<path d="M${32 - w} ${y}q${w} ${w * 0.9} ${w * 2} 0" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`

export const ANIMAL_SVG: Record<string, string> = {
  koala:
    '<circle cx="12.5" cy="24" r="10.5" fill="#8d959d"/><circle cx="51.5" cy="24" r="10.5" fill="#8d959d"/><circle cx="12.5" cy="25" r="6.4" fill="#f3e9e6"/><circle cx="51.5" cy="25" r="6.4" fill="#f3e9e6"/>' +
    '<path d="M13 34q0-19 19-19t19 19q0 19-19 19T13 34Z" fill="#a4acb3"/><path d="M18 44q14 9 28 0q-4 9-14 9t-14-9Z" fill="#eef0f0"/>' +
    eyes(10.5, 32) + '<path d="M26.5 34q0-8 5.5-8t5.5 8q0 9-5.5 9t-5.5-9Z" fill="#2f2b2a"/><path d="M30 30q1-2 3-1.5" stroke="#6b6562" stroke-width="1.6" stroke-linecap="round" fill="none"/>' + cheeks(14, 40) + smile(45.5, 3),
  kangaroo:
    '<path d="M21 24Q9 13 14 2q9 4 13 18ZM43 24Q55 13 50 2q-9 4-13 18Z" fill="#a87a50"/><path d="M20.5 20Q14 12 16 6q5 4 8 13ZM43.5 20Q50 12 48 6q-5 4-8 13Z" fill="#eec4a4"/>' +
    '<path d="M18 30q0-13 14-13t14 13q0 8-4 15t-10 9q-6-2-10-9t-4-15Z" fill="#c0905f"/><path d="M24 42q0-7 8-7t8 7q0 11-8 12.5q-8-1.5-8-12.5Z" fill="#f1dcc0"/>' +
    eyes(8.5, 30) + '<path d="M27.5 42q4.5-3 9 0q-1.5 4-4.5 4t-4.5-4Z" fill="#33251c"/>' + smile(48.5, 2.6),
  wombat:
    '<path d="M13 20q-3-9 3-10q7 0 9 7ZM51 20q3-9-3-10q-7 0-9 7Z" fill="#6d5743"/><path d="M16 18q-1-5 2-5.5q3 0 4 4ZM48 18q1-5-2-5.5q-3 0-4 4Z" fill="#c9a48c"/>' +
    '<path d="M9 36q0-22 23-22t23 22q0 18-23 18T9 36Z" fill="#8a7159"/><path d="M17 24q15-9 30 0" stroke="#a08870" stroke-width="3.4" stroke-linecap="round" fill="none"/><path d="M19 42q0-9 13-9t13 9q0 10-13 10t-13-10Z" fill="#a88f77"/>' +
    eyes(13.5, 31) + '<path d="M24.5 39q0-4.5 7.5-4.5t7.5 4.5q0 5-7.5 5t-7.5-5Z" fill="#2f2620"/><path d="M28 37.5q2-1.5 4.5-1.2" stroke="#6a5a4e" stroke-width="1.5" stroke-linecap="round" fill="none"/>' + smile(46.5, 3),
  platypus:
    '<path d="M11 30q0-18 21-18t21 18q0 15-21 15T11 30Z" fill="#7c5a3f"/><path d="M19 19q13-7 26 0" stroke="#987356" stroke-width="3" stroke-linecap="round" fill="none"/>' +
    '<circle cx="20" cy="26" r="5" fill="#e9d3b4"/><circle cx="44" cy="26" r="5" fill="#e9d3b4"/>' + eyes(12, 26.5, 2.7) +
    '<path d="M12 43q0-9 20-9t20 9q0 12-20 12T12 43Z" fill="#4a5a68"/><path d="M15 42q17-8 34 0" stroke="#667988" stroke-width="2.6" stroke-linecap="round" fill="none"/><circle cx="28.5" cy="41" r="1.3" fill="#26313b"/><circle cx="35.5" cy="41" r="1.3" fill="#26313b"/><path d="M19 48q13 5 26 0" stroke="#33414d" stroke-width="1.8" stroke-linecap="round" fill="none"/>',
  echidna:
    '<g fill="#4c382a">' + Array.from({ length: 15 }, (_, i) => { const a = Math.PI * (1.02 + (i / 14) * 0.96), x = 32 + Math.cos(a) * 17, y = 36 + Math.sin(a) * 17, tx = 32 + Math.cos(a) * 29, ty = 36 + Math.sin(a) * 28, px = -Math.sin(a) * 3.4, py = Math.cos(a) * 3.4; return `<path d="M${(x + px).toFixed(1)} ${(y + py).toFixed(1)}L${tx.toFixed(1)} ${ty.toFixed(1)}L${(x - px).toFixed(1)} ${(y - py).toFixed(1)}Z"${i % 2 ? ' fill="#ecd6ac"' : ''}/>` }).join('') + '</g>' +
    '<path d="M11 40q0-22 21-22t21 22q0 14-21 14T11 40Z" fill="#6b5140"/><path d="M17 42q0-14 15-14t15 14q0 11-15 11T17 42Z" fill="#b48f6f"/>' + eyes(9, 38) +
    '<path d="M28.5 42q3.5-3 7 0l-1.5 12q-2 2-4 0Z" fill="#3b2d25"/>' + cheeks(12.5, 45),
  quoll:
    '<path d="M12 27Q8 11 18 11q8 3 10 12ZM52 27q4-16-6-16q-8 3-10 12Z" fill="#8f6140"/><path d="M15.5 24q-2-9 3-9.5q4.5 2 6 8ZM48.5 24q2-9-3-9.5q-4.5 2-6 8Z" fill="#f0bfa6"/>' +
    '<path d="M12 34q0-16 20-16t20 16q0 8-7 14t-13 6q-6 0-13-6t-7-14Z" fill="#a5734c"/><path d="M22 42q3-6 10-6t10 6q-2 11-10 12q-8-1-10-12Z" fill="#f7eadb"/>' +
    '<g fill="#fff6e6"><circle cx="25" cy="23.5" r="2"/><circle cx="38" cy="22.5" r="2.3"/><circle cx="32" cy="27" r="1.5"/><circle cx="46.5" cy="29" r="1.8"/><circle cx="17.5" cy="29" r="1.8"/><circle cx="17" cy="38" r="1.6"/><circle cx="47" cy="38" r="1.6"/></g>' +
    eyes(9, 34) + '<path d="M28.5 41.5q3.5-2.4 7 0q-1 3.7-3.5 3.7t-3.5-3.7Z" fill="#c9606a"/>' + smile(47.5, 2.8),
  owl:
    '<path d="M12 34q0-22 20-22t20 22q0 20-20 20T12 34Z" fill="#8b6845"/><path d="M14 22q-3-9 1-11q7 2 11 6ZM50 22q3-9-1-11q-7 2-11 6Z" fill="#75563a"/>' +
    '<g fill="#e8d6b9"><circle cx="22.5" cy="31" r="10"/><circle cx="41.5" cy="31" r="10"/></g><g fill="#f5b82e"><circle cx="22.5" cy="31" r="6.4"/><circle cx="41.5" cy="31" r="6.4"/></g>' + eyes(9.5, 31, 3.7) +
    '<path d="M28.7 35.5h6.6L32 43Z" fill="#3d3022"/><g fill="#d9c19c"><ellipse cx="25" cy="47" rx="1.9" ry="2.7"/><ellipse cx="32" cy="49" rx="1.9" ry="2.7"/><ellipse cx="39" cy="47" rx="1.9" ry="2.7"/></g>',
  cockatoo:
    '<path d="M30 17Q18 14 19 1q8 2 11 9q0-8 7-10q4 8 0 14q5-5 11-3q-2 9-13 11Z" fill="#f7c93d"/><path d="M29 16Q23 12 22.5 5M34 14q1-6 3-10M37 16q4-1 7-3" stroke="#d9a41f" stroke-width="1.4" stroke-linecap="round" fill="none"/>' +
    '<path d="M12 35q0-20 20-20t20 20q0 19-20 19T12 35Z" fill="#fbfbf7"/><path d="M14 42q18 12 36 0q-3 12-18 12T14 42Z" fill="#e6ebe8"/>' + eyes(12, 32) + cheeks(14.5, 40, '#f7c93d') +
    '<path d="M24.5 33q7.5-7 15 0q1 8-5 13q-2.5 2-3-1q-6-3-7-12Z" fill="#46505a"/><path d="M28 33q3-3 6-2" stroke="#7a8792" stroke-width="1.7" stroke-linecap="round" fill="none"/>',
  turtle:
    '<path d="M6 46q3-20 26-20t26 20q-26 10-52 0Z" fill="#6f7f42"/><path d="M15 45q2-11 9-14M32 26.5v21M49 45q-2-11-9-14M8 42q24 7 48 0" stroke="#53622f" stroke-width="2" stroke-linecap="round" fill="none"/>' +
    '<path d="M19 27q0-14 13-14t13 14q0 14-13 14T19 27Z" fill="#7fae6a"/><path d="M23 20q9-6 18 0" stroke="#9cc787" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M22 33q10 6 20 0q-3 8-10 8t-10-8Z" fill="#dfe8b0"/>' +
    eyes(7.5, 26) + '<circle cx="30.3" cy="30.5" r=".9" fill="#3a5230"/><circle cx="33.7" cy="30.5" r=".9" fill="#3a5230"/>' + smile(34, 4, '#3a5230'),
  frog:
    '<circle cx="18" cy="20" r="9" fill="#5fae45"/><circle cx="46" cy="20" r="9" fill="#5fae45"/><path d="M7 37q0-18 25-18t25 18q0 17-25 17T7 37Z" fill="#6fbf50"/><path d="M13 43q19 9 38 0q-4 11-19 11t-19-11Z" fill="#f2f3d6"/>' +
    '<circle cx="18" cy="20" r="6" fill="#ffe28a"/><circle cx="46" cy="20" r="6" fill="#ffe28a"/><ellipse cx="18" cy="20" rx="4.2" ry="2.5" fill="#1d1a18"/><ellipse cx="46" cy="20" rx="4.2" ry="2.5" fill="#1d1a18"/>' +
    '<path d="M14 38q18 11 36 0" stroke="#33702a" stroke-width="2.2" stroke-linecap="round" fill="none"/>' + cheeks(19, 36, '#e98b6c') + '<circle cx="29.5" cy="31" r="1" fill="#33702a"/><circle cx="34.5" cy="31" r="1" fill="#33702a"/>',
  dolphin:
    '<path d="M9 40Q8 15 34 13q3-7 9-8q0 7 0 11q12 7 12 20q0 5-3 9q-6 8-20 8.5Q12 53 9 40Z" fill="#6fa3bf"/><path d="M14 41q16 8 36 2q-6 10-18 10.5Q18 53 14 41Z" fill="#e6f1f4"/><path d="M40 38q13-3 20 3q-1 5-9 5.5q-8 0-13-3Z" fill="#7fb2cc"/><path d="M42 42.5q9 2 17-1" stroke="#3f6f8a" stroke-width="1.7" stroke-linecap="round" fill="none"/>' +
    eye(37, 32, 3) + '<path d="M17 27q4-7 12-8" stroke="#9cc6db" stroke-width="2.8" stroke-linecap="round" fill="none"/><circle cx="33" cy="39" r="3" fill="#f0a08c" opacity=".45"/>',
  wattle:
    '<path d="M32 58Q30 42 33 30" stroke="#5c7d4a" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M32 50Q16 52 9 42q14-4 23 8ZM32 46q14 0 22-11q-15-2-22 11Z" fill="#7fa06a"/>' +
    ([[32, 14, 9], [19, 21, 8], [45, 21, 8], [26, 31, 7.5], [39, 32, 7.5], [32, 23, 7]] as const).map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#f7c52f"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#ffe27a" stroke-width="2" stroke-dasharray=".1 3.6" stroke-linecap="round"/><circle cx="${x - r * 0.25}" cy="${y - r * 0.3}" r="${(r * 0.4).toFixed(1)}" fill="#ffe27a"/>`).join(''),
  // Kept for teens who chose them before Stage 15 (no longer offered).
  fox:
    '<path d="M10 30Q8 8 13 6q9 4 14 14ZM54 30Q56 8 51 6q-9 4-14 14Z" fill="#d9662c"/><path d="M14 24q-1-10 1-12q5 3 8 9ZM50 24q1-10-1-12q-5 3-8 9Z" fill="#3b2a24"/>' +
    '<path d="M9 31q4-14 23-14t23 14q-6 12-23 24Q15 43 9 31Z" fill="#e87f3e"/><path d="M9 31q12-1 17 9l6 15Q15 43 9 31ZM55 31q-12-1-17 9l-6 15q17-12 23-24Z" fill="#fff4ea"/>' + eyes(9.5, 32) + '<path d="M28.5 47q3.5-2.6 7 0q-1 5-3.5 6.5q-2.5-1.5-3.5-6.5Z" fill="#2f211c"/>',
  sunflower:
    '<g fill="#f7b928">' + Array.from({ length: 14 }, (_, i) => `<ellipse cx="32" cy="12" rx="5" ry="9.5" transform="rotate(${((i * 360) / 14).toFixed(1)} 32 32)"/>`).join('') + '</g><circle cx="32" cy="32" r="13.5" fill="#7a4a26"/><circle cx="32" cy="32" r="13.5" fill="none" stroke="#9c6438" stroke-width="2.6" stroke-dasharray=".1 4.2" stroke-linecap="round"/>' + eyes(5, 30.5, 2.3) + smile(35, 3.4),
}
