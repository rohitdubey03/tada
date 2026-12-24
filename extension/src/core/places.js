// Countries tada knows, with the words job posts use for them and the regions they sit in.
// Used to tell "remote, open to you" from "remote, US only", and local roles from ones abroad.
const EU = ["europe", "eu", "emea", "european union", "eea"];
const APAC = ["apac", "asia", "asia pacific", "asia-pacific"];
const AMER = ["americas"];
const LATAM = ["latam", "latin america", "south america", ...AMER];
const NA = ["north america", ...AMER];
const MENA = ["mena", "middle east", "emea", "gcc"];
const AFR = ["africa", "emea"];
// [name, aliases, regions, local languages, big cities]
const C = [
  ["India", ["india"], APAC, ["Hindi"], ["bengaluru", "bangalore", "mumbai", "delhi", "new delhi", "gurugram", "gurgaon", "noida", "hyderabad", "pune", "chennai", "kolkata", "ahmedabad"]],
  ["United States", ["united states", "usa", "u.s.", "us", "america"], NA, [], ["new york", "san francisco", "seattle", "austin", "boston", "chicago", "los angeles", "denver"]],
  ["Canada", ["canada"], NA, ["French"], ["toronto", "vancouver", "montreal", "ottawa", "calgary"]],
  ["United Kingdom", ["united kingdom", "uk", "u.k.", "britain", "great britain", "england", "scotland"], EU.filter((x) => x !== "eu" && x !== "european union"), [], ["london", "manchester", "edinburgh", "cambridge", "bristol"]],
  ["Ireland", ["ireland"], EU, [], ["dublin", "cork"]],
  ["Germany", ["germany", "deutschland"], [...EU, "dach"], ["German"], ["berlin", "munich", "hamburg", "frankfurt", "cologne", "stuttgart"]],
  ["Austria", ["austria"], [...EU, "dach"], ["German"], ["vienna"]],
  ["Switzerland", ["switzerland"], ["europe", "emea", "dach"], ["German", "French", "Italian"], ["zurich", "geneva", "basel", "lausanne"]],
  ["Netherlands", ["netherlands", "holland", "the netherlands"], [...EU, "benelux"], ["Dutch"], ["amsterdam", "rotterdam", "utrecht", "the hague", "eindhoven"]],
  ["Belgium", ["belgium"], [...EU, "benelux"], ["Dutch", "French"], ["brussels", "antwerp", "ghent"]],
  ["Luxembourg", ["luxembourg"], [...EU, "benelux"], ["French", "German"], []],
  ["France", ["france"], EU, ["French"], ["paris", "lyon", "marseille", "toulouse"]],
  ["Spain", ["spain", "españa"], EU, ["Spanish"], ["madrid", "barcelona", "valencia", "malaga"]],
  ["Portugal", ["portugal"], EU, ["Portuguese"], ["lisbon", "porto"]],
  ["Italy", ["italy"], EU, ["Italian"], ["milan", "rome", "turin"]],
  ["Denmark", ["denmark"], [...EU, "nordics", "scandinavia"], ["Danish"], ["copenhagen", "aarhus"]],
  ["Sweden", ["sweden"], [...EU, "nordics", "scandinavia"], ["Swedish"], ["stockholm", "gothenburg", "malmo"]],
  ["Norway", ["norway"], ["europe", "emea", "nordics", "scandinavia"], [], ["oslo", "bergen"]],
  ["Finland", ["finland"], [...EU, "nordics"], [], ["helsinki", "espoo"]],
  ["Estonia", ["estonia"], [...EU, "baltics"], [], ["tallinn", "tartu"]],
  ["Latvia", ["latvia"], [...EU, "baltics"], [], ["riga"]],
  ["Lithuania", ["lithuania"], [...EU, "baltics"], [], ["vilnius", "kaunas"]],
  ["Poland", ["poland"], [...EU, "cee"], ["Polish"], ["warsaw", "krakow", "kraków", "wroclaw", "gdansk"]],
  ["Czechia", ["czechia", "czech republic"], [...EU, "cee"], ["Czech"], ["prague", "brno"]],
  ["Romania", ["romania"], [...EU, "cee"], [], ["bucharest", "cluj"]],
  ["Hungary", ["hungary"], [...EU, "cee"], [], ["budapest"]],
  ["Greece", ["greece"], EU, [], ["athens", "thessaloniki"]],
  ["Cyprus", ["cyprus"], EU, [], ["limassol", "nicosia", "larnaca"]],
  ["Malta", ["malta"], EU, [], ["valletta"]],
  ["Serbia", ["serbia"], ["europe", "emea", "cee"], [], ["belgrade", "novi sad"]],
  ["Ukraine", ["ukraine"], ["europe", "emea", "cee"], [], ["kyiv", "lviv"]],
  ["Turkey", ["turkey", "türkiye"], ["europe", "emea"], [], ["istanbul", "ankara"]],
  ["Israel", ["israel"], MENA, [], ["tel aviv", "jerusalem"]],
  ["United Arab Emirates", ["united arab emirates", "uae", "u.a.e."], MENA, ["Arabic"], ["dubai", "abu dhabi"]],
  ["Saudi Arabia", ["saudi arabia", "ksa"], MENA, ["Arabic"], ["riyadh", "jeddah"]],
  ["Qatar", ["qatar"], MENA, ["Arabic"], ["doha"]],
  ["Egypt", ["egypt"], [...MENA, "africa"], ["Arabic"], ["cairo"]],
  ["South Africa", ["south africa"], AFR, [], ["cape town", "johannesburg"]],
  ["Nigeria", ["nigeria"], AFR, [], ["lagos", "abuja"]],
  ["Kenya", ["kenya"], AFR, [], ["nairobi"]],
  ["Singapore", ["singapore"], [...APAC, "sea", "southeast asia"], [], []],
  ["Malaysia", ["malaysia"], [...APAC, "sea", "southeast asia"], [], ["kuala lumpur", "penang"]],
  ["Indonesia", ["indonesia"], [...APAC, "sea", "southeast asia"], ["Indonesian"], ["jakarta", "bali"]],
  ["Thailand", ["thailand"], [...APAC, "sea", "southeast asia"], ["Thai"], ["bangkok", "chiang mai"]],
  ["Vietnam", ["vietnam", "viet nam"], [...APAC, "sea", "southeast asia"], [], ["ho chi minh", "hanoi"]],
  ["Philippines", ["philippines"], [...APAC, "sea", "southeast asia"], [], ["manila", "cebu"]],
  ["Japan", ["japan"], APAC, ["Japanese"], ["tokyo", "osaka"]],
  ["South Korea", ["south korea", "korea"], APAC, ["Korean"], ["seoul"]],
  ["China", ["china"], APAC, ["Mandarin"], ["beijing", "shanghai", "shenzhen"]],
  ["Hong Kong", ["hong kong"], APAC, [], []],
  ["Taiwan", ["taiwan"], APAC, ["Mandarin"], ["taipei"]],
  ["Pakistan", ["pakistan"], APAC, [], ["karachi", "lahore", "islamabad"]],
  ["Bangladesh", ["bangladesh"], APAC, [], ["dhaka"]],
  ["Sri Lanka", ["sri lanka"], APAC, [], ["colombo"]],
  ["Nepal", ["nepal"], APAC, [], ["kathmandu"]],
  ["Australia", ["australia"], [...APAC, "anz", "oceania"], [], ["sydney", "melbourne", "brisbane", "perth"]],
  ["New Zealand", ["new zealand"], [...APAC, "anz", "oceania"], [], ["auckland", "wellington"]],
  ["Brazil", ["brazil", "brasil"], LATAM, ["Portuguese"], ["são paulo", "sao paulo", "rio de janeiro"]],
  ["Mexico", ["mexico", "méxico"], [...LATAM, ...NA], ["Spanish"], ["mexico city", "guadalajara", "monterrey"]],
  ["Argentina", ["argentina"], LATAM, ["Spanish"], ["buenos aires"]],
  ["Colombia", ["colombia"], LATAM, ["Spanish"], ["bogota", "bogotá", "medellin"]],
  ["Chile", ["chile"], LATAM, ["Spanish"], ["santiago"]],
  ["Peru", ["peru"], LATAM, ["Spanish"], ["lima"]],
];
export const COUNTRIES = C.map(([name, aliases, regions, languages, cities]) => ({ name, aliases, regions: [...new Set(regions)], languages, cities }));
export const COUNTRY_NAMES = COUNTRIES.map((c) => c.name).sort();
export const findCountry = (name) => COUNTRIES.find((c) => c.name.toLowerCase() === String(name || "").trim().toLowerCase() || c.aliases.includes(String(name || "").trim().toLowerCase())) || null;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (list) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(esc).join("|")})(?![\\p{L}\\p{N}])`, "iu");
// "US" is also a pronoun: only count it in capitals
const hasAlias = (text, c) => words(c.aliases.filter((a) => a !== "us")).test(text) || (c.aliases.includes("us") && /(?<![\p{L}])US(?![\p{L}])/u.test(text));

// the job is located in the user's country (city given or country named)
export function isLocal(location, home) {
  const c = findCountry(home?.country);
  if (!c || !location) return false;
  const city = String(home?.city || "").trim().toLowerCase();
  return hasAlias(location, c) || (c.cities.length && words(c.cities).test(location)) || (!!city && words([city]).test(location));
}

// a remote scope that includes the user: worldwide wording, their country, or one of its regions
export const WORLDWIDE = /\b(anywhere|worldwide|world-wide|global(ly)?|any country|any location|all countries)\b/i;
export function homeMentioned(scope, home) {
  const c = findCountry(home?.country);
  return !!c && (hasAlias(scope, c) || words(c.regions).test(scope));
}
export function remoteIncludes(scope, home) {
  return homeMentioned(scope, home) || (WORLDWIDE.test(scope) && !/\b(only|within)\b/i.test(scope));
}
export const localLanguages = (home) => findCountry(home?.country)?.languages || [];

const TZ = { "Asia/Kolkata": "India", "Asia/Calcutta": "India", "Europe/London": "United Kingdom", "Europe/Dublin": "Ireland", "Europe/Berlin": "Germany", "Europe/Vienna": "Austria",
  "Europe/Zurich": "Switzerland", "Europe/Amsterdam": "Netherlands", "Europe/Brussels": "Belgium", "Europe/Paris": "France", "Europe/Madrid": "Spain", "Europe/Lisbon": "Portugal",
  "Europe/Rome": "Italy", "Europe/Copenhagen": "Denmark", "Europe/Stockholm": "Sweden", "Europe/Oslo": "Norway", "Europe/Helsinki": "Finland", "Europe/Tallinn": "Estonia",
  "Europe/Riga": "Latvia", "Europe/Vilnius": "Lithuania", "Europe/Warsaw": "Poland", "Europe/Prague": "Czechia", "Europe/Bucharest": "Romania", "Europe/Budapest": "Hungary",
  "Europe/Athens": "Greece", "Asia/Nicosia": "Cyprus", "Europe/Belgrade": "Serbia", "Europe/Kyiv": "Ukraine", "Europe/Kiev": "Ukraine", "Europe/Istanbul": "Turkey",
  "Asia/Jerusalem": "Israel", "Asia/Dubai": "United Arab Emirates", "Asia/Riyadh": "Saudi Arabia", "Asia/Qatar": "Qatar", "Africa/Cairo": "Egypt", "Africa/Johannesburg": "South Africa",
  "Africa/Lagos": "Nigeria", "Africa/Nairobi": "Kenya", "Asia/Singapore": "Singapore", "Asia/Kuala_Lumpur": "Malaysia", "Asia/Jakarta": "Indonesia", "Asia/Bangkok": "Thailand",
  "Asia/Ho_Chi_Minh": "Vietnam", "Asia/Manila": "Philippines", "Asia/Tokyo": "Japan", "Asia/Seoul": "South Korea", "Asia/Shanghai": "China", "Asia/Hong_Kong": "Hong Kong",
  "Asia/Taipei": "Taiwan", "Asia/Karachi": "Pakistan", "Asia/Dhaka": "Bangladesh", "Asia/Colombo": "Sri Lanka", "Asia/Kathmandu": "Nepal", "Australia/Sydney": "Australia",
  "Australia/Melbourne": "Australia", "Australia/Brisbane": "Australia", "Australia/Perth": "Australia", "Pacific/Auckland": "New Zealand", "America/Sao_Paulo": "Brazil",
  "America/Mexico_City": "Mexico", "America/Argentina/Buenos_Aires": "Argentina", "America/Bogota": "Colombia", "America/Santiago": "Chile", "America/Lima": "Peru",
  "America/Toronto": "Canada", "America/Vancouver": "Canada", "America/Montreal": "Canada" };
export function guessCountry(tz) {
  if (TZ[tz]) return TZ[tz];
  if (/^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Indiana)/.test(tz || "")) return "United States";
  return "";
}

const CODE = /,\s*[A-Z]{2}(?=$|[\s,;)])/, FULL = /,\s*(?:massachusetts|ohio|texas|california|kentucky|new hampshire|connecticut|maine|virginia|georgia|illinois)(?![\p{L}])/iu;
const NOT_STATE = /,\s*(?:UK|GB|IE|DE|NL|FR|ES|IT|BE|AT|PT|PL|SE|DK|FI|NO|EU)(?=$|[\s,;)])/i;
// the first country a location string names (by alias or big city)
export function countryIn(text) {
  if (!text) return null;
  if (/\bUS-[A-Z]{2}-/.test(text)) return "United States";
  for (const c of COUNTRIES) {
    if (hasAlias(text, c)) return c.name;
    if (!c.cities.length || !words(c.cities).test(text)) continue;
    // "Cambridge, MA" and "London, Ontario" share a European city's name
    if (EUROPE.has(c.name) && !/[;|]/.test(text)) { if (/,\s*(Ontario|ON)(?=$|[\s,)])/.test(text)) return "Canada"; if ((FULL.test(text) || (CODE.test(text) && !NOT_STATE.test(text)))) return "United States"; }
    return c.name;
  }
  return null;
}
const EUROPE = new Set(["United Kingdom", "Ireland", "Germany", "France", "Spain", "Italy", "Netherlands", "Portugal", "Greece", "Poland"]);

// US state codes, minus those that are also country codes people write after a city (IN, DE, IL, CO, ID)
const US_STATE = /,\s*(?:A[LKZR]|CA|CT|DC|FL|GA|HI|IA|K[SY]|LA|M[EDAINSOT]|N[EVHJMYCD]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[TA]|W[AVIY])(?=$|[\s,;)])/;
// every country a location text names, by name or big city
export function countriesIn(text) {
  const out = new Set();
  for (const seg of String(text || "").split(/[;|•\n]/)) {
    if (/\bUS-[A-Z]{2}-/.test(seg)) { out.add("United States"); continue; }     // "US-CA-Dublin"
    let found = false;
    for (const c of COUNTRIES) {
      if (hasAlias(seg, c)) { out.add(c.name); found = true; continue; }
      if (!c.cities.length || !words(c.cities).test(seg)) continue;
      const only = seg.trim().match(/^[^,]+,[^,]+$/) && EUROPE.has(c.name);     // "Cambridge, MA", "London, Ontario"
      out.add(only && /,\s*(Ontario|ON)$/.test(seg.trim()) ? "Canada" : only && (FULL.test(seg) || US_STATE.test(seg)) ? "United States" : c.name); found = true;
    }
    if (!found && (US_STATE.test(seg) || /\bUS-[A-Z]{2}\b/.test(seg))) out.add("United States");
  }
  return [...out];
}
const REGIONS = [...new Set(COUNTRIES.flatMap((c) => c.regions))];
export const regionNamed = (text) => regionsIn(String(text || "")).length > 0;
const regionsIn = (text) => REGIONS.filter((r) => words([r]).test(text));

// Does this job's place fit the places you asked for?
// "Remote, US" is remote for people in the US, so it doesn't fit "Remote worldwide" or "Remote India".
export function placeOk(text, remote, wanted) {
  const t = String(text || ""), named = countriesIn(t), regions = regionsIn(t), isRemote = remote || /\bremote\b|\banywhere\b|work from home/i.test(t);
  const open = WORLDWIDE.test(t) || (!named.length && !regions.length);
  return wanted.some((loc) => {
    const l = String(loc).trim(), m = l.match(/^remote\b[\s,:(-]*(.*?)\)?$/i);
    if (!m) { const c = findCountry(l); return c ? named.includes(c.name) : !!l && words([l]).test(t); }
    if (!isRemote) return false;
    if (open) return true;
    const where = m[1].toLowerCase();
    if (!where || /^(worldwide|anywhere|global)/.test(where)) return false;
    const c = findCountry(where);
    if (c) return named.includes(c.name) || regions.some((r) => c.regions.includes(r));
    // a region: named itself, a part of it (DACH in Europe), or a country in it
    const inside = COUNTRIES.filter((x) => x.regions.includes(where));
    return inside.length ? named.some((n) => inside.some((x) => x.name === n)) || regions.some((r) => inside.some((x) => x.regions.includes(r))) : words([where]).test(t);
  });
}
// certain enough to drop: it names places, and none of them fit
export const elsewhere = (text, wanted) => (countriesIn(text).length > 0 || regionsIn(String(text || "")).length > 0) && !placeOk(text, true, wanted);
