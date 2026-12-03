const string = (description, maxLength = 120) => ({ type: 'string', description, minLength: 1, maxLength });
const choice = (...values) => ({ type: 'string', enum: values });
const pagination = (maximum) => ({
  page: { type: 'integer', minimum: 1, maximum },
  limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
});
const county = choice('37063', '37135', '37183');
const dataset = { ...string('Dataset ID returned by triangle_commons_datasets.'), pattern: '^[a-z0-9-]+$' };
const browse = pagination(5000);
const directory = '/api/directory';
const commons = '/api/data/v1';

const tools = [
  {
    name: 'triangle_search_works',
    title: 'Search Triangle research',
    description: 'Search published works, software, registered studies, labs, and datasets connected to the Research Triangle.',
    properties: {
      q: string('Search words or a quoted phrase.', 200),
      group: choice('publication', 'project', 'lab', 'study', 'dataset', 'regional-data'),
      institution: { type: 'array', maxItems: 4, items: string('Triangle Desk institution ID.') },
      county: { type: 'array', maxItems: 3, items: choice('durham', 'orange', 'wake') },
      year: string('Publication year or earlier.'),
      topic: string('Research topic ID from triangle_directory_summary.'),
      format: string('Research format ID from triangle_directory_summary.'),
      term: string('Exact subject heading.'),
      date_from: { ...string('Source date from (YYYY-MM-DD).', 10), pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      date_to: { ...string('Source date through (YYYY-MM-DD).', 10), pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      added_from: { ...string('Directory-added date from (YYYY-MM-DD).', 10), pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      added_to: { ...string('Directory-added date through (YYYY-MM-DD).', 10), pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      sort: choice('newest', 'oldest', 'added', 'title'),
      ...pagination(400),
    },
    path: directory + '/works',
  },
  {
    name: 'triangle_get_work',
    title: 'Read a Triangle research record',
    description: 'Read the full public record, including source links, for a work returned by Triangle search.',
    properties: { id: string('Exact catalog ID from a search result, for example a DOI ID beginning with doi:.', 400) },
    required: ['id'],
    workLookup: true,
  },
  {
    name: 'triangle_list_institutions',
    title: 'List Triangle research institutions',
    description: 'Find institution IDs and links to their profiles in The Triangle Desk.',
    properties: {},
    path: directory + '/institutions',
  },
  {
    name: 'triangle_commons_datasets',
    title: 'Find Triangle Data Commons sources',
    description: 'List regional datasets, their IDs, source publishers and geographic coverage.',
    properties: { q: string('Words to match in the source catalog.'), ...browse },
    path: commons + '/datasets',
  },
  {
    name: 'triangle_commons_measures',
    title: 'List a dataset’s measures',
    description: 'Find regional measures by name or within one dataset, with units, geography, and links to reported values.',
    properties: { dataset, q: string('Words to match in measure names.'), level: choice('county', 'tract', 'zcta', 'facility'), ...browse },
    path: commons + '/measures',
  },
  {
    name: 'triangle_commons_observations',
    title: 'Read a regional health measure',
    description: 'Retrieve values for one dataset and one measure, with optional county and period filters.',
    properties: { dataset, measure: string('Measure ID returned by triangle_commons_measures.'), county,
      geoid: string('Census or facility identifier.'), level: choice('county', 'tract', 'zcta', 'facility'),
      period: string('Reporting period from the source dataset.'), ...browse },
    required: ['dataset', 'measure'],
    path: commons + '/observations',
  },
  {
    name: 'triangle_commons_filings',
    title: 'Search Triangle hospital filings',
    description: 'Find source-linked hospital filings such as license renewals and public quality reports.',
    properties: { dataset, county, q: string('Facility name or other search words.'), scope: string('Reporting scope.'),
      identifier: string('Publisher reporting identifier.'), period: string('Reporting period.'), ...browse },
    path: commons + '/filings',
  },
  {
    name: 'triangle_directory_summary',
    title: 'Read directory coverage and categories',
    description: 'Find the current catalog edition, county coverage, topic IDs, format IDs and record counts.',
    properties: {},
    path: directory + '/summary',
  },
  {
    name: 'triangle_commons_dataset',
    title: 'Read a Data Commons source profile',
    description: 'Find the citation, terms, coverage and local profile URL for a dataset.',
    properties: { dataset },
    required: ['dataset'],
    datasetLookup: true,
  },
  {
    name: 'triangle_commons_places',
    title: 'Find regional service sites',
    description: 'Look up source-linked health centers and other public service sites by county, name, or city.',
    properties: { dataset, county, q: string('Site name or city.'), ...browse },
    path: commons + '/places',
  },
  {
    name: 'triangle_commons_finances',
    title: 'Find hospital financial reports',
    description: 'Read source-linked hospital cost reports and nonprofit filings by provider or county.',
    properties: { dataset, county, q: string('Provider or filer name.'), identifier: string('CMS CCN or IRS EIN.'), ...browse },
    path: commons + '/finances',
  },
  {
    name: 'triangle_commons_geographies',
    title: 'Find county, census tract, or ZIP area identifiers',
    description: 'Look up geographic identifiers and see which Triangle counties a geography overlaps.',
    properties: { county, q: string('Geography name.'), level: choice('county', 'tract', 'zcta'),
      geoid: string('Exact FIPS, tract, or ZCTA code.'), ...browse },
    path: commons + '/geographies',
  },
];

const toolsByName = new Map(tools.map(tool => [tool.name, tool]));
export const toolDefinitions = tools.map(({ name, title, description, properties, required = [] }) => ({
  name, title, description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: { readOnlyHint: true, untrustedContentHint: true, openWorldHint: false },
}));

function valid(value, schema) {
  if (schema.type === 'array') return Array.isArray(value) && value.length <= schema.maxItems && value.every(item => valid(item, schema.items));
  if (schema.type === 'integer') return Number.isInteger(value) && value >= schema.minimum && value <= schema.maximum;
  return typeof value === 'string' && (schema.enum ? schema.enum.includes(value)
    : value.trim().length >= schema.minLength && value.length <= schema.maxLength && (!schema.pattern || new RegExp(schema.pattern).test(value)));
}

export function toolPath(name, input = {}) {
  const tool = toolsByName.get(name);
  if (!tool) throw new TypeError('Unknown tool.');
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Tool arguments must be an object.');
  for (const key of tool.required ?? []) if (!Object.hasOwn(input, key)) throw new TypeError(`Required argument: ${key}.`);
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(tool.properties, key) || !valid(value, tool.properties[key])) throw new TypeError(`Invalid argument: ${key}.`);
    for (const item of [value].flat()) query.append(key, item);
  }
  if (tool.workLookup) {
    if (input.id.trim() === '.' || input.id.trim() === '..') throw new TypeError('Use an exact catalog ID from the search results.');
    return directory + '/works/' + encodeURIComponent(input.id.trim());
  }
  if (tool.datasetLookup) return commons + '/datasets/' + encodeURIComponent(input.dataset);
  if ('limit' in tool.properties && !query.has('limit')) query.set('limit', '10');
  return query.size ? tool.path + '?' + query : tool.path;
}
