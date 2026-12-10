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
    '<circle cx="26" cy="24" r="3" fill="#6d4c41"/>' +
    '<circle cx="35" cy="24" r="3" fill="#6d4c41"/>',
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
    '<polygon points="11,28 32,9 53,28" fill="#ef5350"/>' +
    '<rect x="28" y="37" width="9" height="15" rx="1" fill="#8d6e63"/>' +
    '<rect x="19" y="31" width="7" height="7" fill="#81d4fa"/>' +
    '<rect x="38" y="31" width="7" height="7" fill="#81d4fa"/>',
  garden:
    '<rect x="8" y="32" width="48" height="20" rx="5" fill="#8d6e63"/>' +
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
    '<ellipse cx="32" cy="27" rx="7" ry="5" fill="#d7ccc8"/>' +
    '<ellipse cx="32" cy="24" rx="3.5" ry="2.5" fill="#33261a"/>' +
    '<circle cx="27" cy="18" r="2" fill="#33261a"/>' +
    '<circle cx="37" cy="18" r="2" fill="#33261a"/>',
  hut:
    '<rect x="14" y="30" width="36" height="24" fill="#bcaaa4"/>' +
    '<line x1="14" y1="38" x2="50" y2="38" stroke="#8d6e63" stroke-width="2"/>' +
    '<line x1="14" y1="46" x2="50" y2="46" stroke="#8d6e63" stroke-width="2"/>' +
    '<polygon points="8,31 32,8 56,31" fill="#6d4c41"/>' +
    '<rect x="27" y="38" width="10" height="16" rx="4" fill="#5d4037"/>' +
    '<circle cx="42" cy="36" r="5" fill="#6d4c41"/>' +
    '<circle cx="42" cy="36" r="3" fill="#81d4fa"/>' +
    '<ellipse cx="21" cy="44" rx="4.5" ry="2.5" fill="#90a4ae"/>' +
    '<polygon points="17.5,44 14,41.5 14,46.5" fill="#90a4ae"/>',
  fallback: '<circle cx="32" cy="32" r="18" fill="#b0bec5"/>',
};

export function itemIcon(kind: string, size = 56): string {
  const body = ICONS[kind] ?? ICONS.fallback;
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
}