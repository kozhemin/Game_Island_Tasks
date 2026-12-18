const ICONS: Record<string, string> = {
  flower:
    '<rect x="30" y="28" width="4" height="26" rx="2" fill="#4caf50"/>' +
    '<ellipse cx="24" cy="42" rx="7" ry="4" fill="#66bb6a"/>' +
    '<circle cx="32" cy="16" r="6" fill="#ff6b9d"/>' +
    '<circle cx="23" cy="22" r="6" fill="#ff6b9d"/>' +
    '<circle cx="41" cy="22" r="6" fill="#ff6b9d"/>' +
    '<circle cx="26" cy="31" r="6" fill="#ff6b9d"/>' +
    '<circle cx="38" cy="31" r="6" fill="#ff6b9d"/>' +
    '<circle cx="32" cy="24" r="5" fill="#ffd23f"/>',
  stone:
    '<ellipse cx="32" cy="38" rx="21" ry="14" fill="#9aa5b1"/>' +
    '<ellipse cx="25" cy="32" rx="8" ry="4" fill="#bcc5cd" opacity="0.8"/>' +
    '<ellipse cx="32" cy="38" rx="21" ry="14" fill="none" stroke="#78838f" stroke-width="2"/>',
  palm:
    '<path d="M31 54 Q33 36 30 22" stroke="#8d6e63" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<circle cx="17" cy="16" r="8" fill="#43a047"/>' +
    '<circle cx="43" cy="14" r="8" fill="#43a047"/>' +
    '<circle cx="30" cy="8" r="9" fill="#388e3c"/>' +
    '<circle cx="47" cy="26" r="7" fill="#4caf50"/>' +
    '<circle cx="14" cy="27" r="7" fill="#4caf50"/>' +
    '<circle cx="30" cy="17" r="7" fill="#66bb6a"/>' +
    '<circle cx="15" cy="14" r="3" fill="#ffffff" opacity="0.22"/>' +
    '<circle cx="41" cy="12" r="3" fill="#ffffff" opacity="0.22"/>' +
    '<circle cx="28" cy="6" r="3.5" fill="#ffffff" opacity="0.25"/>' +
    '<circle cx="26" cy="24" r="3" fill="#6d4c41"/>' +
    '<circle cx="35" cy="24" r="3" fill="#6d4c41"/>' +
    '<circle cx="25.2" cy="23.2" r="1" fill="#a1887f"/>' +
    '<circle cx="34.2" cy="23.2" r="1" fill="#a1887f"/>',
  bench:
    '<rect x="12" y="26" width="40" height="7" rx="3" fill="#a1887f"/>' +
    '<rect x="12" y="15" width="40" height="6" rx="3" fill="#8d6e63"/>' +
    '<rect x="16" y="33" width="6" height="14" rx="2" fill="#6d4c41"/>' +
    '<rect x="42" y="33" width="6" height="14" rx="2" fill="#6d4c41"/>',
  hammock:
    '<rect x="9" y="16" width="5" height="36" rx="2" fill="#8d6e63"/>' +
    '<rect x="50" y="16" width="5" height="36" rx="2" fill="#8d6e63"/>' +
    '<path d="M12 26 Q32 48 52 26" stroke="#ffb74d" stroke-width="7" fill="none" stroke-linecap="round"/>' +
    '<path d="M12 26 Q32 42 52 26" stroke="#f57c00" stroke-width="2" fill="none" opacity="0.5"/>',
  house:
    '<rect x="15" y="27" width="34" height="25" rx="2" fill="#fff3e0" stroke="#d7ccc8" stroke-width="2"/>' +
    '<rect x="40" y="29" width="9" height="23" fill="#223a54" opacity="0.08"/>' +
    '<polygon points="11,28 32,9 53,28" fill="#ef5350"/>' +
    '<polygon points="11,28 32,9 32,28" fill="#ffffff" opacity="0.18"/>' +
    '<polygon points="32,9 53,28 32,28" fill="#223a54" opacity="0.12"/>' +
    '<rect x="28" y="37" width="9" height="15" rx="1" fill="#8d6e63"/>' +
    '<rect x="19" y="31" width="7" height="7" fill="#81d4fa"/>' +
    '<rect x="38" y="31" width="7" height="7" fill="#81d4fa"/>' +
    '<path d="M20.5 32.5 L24.5 36.5" stroke="#ffffff" stroke-width="1.4" opacity="0.8"/>',
  garden:
    '<rect x="8" y="32" width="48" height="20" rx="5" fill="#8d6e63"/>' +
    '<rect x="10" y="33" width="44" height="5" rx="2.5" fill="#ffffff" opacity="0.18"/>' +
    '<rect x="12" y="37" width="40" height="11" rx="4" fill="#5d4037"/>' +
    '<circle cx="19" cy="27" r="7" fill="#43a047"/>' +
    '<circle cx="32" cy="24" r="8" fill="#4caf50"/>' +
    '<circle cx="45" cy="27" r="7" fill="#43a047"/>' +
    '<circle cx="19" cy="25" r="2.5" fill="#ff7043"/>' +
    '<circle cx="32" cy="22" r="2.5" fill="#ff7043"/>' +
    '<circle cx="45" cy="25" r="2.5" fill="#ff7043"/>',
  cat:
    '<path d="M45 46 Q57 44 55 31" stroke="#ffa726" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="32" cy="44" rx="15" ry="13" fill="#ffa726"/>' +
    '<ellipse cx="26" cy="54" rx="5" ry="3" fill="#ffe0b2"/>' +
    '<ellipse cx="38" cy="54" rx="5" ry="3" fill="#ffe0b2"/>' +
    '<polygon points="22,15 31,11 23,3" fill="#ffa726"/>' +
    '<polygon points="42,15 33,11 41,3" fill="#ffa726"/>' +
    '<polygon points="24,13 29,11 25,6" fill="#ff8a80"/>' +
    '<polygon points="40,13 35,11 39,6" fill="#ff8a80"/>' +
    '<circle cx="32" cy="22" r="12" fill="#ffa726"/>' +
    '<circle cx="28" cy="18" r="4" fill="#ffffff" opacity="0.22"/>' +
    '<ellipse cx="32" cy="27" rx="6" ry="4" fill="#ffe0b2"/>' +
    '<circle cx="27" cy="20" r="2" fill="#33261a"/>' +
    '<circle cx="37" cy="20" r="2" fill="#33261a"/>' +
    '<polygon points="30,25 34,25 32,28" fill="#e57373"/>',
  dog:
    '<path d="M19 46 Q8 44 10 31" stroke="#8d6e63" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="32" cy="44" rx="15" ry="13" fill="#8d6e63"/>' +
    '<ellipse cx="32" cy="46" rx="7" ry="9" fill="#d7ccc8"/>' +
    '<ellipse cx="26" cy="54" rx="5" ry="3" fill="#d7ccc8"/>' +
    '<ellipse cx="38" cy="54" rx="5" ry="3" fill="#d7ccc8"/>' +
    '<ellipse cx="20" cy="22" rx="5" ry="10" fill="#6d4c41"/>' +
    '<ellipse cx="44" cy="22" rx="5" ry="10" fill="#6d4c41"/>' +
    '<circle cx="32" cy="21" r="12" fill="#8d6e63"/>' +
    '<circle cx="28" cy="17" r="4" fill="#ffffff" opacity="0.22"/>' +
    '<ellipse cx="32" cy="27" rx="7" ry="5" fill="#d7ccc8"/>' +
    '<ellipse cx="32" cy="24" rx="3.5" ry="2.5" fill="#33261a"/>' +
    '<circle cx="27" cy="18" r="2" fill="#33261a"/>' +
    '<circle cx="37" cy="18" r="2" fill="#33261a"/>',
  hut:
    '<rect x="14" y="30" width="36" height="24" fill="#bcaaa4"/>' +
    '<line x1="14" y1="38" x2="50" y2="38" stroke="#8d6e63" stroke-width="2"/>' +
    '<line x1="14" y1="46" x2="50" y2="46" stroke="#8d6e63" stroke-width="2"/>' +
    '<polygon points="8,31 32,8 56,31" fill="#6d4c41"/>' +
    '<polygon points="8,31 32,8 32,31" fill="#ffffff" opacity="0.15"/>' +
    '<polygon points="32,8 56,31 32,31" fill="#223a54" opacity="0.15"/>' +
    '<rect x="27" y="38" width="10" height="16" rx="4" fill="#5d4037"/>' +
    '<circle cx="42" cy="36" r="5" fill="#6d4c41"/>' +
    '<circle cx="42" cy="36" r="3" fill="#81d4fa"/>' +
    '<ellipse cx="21" cy="44" rx="4.5" ry="2.5" fill="#90a4ae"/>' +
    '<polygon points="17.5,44 14,41.5 14,46.5" fill="#90a4ae"/>',
  snowman:
    '<line x1="23" y1="27" x2="11" y2="17" stroke="#8d6e63" stroke-width="3" stroke-linecap="round"/>' +
    '<line x1="41" y1="27" x2="53" y2="18" stroke="#8d6e63" stroke-width="3" stroke-linecap="round"/>' +
    '<circle cx="32" cy="47" r="13" fill="#ffffff" stroke="#d7e5ee" stroke-width="2"/>' +
    '<circle cx="32" cy="29" r="9.5" fill="#ffffff" stroke="#d7e5ee" stroke-width="2"/>' +
    '<circle cx="32" cy="14" r="7.5" fill="#ffffff" stroke="#d7e5ee" stroke-width="2"/>' +
    '<rect x="25" y="20.5" width="14" height="4" rx="2" fill="#e74c3c"/>' +
    '<circle cx="29.5" cy="12" r="1.4" fill="#33261a"/>' +
    '<circle cx="34.5" cy="12" r="1.4" fill="#33261a"/>' +
    '<polygon points="32,14.5 32,17 39,15.5" fill="#ff8a3d"/>' +
    '<circle cx="32" cy="27" r="1.4" fill="#33261a"/>' +
    '<circle cx="32" cy="32" r="1.4" fill="#33261a"/>',
  penguin:
    '<ellipse cx="17" cy="36" rx="4.5" ry="10" fill="#37474f"/>' +
    '<ellipse cx="47" cy="36" rx="4.5" ry="10" fill="#37474f"/>' +
    '<ellipse cx="32" cy="34" rx="14" ry="20" fill="#37474f"/>' +
    '<ellipse cx="32" cy="38" rx="9" ry="13" fill="#fafafa"/>' +
    '<ellipse cx="26" cy="53" rx="5.5" ry="2.5" fill="#ffa726"/>' +
    '<ellipse cx="38" cy="53" rx="5.5" ry="2.5" fill="#ffa726"/>' +
    '<circle cx="27" cy="24" r="2.4" fill="#ffffff"/>' +
    '<circle cx="37" cy="24" r="2.4" fill="#ffffff"/>' +
    '<circle cx="27" cy="24" r="1.1" fill="#263238"/>' +
    '<circle cx="37" cy="24" r="1.1" fill="#263238"/>' +
    '<polygon points="29,27.5 35,27.5 32,32" fill="#ffa726"/>',
  walrus:
    '<ellipse cx="36" cy="40" rx="21" ry="12" fill="#9c7b6c"/>' +
    '<circle cx="19" cy="30" r="12" fill="#9c7b6c"/>' +
    '<ellipse cx="38" cy="44" rx="14" ry="6.5" fill="#b5988a"/>' +
    '<ellipse cx="50" cy="50" rx="7" ry="3.5" fill="#8a6d5f"/>' +
    '<ellipse cx="28" cy="51" rx="7" ry="3.5" fill="#8a6d5f"/>' +
    '<ellipse cx="16" cy="34" rx="7.5" ry="4.5" fill="#b5988a"/>' +
    '<rect x="11.5" y="37" width="3" height="12" rx="1.2" fill="#fafafa"/>' +
    '<rect x="18" y="37" width="3" height="10" rx="1.2" fill="#fafafa"/>' +
    '<circle cx="15" cy="26" r="1.6" fill="#33261a"/>' +
    '<ellipse cx="16" cy="32.5" rx="2.6" ry="1.8" fill="#33261a"/>',
  icehut:
    '<path d="M8 50 A24 24 0 0 1 56 50 Z" fill="#dcedf7"/>' +
    '<line x1="11.5" y1="38" x2="52.5" y2="38" stroke="#a9cfe3" stroke-width="2"/>' +
    '<line x1="20" y1="38" x2="20" y2="50" stroke="#a9cfe3" stroke-width="2"/>' +
    '<line x1="32" y1="38" x2="32" y2="50" stroke="#a9cfe3" stroke-width="2"/>' +
    '<line x1="44" y1="38" x2="44" y2="50" stroke="#a9cfe3" stroke-width="2"/>' +
    '<line x1="26" y1="29" x2="26" y2="38" stroke="#a9cfe3" stroke-width="2"/>' +
    '<line x1="38" y1="29" x2="38" y2="38" stroke="#a9cfe3" stroke-width="2"/>' +
    '<path d="M24 50 A8 8 0 0 1 40 50 Z" fill="#5d8aa8"/>',
  snowdrift:
    '<ellipse cx="32" cy="52" rx="24" ry="6" fill="#c9dcec" opacity="0.55"/>' +
    '<ellipse cx="32" cy="47" rx="22" ry="11" fill="#ffffff"/>' +
    '<ellipse cx="20" cy="41" rx="11" ry="8" fill="#f4fafe"/>' +
    '<ellipse cx="43" cy="44" rx="8" ry="5" fill="#dcecf7"/>',
  snowbush:
    '<circle cx="23" cy="38" r="10" fill="#2e7d32"/>' +
    '<circle cx="41" cy="38" r="10" fill="#2e7d32"/>' +
    '<circle cx="32" cy="30" r="11" fill="#388e3c"/>' +
    '<ellipse cx="23" cy="31" rx="8" ry="4" fill="#ffffff"/>' +
    '<ellipse cx="41" cy="31" rx="8" ry="4" fill="#ffffff"/>' +
    '<ellipse cx="32" cy="22" rx="9" ry="4.5" fill="#ffffff"/>',
  snowtree:
    '<rect x="29" y="48" width="6" height="8" rx="1" fill="#5d4037"/>' +
    '<polygon points="14,48 50,48 32,30" fill="#388e3c"/>' +
    '<polygon points="32,30 50,48 32,48" fill="#223a54" opacity="0.12"/>' +
    '<polygon points="17,36 47,36 32,20" fill="#43a047"/>' +
    '<polygon points="32,20 47,36 32,36" fill="#223a54" opacity="0.12"/>' +
    '<polygon points="21,25 43,25 32,10" fill="#4caf50"/>' +
    '<polygon points="32,10 43,25 32,25" fill="#223a54" opacity="0.12"/>' +
    '<ellipse cx="20" cy="46" rx="6" ry="3" fill="#ffffff"/>' +
    '<ellipse cx="44" cy="46" rx="6" ry="3" fill="#ffffff"/>' +
    '<ellipse cx="24" cy="34" rx="5" ry="2.5" fill="#ffffff"/>' +
    '<ellipse cx="40" cy="34" rx="5" ry="2.5" fill="#ffffff"/>' +
    '<ellipse cx="32" cy="14" rx="4" ry="2.5" fill="#ffffff"/>',
  campfire:
    '<ellipse cx="32" cy="50" rx="18" ry="5" fill="#6d4c41"/>' +
    '<ellipse cx="32" cy="46" rx="15" ry="4.5" fill="#8d6e63"/>' +
    '<polygon points="32,14 22,44 42,44" fill="#ff7043"/>' +
    '<polygon points="32,24 26,44 38,44" fill="#ffa726"/>' +
    '<polygon points="32,32 29,44 35,44" fill="#ffd23f"/>',
  polarbear:
    '<ellipse cx="32" cy="53" rx="18" ry="5" fill="#c9dcec" opacity="0.55"/>' +
    '<ellipse cx="32" cy="42" rx="16" ry="13" fill="#ffffff"/>' +
    '<circle cx="22" cy="18" r="5" fill="#eceff1"/>' +
    '<circle cx="42" cy="18" r="5" fill="#eceff1"/>' +
    '<circle cx="32" cy="24" r="12" fill="#ffffff"/>' +
    '<circle cx="27" cy="22" r="1.8" fill="#33261a"/>' +
    '<circle cx="37" cy="22" r="1.8" fill="#33261a"/>' +
    '<ellipse cx="32" cy="28" rx="4" ry="3" fill="#eceff1"/>' +
    '<circle cx="32" cy="27" r="1.6" fill="#33261a"/>',
  rink:
    '<ellipse cx="32" cy="40" rx="26" ry="13" fill="#e1f5fe"/>' +
    '<ellipse cx="32" cy="40" rx="26" ry="13" fill="none" stroke="#81d4fa" stroke-width="3"/>' +
    '<ellipse cx="32" cy="40" rx="18" ry="8.5" fill="none" stroke="#b3e5fc" stroke-width="2"/>' +
    '<path d="M20 38 Q32 34 44 38" stroke="#ffffff" stroke-width="2" fill="none"/>' +
    '<path d="M24 43 Q32 40 40 43" stroke="#ffffff" stroke-width="1.5" fill="none"/>',
  owl:
    '<ellipse cx="32" cy="55" rx="14" ry="4" fill="#c9dcec" opacity="0.55"/>' +
    '<ellipse cx="32" cy="42" rx="13" ry="14" fill="#eceff1"/>' +
    '<ellipse cx="21.5" cy="43" rx="5" ry="9.5" fill="#cfd8dc"/>' +
    '<ellipse cx="42.5" cy="43" rx="5" ry="9.5" fill="#cfd8dc"/>' +
    '<ellipse cx="32" cy="46" rx="6" ry="4" fill="#ffffff"/>' +
    '<polygon points="22.5,13.5 27,15.5 23.5,19" fill="#cfd8dc"/>' +
    '<polygon points="41.5,13.5 37,15.5 40.5,19" fill="#cfd8dc"/>' +
    '<circle cx="32" cy="21" r="11.5" fill="#fafafa"/>' +
    '<circle cx="27.5" cy="20" r="4" fill="#ffffff" stroke="#cfd8dc" stroke-width="1"/>' +
    '<circle cx="36.5" cy="20" r="4" fill="#ffffff" stroke="#cfd8dc" stroke-width="1"/>' +
    '<circle cx="27.5" cy="20" r="1.8" fill="#33261a"/>' +
    '<circle cx="36.5" cy="20" r="1.8" fill="#33261a"/>' +
    '<polygon points="30,25 34,25 32,29" fill="#ffa726"/>',
  snowmountain:
    '<polygon points="10,52 54,52 32,14" fill="#90a4ae"/>' +
    '<polygon points="32,14 54,52 32,52" fill="#223a54" opacity="0.12"/>' +
    '<polygon points="32,14 25,26 29,24 32,28 35,24 39,26" fill="#ffffff"/>' +
    '<polygon points="42,52 58,52 50,34" fill="#78909c"/>' +
    '<polygon points="50,34 58,52 50,52" fill="#223a54" opacity="0.12"/>' +
    '<polygon points="50,34 46,41 50,39 54,41" fill="#ffffff"/>',
  yeti:
    '<ellipse cx="32" cy="55" rx="16" ry="4.5" fill="#c9dcec" opacity="0.55"/>' +
    '<ellipse cx="15" cy="33" rx="5" ry="10" fill="#f5f5f5" transform="rotate(-18 15 33)"/>' +
    '<ellipse cx="49" cy="33" rx="5" ry="10" fill="#f5f5f5" transform="rotate(18 49 33)"/>' +
    '<ellipse cx="32" cy="44" rx="14" ry="12" fill="#fafafa"/>' +
    '<circle cx="32" cy="22" r="12" fill="#fafafa"/>' +
    '<ellipse cx="32" cy="24" rx="8" ry="7" fill="#cfd8dc"/>' +
    '<circle cx="29" cy="22" r="1.6" fill="#33261a"/>' +
    '<circle cx="35" cy="22" r="1.6" fill="#33261a"/>' +
    '<ellipse cx="32" cy="27" rx="3" ry="2" fill="#90a4ae"/>' +
    '<ellipse cx="26" cy="53" rx="5" ry="3" fill="#f5f5f5"/>' +
    '<ellipse cx="38" cy="53" rx="5" ry="3" fill="#f5f5f5"/>',
  icepalace:
    '<rect x="10" y="24" width="8" height="30" fill="#81d4fa"/>' +
    '<rect x="46" y="24" width="8" height="30" fill="#81d4fa"/>' +
    '<polygon points="9,24 19,24 14,14" fill="#4fc3f7"/>' +
    '<polygon points="45,24 55,24 50,14" fill="#4fc3f7"/>' +
    '<rect x="14" y="30" width="36" height="24" rx="2" fill="#b3e5fc"/>' +
    '<rect x="26" y="16" width="12" height="16" fill="#81d4fa"/>' +
    '<polygon points="24,16 40,16 32,6" fill="#4fc3f7"/>' +
    '<rect x="28" y="42" width="8" height="12" rx="3" fill="#0288d1"/>' +
    '<rect x="18" y="34" width="5" height="5" fill="#e1f5fe"/>' +
    '<rect x="41" y="34" width="5" height="5" fill="#e1f5fe"/>' +
    '<circle cx="32" cy="22" r="2" fill="#e1f5fe"/>',
  fallback: '<circle cx="32" cy="32" r="18" fill="#b0bec5"/>',
};

export function itemIcon(kind: string, size = 56): string {
  const body = ICONS[kind] ?? ICONS.fallback;
  // Мягкая тень под предметом — та же идея «стояния на земле», что и в сцене острова (2.5D).
  return (
    `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">` +
    `<ellipse cx="32" cy="57" rx="18" ry="4" fill="#223a54" opacity="0.14"/>` +
    `${body}</svg>`
  );
}

export function calendarIcon(size = 18): string {
  return (
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">` +
    '<rect x="3" y="5" width="18" height="16" rx="3" fill="#ffffff" stroke="#2b9cd8" stroke-width="2"/>' +
    '<rect x="3" y="5" width="18" height="6" rx="3" fill="#2b9cd8"/>' +
    '<rect x="3" y="8" width="18" height="3" fill="#2b9cd8"/>' +
    '<line x1="8" y1="2" x2="8" y2="7" stroke="#223a54" stroke-width="2" stroke-linecap="round"/>' +
    '<line x1="16" y1="2" x2="16" y2="7" stroke="#223a54" stroke-width="2" stroke-linecap="round"/>' +
    '<circle cx="8.5" cy="15" r="1.4" fill="#ff9f43"/>' +
    '<circle cx="12" cy="15" r="1.4" fill="#cdd8e3"/>' +
    '<circle cx="15.5" cy="15" r="1.4" fill="#cdd8e3"/>' +
    '<circle cx="8.5" cy="18.5" r="1.4" fill="#cdd8e3"/>' +
    "</svg>"
  );
}