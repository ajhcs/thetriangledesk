export const catalogDate = '2026-12-05';
export const firstCatalogDate = '2026-12-02';

// County order follows the Triangle from west to east: Chapel Hill, Durham, Raleigh.
export const counties = {
  orange: { name: 'Orange', place: 'Chapel Hill and Carrboro', city: 'Chapel Hill', anchor: 'UNC–Chapel Hill' },
  durham: { name: 'Durham', place: 'Durham and Research Triangle Park', city: 'Durham', anchor: 'Duke University' },
  wake: { name: 'Wake', place: 'Raleigh, Cary, and Research Triangle Park', city: 'Raleigh', anchor: 'NC State University' },
};

// Institutions that appear only in the hand-curated listings. Publication
// institutions come from data/publication-institutions.json.
export const localInstitutions = {
  'live-well-wake': { name: 'Live Well Wake', kind: 'nonprofit', county: 'wake', homepage: 'https://livewellwake.org/' },
};

// Shorter labels for dense lists. Anything not listed uses its full name.
export const shortNames = {
  duke: 'Duke',
  unc: 'UNC–Chapel Hill',
  'nc-state': 'NC State',
  rti: 'RTI International',
  niehs: 'NIEHS',
  nccu: 'NC Central',
  'nc-dhhs': 'NC DHHS',
  epa: 'U.S. EPA',
};

// The publication archive assigns one of these topics to every record.
export const topics = {
  'clinical-care': { name: 'Clinical care', blurb: 'Diagnosis, treatment, surgery, nursing, and the delivery of care.' },
  'public-health': { name: 'Public health', blurb: 'Populations, prevention, policy, environment, and health equity.' },
  'biomedical-sciences': { name: 'Biomedical and life sciences', blurb: 'Molecular, cellular, and organismal biology behind health and disease.' },
  'disease-research': { name: 'Disease research', blurb: 'Cancer, cardiovascular, infectious, and chronic disease studies.' },
  neuroscience: { name: 'Neuroscience', blurb: 'Brain, behavior, cognition, and mental health.' },
  'medical-imaging': { name: 'Medical imaging', blurb: 'Radiology, image analysis, and imaging technology.' },
  'research-data': { name: 'Research data', blurb: 'Methods, cohorts, statistics, registries, and data resources.' },
  rehabilitation: { name: 'Rehabilitation and accessibility', blurb: 'Movement, recovery, assistive technology, and disability.' },
  'other-science': { name: 'Other science', blurb: 'Chemistry, engineering, physics, and other health-adjacent science.' },
};
export const topicByName = Object.fromEntries(Object.entries(topics).map(([id, topic]) => [topic.name, id]));

// Publication formats from the archive, followed by the curated listing kinds.
export const formats = {
  article: { name: 'Article', plural: 'Articles', group: 'publication' },
  review: { name: 'Review', plural: 'Reviews', group: 'publication' },
  'clinical-trial-report': { name: 'Trial report', plural: 'Clinical trial reports', group: 'publication' },
  editorial: { name: 'Editorial', plural: 'Editorials', group: 'publication' },
  letter: { name: 'Letter', plural: 'Letters', group: 'publication' },
  'case-report': { name: 'Case report', plural: 'Case reports', group: 'publication' },
  preprint: { name: 'Preprint', plural: 'Preprints', group: 'publication' },
  'dataset-paper': { name: 'Data paper', plural: 'Data papers', group: 'publication' },
  'conference-abstract': { name: 'Abstract', plural: 'Conference abstracts', group: 'publication' },
  other: { name: 'Publication', plural: 'Other publications', group: 'publication' },
  project: { name: 'Software', plural: 'Software projects', group: 'project' },
  lab: { name: 'Lab or center', plural: 'Labs and centers', group: 'lab' },
  study: { name: 'Clinical study', plural: 'Clinical studies', group: 'study' },
  dataset: { name: 'Dataset', plural: 'Research datasets', group: 'dataset' },
  'regional-data': { name: 'Regional data', plural: 'Regional datasets', group: 'regional-data' },
};

export const kinds = {
  publication: { name: 'Publications', singular: 'Publication', nav: 'Publications', date: 'Published', path: '/discover/publications/' },
  project: { name: 'Software projects', singular: 'Software project', nav: 'Software', date: 'Released', path: '/discover/software/' },
  lab: { name: 'Labs and centers', singular: 'Lab or center', nav: 'Labs', date: 'Published', path: '/discover/labs/' },
  study: { name: 'Clinical studies', singular: 'Clinical study', nav: 'Studies', date: 'First posted', path: '/discover/studies/' },
  dataset: { name: 'Research datasets', singular: 'Research dataset', nav: 'Datasets', date: 'Published', path: '/discover/datasets/' },
  'regional-data': { name: 'Regional datasets', singular: 'Regional dataset', date: 'Edition', path: '/discover/regional-data/' },
};

export const institutionKinds = {
  university: 'University',
  'research institute': 'Research institute',
  'hospital or health system': 'Hospital or health system',
  government: 'Government',
  nonprofit: 'Nonprofit',
  company: 'Company',
};

// MeSH check tags and study-design headings are useful for search but say
// little about what a body of work is about, so profiles leave them out.
export const generalTerms = new Set([
  'Humans', 'Female', 'Male', 'Adult', 'Middle Aged', 'Aged', 'Aged, 80 and over', 'Adolescent', 'Young Adult',
  'Child', 'Child, Preschool', 'Infant', 'Infant, Newborn', 'Animals', 'Mice', 'Rats', 'Mice, Inbred C57BL',
  'Mice, Knockout', 'Pregnancy', 'United States', 'Retrospective Studies', 'Prospective Studies',
  'Cross-Sectional Studies', 'Cohort Studies', 'Longitudinal Studies', 'Follow-Up Studies', 'Case-Control Studies',
  'Treatment Outcome', 'Risk Factors', 'Surveys and Questionnaires', 'Time Factors', 'Prognosis', 'Prevalence',
  'Risk Assessment', 'Incidence', 'Disease Models, Animal', 'Cells, Cultured', 'Cell Line', 'Cell Line, Tumor',
  'Reproducibility of Results', 'Sensitivity and Specificity', 'Logistic Models', 'Odds Ratio', 'Proportional Hazards Models',
  'Severity of Illness Index', 'Age Factors', 'Sex Factors', 'Socioeconomic Factors', 'Multivariate Analysis',
  'Signal Transduction', 'Mutation', 'Phenotype', 'Gene Expression Regulation', 'Algorithms', 'Software',
]);
