/** Calling codes for the country list beside a phone number. */
const COMMON = 'India 91|United Arab Emirates 971|Saudi Arabia 966|Qatar 974|Kuwait 965|Oman 968|Bahrain 973';
const OTHERS = `Afghanistan 93|Albania 355|Algeria 213|American Samoa 1684|Andorra 376|Angola 244|Anguilla 1264|Antigua and Barbuda 1268|Argentina 54|Armenia 374|Aruba 297|Australia 61|Austria 43|Azerbaijan 994
|Bahamas 1242|Bangladesh 880|Barbados 1246|Belarus 375|Belgium 32|Belize 501|Benin 229|Bermuda 1441|Bhutan 975|Bolivia 591|Bosnia and Herzegovina 387|Botswana 267|Brazil 55|British Virgin Islands 1284|Brunei 673|Bulgaria 359|Burkina Faso 226|Burundi 257
|Cambodia 855|Cameroon 237|Canada 1|Cape Verde 238|Cayman Islands 1345|Central African Republic 236|Chad 235|Chile 56|China 86|Colombia 57|Comoros 269|Congo 242|Congo (DRC) 243|Cook Islands 682|Costa Rica 506|Côte d'Ivoire 225|Croatia 385|Cuba 53|Curaçao 599|Cyprus 357|Czechia 420
|Denmark 45|Djibouti 253|Dominica 1767|Dominican Republic 1|Ecuador 593|Egypt 20|El Salvador 503|Equatorial Guinea 240|Eritrea 291|Estonia 372|Eswatini 268|Ethiopia 251|Falkland Islands 500|Faroe Islands 298|Fiji 679|Finland 358|France 33|French Guiana 594|French Polynesia 689
|Gabon 241|Gambia 220|Georgia 995|Germany 49|Ghana 233|Gibraltar 350|Greece 30|Greenland 299|Grenada 1473|Guadeloupe 590|Guam 1671|Guatemala 502|Guinea 224|Guinea-Bissau 245|Guyana 592|Haiti 509|Honduras 504|Hong Kong 852|Hungary 36
|Iceland 354|Indonesia 62|Iran 98|Iraq 964|Ireland 353|Israel 972|Italy 39|Jamaica 1876|Japan 81|Jordan 962|Kazakhstan 7|Kenya 254|Kiribati 686|Kosovo 383|Kyrgyzstan 996|Laos 856|Latvia 371|Lebanon 961|Lesotho 266|Liberia 231|Libya 218|Liechtenstein 423|Lithuania 370|Luxembourg 352
|Macau 853|Madagascar 261|Malawi 265|Malaysia 60|Maldives 960|Mali 223|Malta 356|Marshall Islands 692|Martinique 596|Mauritania 222|Mauritius 230|Mexico 52|Micronesia 691|Moldova 373|Monaco 377|Mongolia 976|Montenegro 382|Montserrat 1664|Morocco 212|Mozambique 258|Myanmar 95
|Namibia 264|Nauru 674|Nepal 977|Netherlands 31|New Caledonia 687|New Zealand 64|Nicaragua 505|Niger 227|Nigeria 234|North Korea 850|North Macedonia 389|Northern Mariana Islands 1670|Norway 47|Pakistan 92|Palau 680|Palestine 970|Panama 507|Papua New Guinea 675|Paraguay 595|Peru 51|Philippines 63|Poland 48|Portugal 351|Puerto Rico 1
|Réunion 262|Romania 40|Russia 7|Rwanda 250|Saint Kitts and Nevis 1869|Saint Lucia 1758|Saint Vincent and the Grenadines 1784|Samoa 685|San Marino 378|São Tomé and Príncipe 239|Senegal 221|Serbia 381|Seychelles 248|Sierra Leone 232|Singapore 65|Sint Maarten 1721|Slovakia 421|Slovenia 386|Solomon Islands 677|Somalia 252|South Africa 27|South Korea 82|South Sudan 211|Spain 34|Sri Lanka 94|Sudan 249|Suriname 597|Sweden 46|Switzerland 41|Syria 963
|Taiwan 886|Tajikistan 992|Tanzania 255|Thailand 66|Timor-Leste 670|Togo 228|Tonga 676|Trinidad and Tobago 1868|Tunisia 216|Turkey 90|Turkmenistan 993|Turks and Caicos Islands 1649|Tuvalu 688|Uganda 256|Ukraine 380|United Kingdom 44|United States 1|Uruguay 598|US Virgin Islands 1340|Uzbekistan 998|Vanuatu 678|Venezuela 58|Vietnam 84|Yemen 967|Zambia 260|Zimbabwe 263`;

const read = (list: string) => list.split('|').map((x) => {
  const at = x.trim().lastIndexOf(' ');
  return { name: x.trim().slice(0, at), code: x.trim().slice(at + 1) };
});
export const COMMON_COUNTRIES = read(COMMON);
export const OTHER_COUNTRIES = read(OTHERS);
const COUNTRIES = [...COMMON_COUNTRIES, ...OTHER_COUNTRIES];
export const codeOf = (country: string) => COUNTRIES.find((c) => c.name === country)?.code ?? '91';

/**
 * A number with its country code, as it is saved: "+971 050 123 4567" -> "+971501234567". Indian numbers, with or
 * without +91, stay 10 digits like those saved before there were country codes. Null when it cannot be a phone number.
 */
export function worldPhone(v: string): string | null {
  const digits = v.replace(/\D/g, '');
  if (!v.trim().startsWith('+')) {
    const own = digits.replace(/^(?:0|91)(?=\d{10}$)/, '');
    return /^\d{10}$/.test(own) ? own : null;
  }
  const code = COUNTRIES.map((c) => c.code).filter((c) => digits.startsWith(c)).sort((a, b) => b.length - a.length)[0];
  if (!code) return null;
  // The 0 dialled only inside a country is left out. In Italy it is part of the number.
  const rest = code === '39' ? digits.slice(2) : digits.slice(code.length).replace(/^0+/, '');
  if (code === '91') return /^\d{10}$/.test(rest) ? rest : null;
  return rest.length >= (code.length === 4 ? 7 : code === '1' ? 10 : 5) && code.length + rest.length <= 15 ? `+${code}${rest}` : null;
}

/** Where countries share a code, the one it most likely is. */
const MAIN: Record<string, string> = { 1: 'United States', 7: 'Russia' };
/** "+971 50 123 4567" -> United Arab Emirates and 501234567. A number without a + that can be Indian is Indian; otherwise the country is ''. */
export function splitPhone(v: string): { country: string; rest: string } {
  const own = worldPhone(v);
  if (own && !own.startsWith('+')) return { country: 'India', rest: own };
  if (!v.trim().startsWith('+')) return { country: '', rest: v.trim() };
  const digits = (own ?? v).replace(/\D/g, '');
  const found = COUNTRIES.filter((c) => digits.startsWith(c.code)).sort((a, b) => b.code.length - a.code.length)[0];
  return found ? { country: MAIN[found.code] ?? found.name, rest: digits.slice(found.code.length) } : { country: '', rest: v.trim() };
}

const SHORT: Record<string, string> = { uae: '971', ksa: '966', uk: '44', usa: '1', us: '1' };
/** "+971", "971", "UAE" or "United Arab Emirates" -> "971". '' when it is no country. */
export function readCountry(v: string): string {
  const t = v.trim().toLowerCase();
  const code = t.replace(/^(\+|00)/, '').replace(/[\s-]/g, '');
  return COUNTRIES.find((c) => c.code === code || c.name.toLowerCase() === t)?.code ?? SHORT[t.replace(/\./g, '')] ?? '';
}
