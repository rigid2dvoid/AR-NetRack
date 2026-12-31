// Kumpulan ikon SVG inline (stroke 1.8, 24×24) agar aplikasi tetap offline.
const P = {
  rack: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h8M8 19h8"/><circle cx="16.2" cy="7" r=".6" fill="currentColor" stroke="none"/>',
  cube: '<path d="M12 2.8 20 7v10l-8 4.2L4 17V7l8-4.2Z"/><path d="m4.3 7.2 7.7 4.2 7.7-4.2M12 11.4v9.6"/>',
  camera: '<path d="M4 7.5h3l1.2-2h7.6L17 7.5h3a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.6"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  route: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a4 4 0 0 1 0 8H9a4 4 0 0 0 0 8h6.5"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  check: '<path d="m5 12.5 4.2 4.2L19 6.8"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  refresh: '<path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M6.1 8.2A7 7 0 0 1 18.7 8M17.9 15.8A7 7 0 0 1 5.3 16"/>',
  play: '<path d="M7 4.8v14.4L19 12 7 4.8Z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 6H4v2a3 3 0 0 0 4 2.8M16 6h4v2a3 3 0 0 1-4 2.8M12 13v4M8.5 20h7M9.5 17h5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.7v.2"/>',
  wifi: '<path d="M3.5 9a13 13 0 0 1 17 0M6.5 12.4a8.6 8.6 0 0 1 11 0M9.4 15.8a4.2 4.2 0 0 1 5.2 0"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
  wifiOff: '<path d="M4 4l16 16M3.5 9a13 13 0 0 1 4.4-2.6M10 5.2A13 13 0 0 1 20.5 9M6.5 12.4a8.6 8.6 0 0 1 3-2.1M13.4 11a8.6 8.6 0 0 1 4.1 1.4M9.4 15.8a4.2 4.2 0 0 1 5.2 0"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
  cable: '<path d="M4 5v5a3 3 0 0 0 3 3h10a3 3 0 0 1 3 3v3"/><rect x="2.5" y="3" width="3" height="4" rx=".8"/><rect x="18.5" y="17" width="3" height="4" rx=".8"/><path d="M14 8h5M16.5 5.5v5"/>',
  port: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 11h2v3H7zM11 11h2v3h-2zM15 11h2v3h-2z"/>',
  vlan: '<circle cx="12" cy="5" r="2.2"/><circle cx="5" cy="18" r="2.2"/><circle cx="12" cy="18" r="2.2"/><circle cx="19" cy="18" r="2.2"/><path d="M12 7.2V12M12 12 5.8 16.2M12 12v3.8M12 12l6.2 4.2"/>',
  chevron: '<path d="m8 10 4 4 4-4"/>',
  download: '<path d="M12 3v12M7.5 10.5 12 15l4.5-4.5M4 20h16"/>',
  printer: '<path d="M7 8V3h10v5M7 17H4V9h16v8h-3"/><rect x="7" y="14" width="10" height="7" rx="1"/>',
  rotate: '<path d="M20 8V4l-2.4 2.4A7.5 7.5 0 1 0 19.2 14"/><path d="M20 4h-4"/>',
  expand: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/><path d="M4 19a2.5 2.5 0 0 1 2.5-2.5H20"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1.2"/><rect x="14" y="4" width="6" height="6" rx="1.2"/><rect x="4" y="14" width="6" height="6" rx="1.2"/><rect x="14" y="14" width="6" height="6" rx="1.2"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5.5 9.5V20h13V9.5M9.5 20v-6h5v6"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
};

export function icon(name, cls = '') {
  const body = P[name] || P.info;
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
