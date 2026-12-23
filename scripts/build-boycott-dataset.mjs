import fs from 'node:fs';
import path from 'node:path';

const INPUT = 'C:/Users/Lasani/.gemini/antigravity/brain/bc977eb0-782c-4ced-a2dd-d2359a70b6e0/scratch/tfp_consumer.json';
const OUT = 'c:/Users/Lasani/projects/Taffarus/src/modules/tadabbur/halal-scanner/data/boycottNormalized.json';

const raw = JSON.parse(fs.readFileSync(INPUT, 'utf8'));

function cleanReason(md) {
  if (!md || typeof md !== 'string') return '';
  // Remove footnote defs, footnote markers, markdown bold/links, collapse whitespace
  const withoutFootnotes = md
    .replace(/\n\[\^[^\]]+\]:.*$/gms, '')
    .replace(/\[\^[^\]]+\]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#+\s+.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!withoutFootnotes) return '';
  // Take up to first 2 concise sentences capped cleanly around 200 chars
  const parts = withoutFootnotes.match(/[^.!?]+[.!?]+/g) || [withoutFootnotes];
  let out = parts[0].trim();
  if (out.length < 70 && parts[1]) out = `${out} ${parts[1].trim()}`;
  if (out.length > 220) {
    out = out.slice(0, 217).replace(/\s+\S*$/, '') + '…';
  }
  return out;
}

function titleCaseAlt(id) {
  const map = {
    ulker: 'Ülker',
    tadelle: 'Tadelle',
    cola_next: 'Cola Next',
    gourmet_cola: 'Gourmet Cola',
    pakola: 'Pakola',
    amrat_cola: 'Amrat Cola',
    mecca_cola: 'Mecca Cola',
    zamzam_cola: 'Zamzam Cola',
    barbican: 'Barbican',
    fritz_kola: 'Fritz-Kola',
    jarritos: 'Jarritos',
    troy: 'TROY',
    almarai: 'Almarai',
    ahmad_tea: 'Ahmad Tea',
    wardah: 'Wardah',
    lc_waikiki: 'LC Waikiki',
    albaik: 'AlBaik',
    lenovo: 'Lenovo',
    asus: 'Asus',
    framework: 'Framework',
    eti: 'ETİ',
    konya_seker: 'Torku',
    torku: 'Torku',
    palestine_cola: 'Palestine Cola',
    salaam_cola: 'Salaam Cola',
    gazacola: 'Gaza Cola',
  };
  if (map[id]) return map[id];
  return String(id || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

const KNOWN_PK_BY_PARENT = {
  'the-coca-cola-company': ['Cola Next', 'Gourmet Cola', 'Pakola', 'Amrat Cola', 'Fizup Next', 'Shezan Fizz'],
  'coca-cola': ['Cola Next', 'Gourmet Cola', 'Pakola', 'Amrat Cola', 'Fizup Next', 'Shezan Fizz'],
  'pepsico': ['Cola Next', 'Gourmet Cola', 'Pakola', 'Amrat Cola', 'Fizup Next', 'Kurleez', 'Super Crisp', 'Oye Hoye', 'Kolson Slanty'],
  'nestle': ["Olper's", 'Nurpur', 'PreMa Milk', 'Tapal Danedar', 'National Noodles'],
  'nestle-sa': ["Olper's", 'Nurpur', 'PreMa Milk', 'Tapal Danedar', 'National Noodles'],
  'unilever': ['Sufi Soap', 'Tibet Soap', 'Saeed Ghani', 'Tapal Tea', 'Hico Ice Cream'],
  'unilever-plc': ['Sufi Soap', 'Tibet Soap', 'Saeed Ghani', 'Tapal Tea', 'Hico Ice Cream'],
  'loreal': ['Saeed Ghani', 'Hemani Herbals', 'Conatural', 'Organic Traveller'],
  'loreal-group': ['Saeed Ghani', 'Hemani Herbals', 'Conatural', 'Organic Traveller'],
  'mondelez-international-inc': ['Peek Freans', 'Bisconni', 'Candyland', 'Hilal Foods'],
  'mars-inc': ['Candyland', 'Chili Mili', 'Novita', 'Hilal Foods'],
  'mcdonalds': ['Cheezious', 'Kababjees Fried Chicken', 'Johnny & Jugnu', 'Howdy', 'Ranchers'],
  'mcdonald-s': ['Cheezious', 'Kababjees Fried Chicken', 'Johnny & Jugnu', 'Howdy', 'Ranchers'],
  'yum-brands': ['Cheezious', 'Kababjees Fried Chicken', 'Johnny & Jugnu', 'Howdy', 'Ranchers'],
  'kfc': ['Kababjees Fried Chicken', 'Cheezious', 'Johnny & Jugnu'],
  'starbucks': ['Espresso PK', 'Mocca Coffee', 'Gloria Jean’s PK', 'Second Cup PK'],
  'inditex': ['Khaadi', 'J. (Junaid Jamshed)', 'Outfitters', 'Sapphire'],
  'puma': ['Servis', 'Ndure', 'Bata PK', 'CA Sports'],
  'procter-gamble': ['Sufi Soap', 'Tibet', 'Bonus', 'Brite', 'Express Power'],
  'colgate-palmolive': ['Medicam', 'Dentonic', 'Forhans'],
  'johnson-johnson': ['Saeed Ghani', 'Hemani Herbals', 'Shield Baby'],
  'danone': ["Olper's", 'Nurpur', 'PreMa', 'Haleeb'],
  'kraft-heinz': ['National Foods', 'Shan Foods', 'Mitchell’s', 'Shangrila'],
  'kelloggs': ['Fauji Cereals', 'NutriLov'],
  'booking-holdings': ['Bookme.pk', 'Sastaticket.pk'],
  'airbnb': ['Bookme.pk', 'Sastaticket.pk'],
};

const KNOWN_INTL_BY_PARENT = {
  'the-coca-cola-company': ['Mecca Cola', 'Zamzam Cola', 'Barbican', 'Palestine Cola'],
  'coca-cola': ['Mecca Cola', 'Zamzam Cola', 'Barbican', 'Palestine Cola'],
  'pepsico': ['Mecca Cola', 'Zamzam Cola', 'Chips Oman', 'Ülker'],
  'nestle': ['Almarai', 'Ülker', 'Torku'],
  'nestle-sa': ['Almarai', 'Ülker', 'Torku'],
  'unilever': ['Ahmad Tea', 'Dalan'],
  'loreal': ['Wardah', 'Farmasi'],
  'hp': ['Lenovo', 'Asus', 'Framework'],
  'hp-inc': ['Lenovo', 'Asus', 'Framework'],
  'hewlett-packard': ['Lenovo', 'Asus', 'Framework'],
  'intel': ['AMD', 'Qualcomm'],
  'mcdonalds': ['AlBaik'],
  'yum-brands': ['AlBaik'],
  'inditex': ['LC Waikiki'],
  'booking-holdings': ['HalalBooking', 'Almosafer'],
  'airbnb': ['HalalBooking', 'Almosafer'],
};

const FAMOUS_IDS = new Set([
  'coca-cola', 'coca_cola', 'pepsi', 'pepsico', 'sprite', 'fanta', '7up', '7-up', 'mountain-dew',
  'lays', 'doritos', 'cheetos', 'kurkure', 'aquafina', 'dasani', 'sting', 'mirinda',
  'nestle', 'nescafe', 'kitkat', 'maggi', 'milo', 'nido', 'cerelac', 'pure-life',
  'unilever', 'knorr', 'lipton', 'lux', 'lifebuoy', 'dove', 'sunsilk', 'surf-excel', 'vaseline', 'walls', 'cornetto', 'magnum',
  'loreal', 'garnier', 'maybelline', 'cerave',
  'mcdonalds', 'kfc', 'starbucks', 'burger-king', 'pizza-hut', 'dominos', 'subway', 'papa-johns',
  'zara', 'puma', 'adidas', 'nike', 'hp', 'intel', 'apple', 'dell', 'siemens',
  'booking', 'booking-com', 'airbnb', 'expedia', 'carrefour', 'sodastream', 'colgate', 'pampers', 'gillette', 'head-shoulders', 'pantene', 'ariel', 'tide',
  'snickers', 'mars', 'twix', 'bounty', 'kit-kat', 'oreo', 'cadbury', 'toblerone', 'tang', 'pringles', 'kelloggs', 'heinz', 'kraft', 'danone', 'evian',
]);

// Build normalized parents table
const parents = {};
for (const [pid, comp] of Object.entries(raw.companies || {})) {
  const reason = cleanReason(comp.description);
  if (!reason) continue;
  parents[pid] = {
    id: pid,
    name: comp.name || pid,
    hq: '',
    tier: FAMOUS_IDS.has(pid) ? 1 : 2,
    link_type: 'parent',
    reason,
    source_url: 'https://github.com/TechForPalestine/boycott-israeli-consumer-goods-dataset',
  };
}

// Normalize brands table (pointing to parent_id when available)
const brands = [];
const seenIds = new Set();

for (const [bid, b] of Object.entries(raw.brands || {})) {
  const status = String(b.status || '').toLowerCase();
  if (status && status !== 'avoid' && status !== 'boycott') continue;

  const ownerStakeholder = (b.stakeholders || []).find((s) => s.type === 'owner') || (b.stakeholders || [])[0];
  let parentId = ownerStakeholder?.id && parents[ownerStakeholder.id] ? ownerStakeholder.id : '';

  if (!parentId) {
    const clean = cleanReason(b.description);
    if (!clean) continue;
    parents[bid] = {
      id: bid,
      name: b.name || bid,
      hq: '',
      tier: FAMOUS_IDS.has(bid) ? 1 : 2,
      link_type: Array.isArray(b.reasons) && b.reasons[0] ? b.reasons[0] : 'boycott',
      reason: clean,
      source_url: 'https://github.com/TechForPalestine/boycott-israeli-consumer-goods-dataset',
    };
    parentId = bid;
  }

  const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const isSnack = /lay|dorito|cheeto|kurkure|baken|ruffle|frito|tostito|sun ?chips|pringles/.test(normName(b.name || bid));
  const isDrink = /pepsi|7up|mirinda|dew|sting|coca|coke|sprite|fanta|schweppes|fuze|minute/.test(normName(b.name || bid));

  const pkSet = new Set();
  const intlSet = new Set();
  const normB = normName(b.name || bid);
  if (parentId === 'pepsico') {
    if (isSnack) {
      ['Kurleez', 'Super Crisp', 'Oye Hoye', 'Kolson Slanty', 'Knock Out'].forEach((x) => pkSet.add(x));
      ['Chips Oman', 'Ülker Krispi'].forEach((x) => intlSet.add(x));
    } else if (isDrink) {
      ['Cola Next', 'Gourmet Cola', 'Pakola', 'Amrat Cola', 'Fizup Next'].forEach((x) => pkSet.add(x));
      ['Mecca Cola', 'Zamzam Cola', 'Barbican'].forEach((x) => intlSet.add(x));
    }
  } else if (/^cocacola$|^coke$|^sprite$|^fanta$|^minutemaid$|^schweppes$/.test(normB)) {
    ['Cola Next', 'Gourmet Cola', 'Pakola', 'Amrat Cola', 'Fizup Next', 'Shezan Fizz'].forEach((x) => pkSet.add(x));
    ['Mecca Cola', 'Zamzam Cola', 'Barbican', 'Palestine Cola'].forEach((x) => intlSet.add(x));
  } else if (/^bookingcom$|^booking$/.test(normB)) {
    ['Bookme.pk', 'Sastaticket.pk'].forEach((x) => pkSet.add(x));
    ['HalalBooking', 'Almosafer'].forEach((x) => intlSet.add(x));
  } else if (/^kfc$/.test(normB)) {
    ['Kababjees Fried Chicken', 'Cheezious', 'Johnny & Jugnu'].forEach((x) => pkSet.add(x));
    ['AlBaik'].forEach((x) => intlSet.add(x));
  } else {
    (KNOWN_PK_BY_PARENT[parentId] || []).forEach((x) => pkSet.add(x));
    (KNOWN_PK_BY_PARENT[bid] || []).forEach((x) => pkSet.add(x));
    (KNOWN_INTL_BY_PARENT[parentId] || []).forEach((x) => intlSet.add(x));
    (KNOWN_INTL_BY_PARENT[bid] || []).forEach((x) => intlSet.add(x));
  }
  for (const altId of b.alternatives || []) {
    const name = titleCaseAlt(altId);
    if (name && !pkSet.has(name)) intlSet.add(name);
  }

  let logoUrl = '';
  if (typeof b.logo_url === 'string' && /^https:\/\//i.test(b.logo_url)) {
    logoUrl = b.logo_url;
  }

  const famous = FAMOUS_IDS.has(bid) || FAMOUS_IDS.has(parentId);
  const nameKey = normName(b.name || bid);
  if (seenIds.has(nameKey)) continue;
  seenIds.add(nameKey);
  brands.push({
    id: bid,
    name: b.name || bid,
    parent_id: parentId,
    logo_url: logoUrl,
    alternatives_pk: Array.from(pkSet),
    alternatives_intl: Array.from(intlSet),
    tier: famous ? 1 : 2,
    is_famous: famous,
  });
}

// Ensure core global BDS/famous brands missing or named differently in TFP are guaranteed present
const EXTRA_CORE = [
  {
    id: 'coca-cola',
    name: 'Coca-Cola',
    parent_id: 'the-coca-cola-company',
    parent_reason: 'Operates a bottling facility in Atarot industrial zone, an illegal settlement in occupied East Jerusalem.',
    parent_name: 'The Coca-Cola Company',
    logo_url: 'https://logo.clearbit.com/coca-cola.com',
    pk: ['Cola Next', 'Gourmet Cola', 'Pakola', 'Amrat Cola', 'Fizup Next', 'Shezan Fizz'],
    intl: ['Mecca Cola', 'Zamzam Cola', 'Barbican', 'Palestine Cola'],
  },
  {
    id: 'pepsi',
    name: 'Pepsi',
    parent_id: 'pepsico',
    parent_reason: 'Acquired Israeli company SodaStream for $3.2B and holds 50% ownership of Sabra with Strauss Group.',
    parent_name: 'PepsiCo',
    logo_url: 'https://logo.clearbit.com/pepsi.com',
    pk: ['Cola Next', 'Gourmet Cola', 'Pakola', 'Amrat Cola', 'Fizup Next'],
    intl: ['Mecca Cola', 'Zamzam Cola', 'Barbican'],
  },
  {
    id: 'lays',
    name: "Lay's",
    parent_id: 'pepsico',
    parent_reason: 'Owned by PepsiCo, which acquired Israeli company SodaStream for $3.2B.',
    parent_name: 'PepsiCo',
    logo_url: 'https://logo.clearbit.com/lays.com',
    pk: ['Kurleez', 'Super Crisp', 'Oye Hoye', 'Kolson Slanty', 'Knock Out'],
    intl: ['Chips Oman', 'Ülker Krispi'],
  },
  {
    id: 'booking-com',
    name: 'Booking.com',
    parent_id: 'booking-holdings',
    parent_reason: 'Listed in the UN OHCHR database for listing rentals in illegal West Bank settlements.',
    parent_name: 'Booking Holdings',
    logo_url: 'https://logo.clearbit.com/booking.com',
    pk: ['Bookme.pk', 'Sastaticket.pk'],
    intl: ['HalalBooking', 'Almosafer'],
  },
  {
    id: 'airbnb',
    name: 'Airbnb',
    parent_id: 'airbnb',
    parent_reason: 'Listed in the UN OHCHR database for listing properties in illegal West Bank settlements.',
    parent_name: 'Airbnb Inc.',
    logo_url: 'https://logo.clearbit.com/airbnb.com',
    pk: ['Bookme.pk', 'Sastaticket.pk'],
    intl: ['HalalBooking', 'Almosafer'],
  },
  {
    id: 'hp',
    name: 'HP',
    parent_id: 'hp-inc',
    parent_reason: 'Supplies servers and biometric IT infrastructure used at Israeli checkpoints and registries.',
    parent_name: 'HP Inc. / HPE',
    logo_url: 'https://logo.clearbit.com/hp.com',
    pk: [],
    intl: ['Lenovo', 'Asus', 'Framework'],
  },
  {
    id: 'intel',
    name: 'Intel',
    parent_id: 'intel',
    parent_reason: 'Operates major semiconductor fabs and R&D campuses inside Israel.',
    parent_name: 'Intel Corporation',
    logo_url: 'https://logo.clearbit.com/intel.com',
    pk: [],
    intl: ['AMD', 'Qualcomm'],
  },
  {
    id: 'mcdonalds',
    name: "McDonald's",
    parent_id: 'mcdonalds',
    parent_reason: 'McDonald’s Israel supplied free meals to Israeli military forces.',
    parent_name: "McDonald's Corp.",
    logo_url: 'https://logo.clearbit.com/mcdonalds.com',
    pk: ['Cheezious', 'Kababjees Fried Chicken', 'Johnny & Jugnu', 'Howdy', 'Ranchers'],
    intl: ['AlBaik'],
  },
  {
    id: 'kfc',
    name: 'KFC',
    parent_id: 'yum-brands',
    parent_reason: 'Owned by Yum! Brands, which invests in Israeli technology startups.',
    parent_name: 'Yum! Brands',
    logo_url: 'https://logo.clearbit.com/kfc.com',
    pk: ['Kababjees Fried Chicken', 'Cheezious', 'Johnny & Jugnu'],
    intl: ['AlBaik'],
  },
];

for (const e of EXTRA_CORE) {
  if (!parents[e.parent_id]) {
    parents[e.parent_id] = {
      id: e.parent_id,
      name: e.parent_name,
      hq: '',
      tier: 1,
      link_type: 'priority',
      reason: e.parent_reason,
      source_url: 'https://bdsmovement.net',
    };
  }
  const eKey = String(e.name || e.id).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!seenIds.has(eKey)) {
    brands.push({
      id: e.id,
      name: e.name,
      parent_id: e.parent_id,
      logo_url: e.logo_url,
      alternatives_pk: e.pk,
      alternatives_intl: e.intl,
      tier: 1,
      is_famous: true,
    });
    seenIds.add(eKey);
  }
}

// Sort: famous first, then alphabetical
brands.sort((a, b) => {
  if (a.is_famous !== b.is_famous) return a.is_famous ? -1 : 1;
  return a.name.localeCompare(b.name);
});

// Known GS1 prefixes (first 3-5 digits) for instant offline lookup
const gtin_cache = {
  '729': { brand_id: '', name: 'Israeli Registered Barcode (GS1 729)', prefix: true },
  '5449': { brand_id: 'coca-cola', name: 'Coca-Cola', prefix: true },
  '0490': { brand_id: 'coca-cola', name: 'Coca-Cola', prefix: true },
  '0120': { brand_id: 'pepsi', name: 'Pepsi', prefix: true },
  '0284': { brand_id: 'lays', name: "Lay's", prefix: true },
  '7613': { brand_id: 'nestle', name: 'Nestlé', prefix: true },
  '8712': { brand_id: 'unilever', name: 'Unilever', prefix: true },
  '8714': { brand_id: 'unilever', name: 'Unilever', prefix: true },
  '3600': { brand_id: 'loreal', name: "L'Oréal", prefix: true },
  '8841': { brand_id: 'hp', name: 'HP', prefix: true },
};

const outObj = {
  version: '2026-12-23',
  parents,
  brands,
  gtin_cache,
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(outObj));
const stat = fs.statSync(OUT);
console.log(`WROTE ${OUT}`);
console.log(`Size: ${(stat.size / 1024).toFixed(1)} KB`);
console.log(`Parents: ${Object.keys(parents).length}`);
console.log(`Brands: ${brands.length} (famous: ${brands.filter((b) => b.is_famous).length})`);
console.log(`Brands with PK alts: ${brands.filter((b) => b.alternatives_pk.length > 0).length}`);
console.log(`Brands with any alts: ${brands.filter((b) => b.alternatives_pk.length > 0 || b.alternatives_intl.length > 0).length}`);
