import type { INodePropertyOptions } from 'n8n-workflow';

/**
 * The 31 country codes the API accepts.
 * Labels are alphabetical so the node linter accepts the list.
 */
const COUNTRIES: Array<[string, string]> = [
	['Austria', 'AT'],
	['Belgium', 'BE'],
	['Bulgaria', 'BG'],
	['Canada', 'CA'],
	['Croatia', 'HR'],
	['Cyprus', 'CY'],
	['Czechia', 'CZ'],
	['Denmark', 'DK'],
	['Estonia', 'EE'],
	['Finland', 'FI'],
	['France', 'FR'],
	['Germany', 'DE'],
	['Greece', 'GR'],
	['Hungary', 'HU'],
	['Ireland', 'IE'],
	['Italy', 'IT'],
	['Latvia', 'LV'],
	['Lithuania', 'LT'],
	['Luxembourg', 'LU'],
	['Malta', 'MT'],
	['Netherlands', 'NL'],
	['Poland', 'PL'],
	['Portugal', 'PT'],
	['Romania', 'RO'],
	['Slovakia', 'SK'],
	['Slovenia', 'SI'],
	['Spain', 'ES'],
	['Sweden', 'SE'],
	['Switzerland', 'CH'],
	['United Kingdom', 'GB'],
	['United States', 'US'],
];

export const countryOptions: INodePropertyOptions[] = COUNTRIES.map(([name, code]) => ({
	name: `${name} (${code})`,
	value: code,
}));
