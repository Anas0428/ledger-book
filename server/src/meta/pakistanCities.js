import cityDataset from '../../../pakistan_major_cities.json' with { type: 'json' };

const regionNames = new Map((cityDataset.regions || []).map((region) => [region.id, region.name]));
const cityMetaByName = new Map();

export const PAKISTAN_CITIES = (cityDataset.cities || [])
  .filter((city) => city.active !== false)
  .map((city) => {
    const name = String(city.name || '').trim();
    const meta = {
      id: city.id,
      name,
      region: regionNames.get(city.region_id) || '',
      aliases: Array.isArray(city.aliases) ? city.aliases.map(String) : [],
    };
    if (name) cityMetaByName.set(name.toLowerCase(), meta);
    return meta;
  })
  .filter((city) => city.name);

export function cityMetadata(name) {
  return cityMetaByName.get(String(name ?? '').trim().toLowerCase()) || null;
}
