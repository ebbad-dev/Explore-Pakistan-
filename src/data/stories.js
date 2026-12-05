// Travel-journal stories and their categories.
// Extracted from src/main.jsx (Phase 1) — content unchanged.

export const STORIES = [
  {
    id: 'lahore-walled-city-after-dark',
    title: 'Lahore after dark: a walk through the Walled City',
    category: 'food',
    destinationIds: ['lahore'],
    dek: 'Start at Delhi Gate in late afternoon and end with dinner under the Badshahi Mosque.',
    sections: [
      { heading: 'Delhi Gate to Wazir Khan', body: 'Enter through Delhi Gate as the heat fades. The restored Shahi Hammam is just inside, its frescoed domes a quiet introduction to what follows. A few minutes on, the Wazir Khan Mosque bursts with glazed tile and painted plaster — some of the finest Mughal surface decoration anywhere.' },
      { heading: 'Through the bazaars', body: 'Keep walking west through Kashmiri Bazaar and the spice lanes of Akbari Mandi. The streets narrow, balconies lean in, and you will pass workshops that have practised the same trade for generations. Go slowly and let the lanes set the pace.' },
      { heading: 'Dinner with a view', body: 'By the time you reach Fort Road, the Badshahi Mosque is lit against the night. Rooftop restaurants face it directly. Order karahi or tikka, finish with kheer or lassi, and watch the domes change colour as the evening deepens.' },
    ],
    pullQuote: 'Go slowly and let the lanes set the pace.',
  },
  {
    id: 'reading-the-stones-of-makli',
    title: 'Reading the stones of Makli',
    category: 'heritage',
    destinationIds: ['makli-thatta'],
    dek: 'Four centuries of Sindhi history, carved into a single hillside.',
    sections: [
      { heading: 'A city of the dead', body: 'Makli Hill stretches for kilometres outside Thatta, covered with tombs of rulers, scholars and saints. The oldest date from the Samma dynasty, whose sandstone tombs are carved with dense geometric and floral patterns.' },
      { heading: 'How styles changed', body: 'Walk north and the language changes. Tarkhan and Mughal-era tombs bring domes, glazed tiles and Persian arches. The site works as an open-air timeline of the region’s rulers and the craftspeople who served them.' },
      { heading: 'Visiting well', body: 'Go early or late in the day, wear sturdy shoes, and consider a local guide. Makli is a place of reverence — move quietly, and leave the stones as you found them.' },
    ],
    pullQuote: 'An open-air timeline of the region’s rulers and craftspeople.',
  },
  {
    id: 'karakoram-highway-slowly',
    title: 'The Karakoram Highway, slowly',
    category: 'road-trips',
    destinationIds: ['fairy-meadows', 'hunza'],
    dek: 'Why the best way to travel north is to stop more often than you think.',
    sections: [
      { heading: 'Break the road', body: 'The highway from Islamabad to Hunza is long, and travelling it in one push wastes it. Split the journey with nights in the Kaghan Valley or near Chilas, and give the mountains time to arrive.' },
      { heading: 'Raikot Bridge and beyond', body: 'At Raikot Bridge, a side trip leads up to Fairy Meadows and Nanga Parbat. Back on the highway, the view point where three great ranges meet — the Himalaya, Karakoram and Hindu Kush — is worth a short stop.' },
      { heading: 'Into Hunza', body: 'Past Gilgit, the valley narrows and then opens into Hunza’s terraces. Arriving in late afternoon, when the light turns gold on Rakaposhi, makes the long road feel worth every hour.' },
    ],
    pullQuote: 'Give the mountains time to arrive.',
  },
  {
    id: 'spring-blossom-high-valleys',
    title: 'Blossom season in the high valleys',
    category: 'nature',
    destinationIds: ['hunza', 'skardu'],
    dek: 'For a few weeks each spring, apricot and cherry trees turn the north pink and white.',
    sections: [
      { heading: 'Timing it', body: 'Blossom usually arrives in Hunza and Skardu from late March into April, moving up the valley with altitude. Exact timing shifts each year with the weather, so keep plans flexible.' },
      { heading: 'Where to look', body: 'Karimabad’s terraces, the villages around Altit and the orchards of Shigar are reliable. Early morning brings soft light and quieter lanes.' },
      { heading: 'Travel lightly', body: 'Orchards are private land and a livelihood. Admire from paths, ask before entering, and never pick flowers or branches.' },
    ],
    pullQuote: 'Orchards are private land and a livelihood.',
  },
  {
    id: 'makran-coast-kund-malir',
    title: 'Kund Malir and the Makran coast',
    category: 'hidden-gems',
    destinationIds: ['hingol'],
    dek: 'A road trip where desert cliffs run straight into the Arabian Sea.',
    sections: [
      { heading: 'The road west', body: 'The Makran Coastal Highway leaves Karachi’s sprawl behind quickly. Within a few hours you are among wind-carved cliffs that look sculpted, and the road itself becomes the attraction.' },
      { heading: 'Rock and sea', body: 'Hingol National Park holds the Princess of Hope and the so-called Sphinx — natural formations that have become landmarks. Kund Malir’s long beach is usually close to empty.' },
      { heading: 'Go prepared', body: 'Services are sparse. Carry water, food and fuel, check current advisories, and do not swim in strong surf — there are no lifeguards.' },
    ],
    pullQuote: 'The road itself becomes the attraction.',
  },
  {
    id: 'guest-not-spectator-kalash',
    title: 'Guest, not spectator: visiting the Kalash valleys',
    category: 'festivals',
    destinationIds: ['kalash'],
    dek: 'Festivals here are living religious events. How to visit with respect.',
    sections: [
      { heading: 'A living culture', body: 'The Kalasha have their own language, beliefs and calendar of festivals, including Chilam Joshi in spring and Chaumos in winter. These are community occasions first.' },
      { heading: 'Photography and consent', body: 'Always ask before photographing people — and accept a no. Avoid filming ceremonies unless invited, and never pay or pressure anyone for a picture.' },
      { heading: 'Spend locally', body: 'Stay in locally run guesthouses, buy crafts directly from makers, and visit the Kalasha Dur cultural centre to learn the context behind what you see.' },
    ],
    pullQuote: 'These are community occasions first.',
  },
  {
    id: 'leave-no-trace-above-treeline',
    title: 'Leave no trace above the treeline',
    category: 'responsible',
    destinationIds: ['fairy-meadows', 'deosai', 'naran-kaghan'],
    dek: 'Popular lakes and meadows are under pressure. Small habits make a difference.',
    sections: [
      { heading: 'Carry it out', body: 'Mountain areas have little or no waste collection. Bring a bag for your rubbish and take it back to town — including wrappers, bottles and cigarette ends.' },
      { heading: 'Wildlife first', body: 'On Deosai and in the forests, keep your distance from animals, never feed them, and store food securely. A fed animal is often a doomed one.' },
      { heading: 'Water and noise', body: 'Do not wash with soap in streams or lakes. Keep music low; for many visitors, the silence is the point.' },
    ],
    pullQuote: 'For many visitors, the silence is the point.',
  },
  {
    id: 'light-at-deosai',
    title: 'Light at Deosai: a photographer’s day',
    category: 'photography',
    destinationIds: ['deosai', 'skardu'],
    dek: 'Plan around the sun and the weather on one of the world’s highest plateaus.',
    sections: [
      { heading: 'Leave early', body: 'Set off from Skardu before dawn to reach the plateau in soft light. The first hour shows the plains at their best, with low sun across the grass.' },
      { heading: 'Read the sky', body: 'Afternoon cloud often builds quickly. Use it — dramatic skies over Sheosar Lake can be better than clear blue — but keep warm layers ready.' },
      { heading: 'Wildlife ethics', body: 'Use a long lens and never approach animals for a shot. If an animal changes its behaviour because of you, you are too close.' },
    ],
    pullQuote: 'If an animal changes its behaviour because of you, you are too close.',
  },
  {
    id: 'what-to-eat-in-the-north',
    title: 'Apricots, chapshuro and butter tea',
    category: 'food',
    destinationIds: ['hunza', 'skardu'],
    dek: 'A short guide to eating well in Gilgit-Baltistan.',
    sections: [
      { heading: 'Hunza', body: 'Chapshuro — a flatbread filled with spiced meat — is the dish to look for. Apricots appear fresh in summer and dried the rest of the year, alongside walnuts, apricot-kernel oil and local herbal teas.' },
      { heading: 'Baltistan', body: 'In Skardu and Shigar, butter tea is part of daily life, and buckwheat appears in pancakes and breads. Hearty soups suit the cold evenings.' },
      { heading: 'Eat where people live', body: 'Small family cafés and homestays usually cook the most local food. Ask what is seasonal and you will eat better than from any menu.' },
    ],
    pullQuote: 'Ask what is seasonal and you will eat better than from any menu.',
  },
];


export const STORY_CATEGORIES = [
  { id: 'heritage', label: 'Heritage & architecture' },
  { id: 'food', label: 'Food' },
  { id: 'festivals', label: 'Festivals & traditions' },
  { id: 'road-trips', label: 'Road trips' },
  { id: 'nature', label: 'Nature & outdoors' },
  { id: 'hidden-gems', label: 'Hidden gems' },
  { id: 'responsible', label: 'Responsible travel' },
  { id: 'photography', label: 'Photography' },
];

