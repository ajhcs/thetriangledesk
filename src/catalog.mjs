export const catalogDate = '2026-12-01';

export const counties = {
  orange: { name: 'Orange', place: 'Chapel Hill' },
  durham: { name: 'Durham', place: 'Durham and Research Triangle Park' },
  wake: { name: 'Wake', place: 'Raleigh, Cary, and Research Triangle Park' },
};

export const institutions = {
  duke: { name: 'Duke University', short: 'Duke', county: 'durham', url: 'https://www.duke.edu/' },
  unc: { name: 'UNC–Chapel Hill', short: 'UNC', county: 'orange', url: 'https://www.unc.edu/' },
  'nc-state': { name: 'NC State University', short: 'NC State', county: 'wake', url: 'https://www.ncsu.edu/' },
  rti: { name: 'RTI International', short: 'RTI', county: 'durham', url: 'https://www.rti.org/' },
  'nc-dhhs': { name: 'NC Department of Health and Human Services', short: 'NC DHHS', url: 'https://www.ncdhhs.gov/' },
  'durham-public-health': { name: 'Durham County Department of Public Health', short: 'Durham County Public Health', county: 'durham', url: 'https://dconc.gov/Public-Health' },
  'orange-health': { name: 'Orange County Health Department', short: 'Orange County Health', county: 'orange', url: 'https://orangecountync.gov/204/Health' },
  'live-well-wake': { name: 'Live Well Wake', short: 'Live Well Wake', county: 'wake', url: 'https://livewellwake.org/' },
};

export const topics = {
  'clinical-care': 'Clinical care',
  'public-health': 'Public health',
  'medical-imaging': 'Medical imaging',
  'rehabilitation': 'Rehabilitation and accessibility',
  'cardiovascular': 'Cardiovascular health',
  'cancer': 'Cancer research',
  'osteoarthritis': 'Osteoarthritis',
  'research-methods': 'Research methods',
  'digital-health': 'Digital health',
  'community-health': 'Community health',
};

export const kinds = {
  publication: { name: 'Publications', singular: 'Publication', nav: 'Publications', date: 'Published', path: '/discover/publications/' },
  project: { name: 'Software projects', singular: 'Software project', nav: 'Software', date: 'Released', path: '/discover/software/' },
  study: { name: 'Clinical studies', singular: 'Clinical study', nav: 'Studies', date: 'First posted', path: '/discover/studies/' },
  dataset: { name: 'Research datasets', singular: 'Research dataset', date: 'Published', path: '/discover/datasets/' },
  'regional-data': { name: 'Regional datasets', singular: 'Regional dataset', date: 'Edition', path: '/discover/regional-data/' },
};
