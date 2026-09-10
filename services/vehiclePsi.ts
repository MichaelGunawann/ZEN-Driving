export type VehiclePsiEntry = {
  brand: string;
  model: string;
  aliases?: string[];
  yearFrom: number;
  yearTo: number;
  psi: number;
};

export type VehiclePsiMatch = {
  psi: number;
  label: string;
  confidence: number;
};

// Curated local baseline for common passenger vehicles in Indonesia.
// Always let users verify the final value against the door placard or owner manual.
export const VEHICLE_PSI_DATABASE: VehiclePsiEntry[] = [
  { brand: 'Toyota', model: 'Agya', yearFrom: 2013, yearTo: 2026, psi: 32 },
  { brand: 'Toyota', model: 'Avanza', aliases: ['Grand Avanza'], yearFrom: 2004, yearTo: 2021, psi: 33 },
  { brand: 'Toyota', model: 'Avanza', aliases: ['All New Avanza'], yearFrom: 2022, yearTo: 2026, psi: 33 },
  { brand: 'Toyota', model: 'Calya', yearFrom: 2016, yearTo: 2026, psi: 32 },
  { brand: 'Toyota', model: 'Camry', yearFrom: 2012, yearTo: 2026, psi: 33 },
  { brand: 'Toyota', model: 'Corolla Altis', aliases: ['Altis'], yearFrom: 2010, yearTo: 2026, psi: 33 },
  { brand: 'Toyota', model: 'Fortuner', yearFrom: 2005, yearTo: 2026, psi: 35 },
  { brand: 'Toyota', model: 'Hilux', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Toyota', model: 'Innova', aliases: ['Kijang Innova'], yearFrom: 2004, yearTo: 2022, psi: 33 },
  { brand: 'Toyota', model: 'Innova Zenix', aliases: ['Zenix'], yearFrom: 2022, yearTo: 2026, psi: 33 },
  { brand: 'Toyota', model: 'Raize', yearFrom: 2021, yearTo: 2026, psi: 33 },
  { brand: 'Toyota', model: 'Rush', yearFrom: 2006, yearTo: 2026, psi: 33 },
  { brand: 'Toyota', model: 'Veloz', aliases: ['Avanza Veloz'], yearFrom: 2011, yearTo: 2026, psi: 33 },
  { brand: 'Toyota', model: 'Yaris', yearFrom: 2006, yearTo: 2026, psi: 32 },

  { brand: 'Daihatsu', model: 'Ayla', yearFrom: 2013, yearTo: 2026, psi: 32 },
  { brand: 'Daihatsu', model: 'Gran Max', aliases: ['Granmax'], yearFrom: 2007, yearTo: 2026, psi: 36 },
  { brand: 'Daihatsu', model: 'Luxio', yearFrom: 2009, yearTo: 2026, psi: 35 },
  { brand: 'Daihatsu', model: 'Rocky', yearFrom: 2021, yearTo: 2026, psi: 33 },
  { brand: 'Daihatsu', model: 'Sigra', yearFrom: 2016, yearTo: 2026, psi: 32 },
  { brand: 'Daihatsu', model: 'Sirion', yearFrom: 2007, yearTo: 2026, psi: 32 },
  { brand: 'Daihatsu', model: 'Terios', yearFrom: 2006, yearTo: 2026, psi: 33 },
  { brand: 'Daihatsu', model: 'Xenia', aliases: ['Great New Xenia'], yearFrom: 2004, yearTo: 2026, psi: 33 },

  { brand: 'Honda', model: 'Accord', yearFrom: 2010, yearTo: 2026, psi: 33 },
  { brand: 'Honda', model: 'BR-V', aliases: ['BRV'], yearFrom: 2016, yearTo: 2026, psi: 33 },
  { brand: 'Honda', model: 'Brio', yearFrom: 2012, yearTo: 2026, psi: 32 },
  { brand: 'Honda', model: 'City', yearFrom: 2010, yearTo: 2026, psi: 32 },
  { brand: 'Honda', model: 'Civic', yearFrom: 2010, yearTo: 2026, psi: 33 },
  { brand: 'Honda', model: 'CR-V', aliases: ['CRV'], yearFrom: 2010, yearTo: 2026, psi: 34 },
  { brand: 'Honda', model: 'HR-V', aliases: ['HRV'], yearFrom: 2015, yearTo: 2026, psi: 33 },
  { brand: 'Honda', model: 'Jazz', yearFrom: 2004, yearTo: 2021, psi: 32 },
  { brand: 'Honda', model: 'Mobilio', yearFrom: 2014, yearTo: 2026, psi: 33 },
  { brand: 'Honda', model: 'WR-V', aliases: ['WRV'], yearFrom: 2022, yearTo: 2026, psi: 33 },

  { brand: 'Suzuki', model: 'APV', yearFrom: 2004, yearTo: 2026, psi: 35 },
  { brand: 'Suzuki', model: 'Baleno', yearFrom: 2017, yearTo: 2026, psi: 32 },
  { brand: 'Suzuki', model: 'Carry', yearFrom: 2010, yearTo: 2026, psi: 36 },
  { brand: 'Suzuki', model: 'Ertiga', yearFrom: 2012, yearTo: 2026, psi: 33 },
  { brand: 'Suzuki', model: 'Grand Vitara', aliases: ['Vitara'], yearFrom: 2010, yearTo: 2026, psi: 33 },
  { brand: 'Suzuki', model: 'Ignis', yearFrom: 2017, yearTo: 2026, psi: 32 },
  { brand: 'Suzuki', model: 'Jimny', yearFrom: 2019, yearTo: 2026, psi: 35 },
  { brand: 'Suzuki', model: 'S-Presso', aliases: ['Spresso'], yearFrom: 2022, yearTo: 2026, psi: 32 },
  { brand: 'Suzuki', model: 'Swift', yearFrom: 2005, yearTo: 2026, psi: 32 },
  { brand: 'Suzuki', model: 'XL7', aliases: ['XL-7'], yearFrom: 2020, yearTo: 2026, psi: 33 },

  { brand: 'Mitsubishi', model: 'L300', aliases: ['Colt L300'], yearFrom: 2010, yearTo: 2026, psi: 36 },
  { brand: 'Mitsubishi', model: 'Mirage', yearFrom: 2012, yearTo: 2020, psi: 32 },
  { brand: 'Mitsubishi', model: 'Outlander Sport', yearFrom: 2012, yearTo: 2020, psi: 33 },
  { brand: 'Mitsubishi', model: 'Pajero Sport', aliases: ['Pajero'], yearFrom: 2009, yearTo: 2026, psi: 35 },
  { brand: 'Mitsubishi', model: 'Triton', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Mitsubishi', model: 'Xpander', yearFrom: 2017, yearTo: 2026, psi: 33 },
  { brand: 'Mitsubishi', model: 'Xpander Cross', yearFrom: 2019, yearTo: 2026, psi: 33 },

  { brand: 'Nissan', model: 'Grand Livina', aliases: ['Livina'], yearFrom: 2007, yearTo: 2026, psi: 33 },
  { brand: 'Nissan', model: 'Juke', yearFrom: 2011, yearTo: 2020, psi: 33 },
  { brand: 'Nissan', model: 'Kicks', yearFrom: 2020, yearTo: 2026, psi: 33 },
  { brand: 'Nissan', model: 'Magnite', yearFrom: 2020, yearTo: 2026, psi: 33 },
  { brand: 'Nissan', model: 'March', yearFrom: 2010, yearTo: 2020, psi: 32 },
  { brand: 'Nissan', model: 'Serena', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Nissan', model: 'Terra', yearFrom: 2018, yearTo: 2026, psi: 35 },
  { brand: 'Nissan', model: 'X-Trail', aliases: ['XTrail'], yearFrom: 2010, yearTo: 2026, psi: 33 },

  { brand: 'Hyundai', model: 'Creta', yearFrom: 2021, yearTo: 2026, psi: 33 },
  { brand: 'Hyundai', model: 'Ioniq 5', aliases: ['Ioniq5'], yearFrom: 2022, yearTo: 2026, psi: 35 },
  { brand: 'Hyundai', model: 'Kona', yearFrom: 2019, yearTo: 2026, psi: 33 },
  { brand: 'Hyundai', model: 'Palisade', yearFrom: 2020, yearTo: 2026, psi: 35 },
  { brand: 'Hyundai', model: 'Santa Fe', aliases: ['SantaFe'], yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Hyundai', model: 'Stargazer', yearFrom: 2022, yearTo: 2026, psi: 33 },
  { brand: 'Hyundai', model: 'Staria', yearFrom: 2021, yearTo: 2026, psi: 35 },

  { brand: 'Kia', model: 'Carens', yearFrom: 2022, yearTo: 2026, psi: 33 },
  { brand: 'Kia', model: 'Carnival', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Kia', model: 'Picanto', yearFrom: 2010, yearTo: 2026, psi: 32 },
  { brand: 'Kia', model: 'Rio', yearFrom: 2010, yearTo: 2026, psi: 32 },
  { brand: 'Kia', model: 'Seltos', yearFrom: 2020, yearTo: 2026, psi: 33 },
  { brand: 'Kia', model: 'Sonet', yearFrom: 2020, yearTo: 2026, psi: 33 },

  { brand: 'Mazda', model: 'Mazda2', aliases: ['2'], yearFrom: 2010, yearTo: 2026, psi: 32 },
  { brand: 'Mazda', model: 'Mazda3', aliases: ['3'], yearFrom: 2010, yearTo: 2026, psi: 33 },
  { brand: 'Mazda', model: 'BT-50', aliases: ['BT50'], yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Mazda', model: 'CX-3', aliases: ['CX3'], yearFrom: 2017, yearTo: 2026, psi: 33 },
  { brand: 'Mazda', model: 'CX-30', aliases: ['CX30'], yearFrom: 2020, yearTo: 2026, psi: 33 },
  { brand: 'Mazda', model: 'CX-5', aliases: ['CX5'], yearFrom: 2012, yearTo: 2026, psi: 34 },
  { brand: 'Mazda', model: 'CX-8', aliases: ['CX8'], yearFrom: 2019, yearTo: 2026, psi: 35 },
  { brand: 'Mazda', model: 'CX-9', aliases: ['CX9'], yearFrom: 2010, yearTo: 2026, psi: 35 },

  { brand: 'Wuling', model: 'Air EV', aliases: ['AirEV'], yearFrom: 2022, yearTo: 2026, psi: 35 },
  { brand: 'Wuling', model: 'Almaz', yearFrom: 2019, yearTo: 2026, psi: 35 },
  { brand: 'Wuling', model: 'Binguo EV', aliases: ['Binguo'], yearFrom: 2023, yearTo: 2026, psi: 35 },
  { brand: 'Wuling', model: 'Cloud EV', aliases: ['Cloud'], yearFrom: 2024, yearTo: 2026, psi: 35 },
  { brand: 'Wuling', model: 'Confero', yearFrom: 2017, yearTo: 2026, psi: 33 },
  { brand: 'Wuling', model: 'Cortez', yearFrom: 2018, yearTo: 2026, psi: 33 },
  { brand: 'Wuling', model: 'Formo', yearFrom: 2018, yearTo: 2026, psi: 35 },

  { brand: 'Chery', model: 'Omoda 5', aliases: ['Omoda5'], yearFrom: 2023, yearTo: 2026, psi: 35 },
  { brand: 'Chery', model: 'Omoda E5', aliases: ['OmodaE5'], yearFrom: 2024, yearTo: 2026, psi: 35 },
  { brand: 'Chery', model: 'Tiggo 7 Pro', aliases: ['Tiggo7'], yearFrom: 2022, yearTo: 2026, psi: 35 },
  { brand: 'Chery', model: 'Tiggo 8 Pro', aliases: ['Tiggo8'], yearFrom: 2022, yearTo: 2026, psi: 35 },

  { brand: 'Isuzu', model: 'D-Max', aliases: ['Dmax'], yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Isuzu', model: 'MU-X', aliases: ['MUX'], yearFrom: 2014, yearTo: 2026, psi: 35 },
  { brand: 'Isuzu', model: 'Panther', yearFrom: 2000, yearTo: 2021, psi: 35 },
  { brand: 'Isuzu', model: 'Traga', yearFrom: 2018, yearTo: 2026, psi: 36 },

  { brand: 'DFSK', model: 'Gelora', yearFrom: 2020, yearTo: 2026, psi: 36 },
  { brand: 'DFSK', model: 'Glory 560', aliases: ['Glory560'], yearFrom: 2019, yearTo: 2026, psi: 35 },
  { brand: 'DFSK', model: 'Glory 580', aliases: ['Glory580'], yearFrom: 2018, yearTo: 2026, psi: 35 },
  { brand: 'DFSK', model: 'Super Cab', aliases: ['Supercab'], yearFrom: 2017, yearTo: 2026, psi: 36 },

  { brand: 'Ford', model: 'EcoSport', yearFrom: 2014, yearTo: 2021, psi: 32 },
  { brand: 'Ford', model: 'Everest', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Ford', model: 'Fiesta', yearFrom: 2010, yearTo: 2019, psi: 32 },
  { brand: 'Ford', model: 'Focus', yearFrom: 2010, yearTo: 2019, psi: 33 },
  { brand: 'Ford', model: 'Ranger', yearFrom: 2010, yearTo: 2026, psi: 35 },

  { brand: 'MG', model: '4 EV', aliases: ['MG4'], yearFrom: 2023, yearTo: 2026, psi: 35 },
  { brand: 'MG', model: 'HS', yearFrom: 2020, yearTo: 2026, psi: 35 },
  { brand: 'MG', model: 'VS', yearFrom: 2023, yearTo: 2026, psi: 33 },
  { brand: 'MG', model: 'ZS', yearFrom: 2020, yearTo: 2026, psi: 33 },

  { brand: 'BYD', model: 'Atto 3', aliases: ['Atto3'], yearFrom: 2024, yearTo: 2026, psi: 36 },
  { brand: 'BYD', model: 'Dolphin', yearFrom: 2024, yearTo: 2026, psi: 36 },
  { brand: 'BYD', model: 'M6', yearFrom: 2024, yearTo: 2026, psi: 36 },
  { brand: 'BYD', model: 'Seal', yearFrom: 2024, yearTo: 2026, psi: 36 },

  { brand: 'Lexus', model: 'ES', aliases: ['ES250', 'ES300h'], yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Lexus', model: 'NX', aliases: ['NX200', 'NX300', 'NX350'], yearFrom: 2015, yearTo: 2026, psi: 35 },
  { brand: 'Lexus', model: 'RX', aliases: ['RX300', 'RX350'], yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Lexus', model: 'UX', aliases: ['UX200', 'UX300e'], yearFrom: 2019, yearTo: 2026, psi: 35 },

  { brand: 'Mercedes-Benz', model: 'A-Class', aliases: ['A Class', 'A200'], yearFrom: 2010, yearTo: 2026, psi: 33 },
  { brand: 'Mercedes-Benz', model: 'C-Class', aliases: ['C Class', 'C200', 'C300'], yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Mercedes-Benz', model: 'E-Class', aliases: ['E Class', 'E200', 'E300'], yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Mercedes-Benz', model: 'GLA', yearFrom: 2014, yearTo: 2026, psi: 35 },
  { brand: 'Mercedes-Benz', model: 'GLC', yearFrom: 2015, yearTo: 2026, psi: 35 },

  { brand: 'BMW', model: '3 Series', aliases: ['320i', '330i'], yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'BMW', model: '5 Series', aliases: ['520i', '530i'], yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'BMW', model: 'X1', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'BMW', model: 'X3', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'BMW', model: 'X5', yearFrom: 2010, yearTo: 2026, psi: 36 },

  { brand: 'Volkswagen', model: 'Golf', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Volkswagen', model: 'Polo', yearFrom: 2010, yearTo: 2026, psi: 33 },
  { brand: 'Volkswagen', model: 'Tiguan', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Audi', model: 'A3', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Audi', model: 'A4', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Audi', model: 'Q3', yearFrom: 2010, yearTo: 2026, psi: 35 },
  { brand: 'Audi', model: 'Q5', yearFrom: 2010, yearTo: 2026, psi: 35 },
];

export function normalizeVehicleText(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/mercedes\s*benz|mercedes-benz|mercy/g, 'mercedesbenz')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

function distance(a: string, b: string) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        curr[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + cost,
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function similarity(a: string, b: string) {
  const longest = Math.max(a.length, b.length);
  if (!longest) return 1;
  return 1 - distance(a, b) / longest;
}

function modelScore(inputModel: string, entry: VehiclePsiEntry) {
  const input = normalizeVehicleText(inputModel);
  const candidates = [entry.model, ...(entry.aliases ?? [])].map(normalizeVehicleText);
  let best = 0;
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (input === candidate) best = Math.max(best, 1);
    if (input.length >= 3 && candidate.length >= 3 && (input.includes(candidate) || candidate.includes(input))) {
      best = Math.max(best, 0.95);
    }
    best = Math.max(best, similarity(input, candidate));
  }
  return best;
}

function brandScore(inputBrand: string, entryBrand: string) {
  const input = normalizeVehicleText(inputBrand);
  const candidate = normalizeVehicleText(entryBrand);
  if (input === candidate) return 1;
  if (input.length >= 4 && candidate.length >= 4 && (input.includes(candidate) || candidate.includes(input))) {
    return 0.95;
  }
  return similarity(input, candidate);
}

export function findVehiclePsiMatch(params: {
  brand: string;
  model?: string;
  year?: number | string;
}): VehiclePsiMatch | null {
  const brand = normalizeVehicleText(params.brand);
  const model = params.model?.trim() ?? '';
  const year = Number(params.year);
  if (!brand || !model || !Number.isFinite(year)) return null;

  const matches = VEHICLE_PSI_DATABASE
    .filter((entry) => brandScore(brand, entry.brand) >= 0.8)
    .filter((entry) => year >= entry.yearFrom && year <= entry.yearTo)
    .map((entry) => ({ entry, score: modelScore(model, entry) }))
    .filter((item) => item.score >= 0.78)
    .sort((a, b) => b.score - a.score);

  const best = matches[0];
  if (!best) return null;
  return {
    psi: best.entry.psi,
    label: `${best.entry.brand} ${best.entry.model} ${best.entry.yearFrom}-${best.entry.yearTo}`,
    confidence: best.score,
  };
}
