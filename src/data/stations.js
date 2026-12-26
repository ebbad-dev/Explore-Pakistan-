// The homepage's "Indus line": real places in route order from the Arabian Sea to the Khunjerab Pass.
export const INDUS_LINE = Object.freeze([
  { id: 'karachi', name: 'Karachi', urdu: 'کراچی', heightM: 0, coords: { lat: 24.8753, lng: 67.0399 }, leg: 'rail', note: 'The Arabian Sea. The line starts at zero.', to: '/explore?region=sindh' },
  { id: 'makli-thatta', name: 'Makli & Thatta', urdu: 'ٹھٹھہ', heightM: 30, coords: { lat: 24.75, lng: 67.9 }, leg: 'rail', destinationId: 'makli-thatta' },
  { id: 'mohenjo-daro', name: 'Mohenjo-daro', urdu: 'موئن جو دڑو', heightM: 47, coords: { lat: 27.33, lng: 68.14 }, leg: 'rail', destinationId: 'mohenjo-daro' },
  { id: 'lahore', name: 'Lahore', urdu: 'لاہور', heightM: 217, coords: { lat: 31.59, lng: 74.31 }, leg: 'rail', destinationId: 'lahore' },
  { id: 'islamabad', name: 'Islamabad', urdu: 'اسلام آباد', heightM: 540, coords: { lat: 33.73, lng: 73.04 }, leg: 'road', destinationId: 'islamabad' },
  { id: 'fairy-meadows', name: 'Fairy Meadows', urdu: 'فیری میڈوز', heightM: 3300, coords: { lat: 35.38, lng: 74.58 }, leg: 'road', destinationId: 'fairy-meadows' },
  { id: 'hunza', name: 'Hunza', urdu: 'ہنزہ', heightM: 2438, coords: { lat: 36.32, lng: 74.66 }, leg: 'road', destinationId: 'hunza', flyLow: { name: 'Attabad Lake', heightM: 2425 } }, // leaves low over Attabad Lake
  { id: 'khunjerab', name: 'Khunjerab Pass', urdu: 'خنجراب', heightM: 4693, coords: { lat: 36.85, lng: 75.43 }, leg: 'road', note: 'The China border, and the end of the line.', to: '/destinations/hunza' },
]);
