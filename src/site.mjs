export const siteOrigin = 'https://thetriangledesk.org';
export const siteName = 'The Triangle Desk';
export const connectPath = '/discover/connect/';
export const mcpPath = '/mcp';
export const mcpCardPath = '/mcp/server-card';

export function siteUrl(path) {
  return new URL(path, siteOrigin).href;
}

export const triangleCountyFips = { durham: '37063', orange: '37135', wake: '37183' };

export const triangleCounties = ['Durham County, North Carolina', 'Orange County, North Carolina', 'Wake County, North Carolina'];

export const directoryDateFilters = {
  date_from: 'Source date from',
  date_to: 'Source date through',
  added_from: 'Directory-added date from',
  added_to: 'Directory-added date through',
};
