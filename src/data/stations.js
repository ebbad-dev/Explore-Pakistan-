// The homepage's "Indus line": real places in route order from the Arabian Sea to the Khunjerab Pass.
// Heights are approximate metres above mean sea level; `destinationId` links to the catalogue.
// Each stop's coords are its landmark's own (Karachi: the Quaid's Mazar, 24.8753 N 67.0399 E).
export const INDUS_LINE = Object.freeze([
  { id: 'karachi', name: 'Karachi', urdu: 'کراچی', heightM: 0, coords: { lat: 24.8753, lng: 67.0399 }, leg: 'rail', note: 'The Arabian Sea. The line starts at zero.', to: '/explore?region=sindh' },
  { id: 'makli-thatta', name: 'Makli & Thatta', urdu: 'ٹھٹھہ', heightM: 30, coords: { lat: 24.75, lng: 67.9 }, leg: 'rail', destinationId: 'makli-thatta' },
  { id: 'mohenjo-daro', name: 'Mohenjo-daro', urdu: 'موئن جو دڑو', heightM: 47, coords: { lat: 27.33, lng: 68.14 }, leg: 'rail', destinationId: 'mohenjo-daro' },
  { id: 'lahore', name: 'Lahore', urdu: 'لاہور', heightM: 217, coords: { lat: 31.59, lng: 74.31 }, leg: 'rail', destinationId: 'lahore' },
  { id: 'islamabad', name: 'Islamabad', urdu: 'اسلام آباد', heightM: 540, coords: { lat: 33.73, lng: 73.04 }, leg: 'road', destinationId: 'islamabad' },
  { id: 'fairy-meadows', name: 'Fairy Meadows', urdu: 'فیری میڈوز', heightM: 3300, coords: { lat: 35.38, lng: 74.58 }, leg: 'road', destinationId: 'fairy-meadows' },
  { id: 'hunza', name: 'Hunza', urdu: 'ہنزہ', heightM: 2438, coords: { lat: 36.32, lng: 74.66 }, leg: 'road', destinationId: 'hunza', flyLow: true }, // leaves low over Attabad Lake
  { id: 'khunjerab', name: 'Khunjerab Pass', urdu: 'خنجراب', heightM: 4693, coords: { lat: 36.85, lng: 75.43 }, leg: 'road', note: 'The China border, and the end of the line.', to: '/destinations/hunza' },
]);

// The Indus itself, delta to the Hunza confluence, as [lat, lng] points for the 3D river and valley floor.
export const INDUS_RIVER = Object.freeze([
  [23.9, 67.4], [24.75, 67.95], [25.4, 68.37], [26.2, 68.0], [27.3, 68.25], [27.7, 68.85],
  [28.9, 70.5], [30.0, 71.0], [31.0, 70.9], [32.0, 71.5], [32.9, 71.6], [33.9, 72.25],
  [34.6, 72.9], [35.2, 73.5], [35.45, 74.1], [35.6, 74.55], [35.95, 74.4], [36.32, 74.66], [36.85, 75.2],
]);

export const URDU_GLYPHS = 'ایکسپلورپاکستان' + INDUS_LINE.map((s) => s.urdu).join('');
