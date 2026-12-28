// Countries tada knows, with the words job posts use for them and the regions they sit in.
// Used to tell "remote, open to you" from "remote, US only", and local roles from ones abroad.
const EU = ["europe", "eu", "emea", "european union", "eea"];
const APAC = ["apac", "apj", "asia", "asia pacific", "asia-pacific"];
const AMER = ["americas", "amer"];
const LATAM = ["latam", "latin america", "south america", ...AMER];
const NA = ["north america", "namer", ...AMER];
const MENA = ["mena", "middle east", "emea", "gcc"];
const AFR = ["africa", "emea"];
// [name, aliases, regions, local languages, big cities]
const C = [
  ["India", ["india"], APAC, ["Hindi"], ["bengaluru", "bangalore", "mumbai", "delhi", "new delhi", "gurugram", "gurgaon", "noida", "hyderabad", "pune", "chennai", "kolkata", "ahmedabad", "mohali", "lucknow", "surat", "pondicherry", "tamil nadu", "karnataka", "maharashtra", "telangana", "kochi", "jaipur", "indore", "chandigarh", "coimbatore", "visakhapatnam", "vizag", "vijayawada", "thiruvananthapuram", "nagpur", "bhubaneswar", "vadodara"]],
  ["United States", ["united states", "usa", "u.s.", "us", "america", "usca"], NA, [], ["new york", "san francisco", "seattle", "austin", "boston", "chicago", "los angeles", "denver", "nyc", "sf", "bay area", "silicon valley", "palo alto", "mountain view", "sunnyvale", "san jose ca", "santa clara", "menlo park", "redwood city", "san mateo", "oakland", "san diego", "sacramento", "atlanta", "dallas", "houston", "miami", "orlando", "tampa", "philadelphia", "phoenix", "scottsdale", "portland", "minneapolis", "detroit", "columbus", "cleveland", "cincinnati", "indianapolis", "charlotte", "raleigh", "durham nc", "nashville", "salt lake city", "las vegas", "kansas city", "st louis", "pittsburgh", "baltimore", "bellevue", "redmond", "kirkland", "plano", "irvine", "santa monica", "brooklyn", "manhattan", "boulder", "washington", "washington d.c.", "mclean", "tysons", "reston", "arlington", "jacksonville", "san antonio", "jersey city", "west coast", "east coast", "alabama", "alaska", "arizona", "arkansas", "california", "colorado", "connecticut", "delaware", "florida", "georgia", "hawaii", "idaho", "illinois", "indiana", "iowa", "kansas", "kentucky", "louisiana", "maine", "maryland", "massachusetts", "michigan", "minnesota", "mississippi", "missouri", "montana", "nebraska", "nevada", "new hampshire", "new jersey", "new mexico", "north carolina", "north dakota", "ohio", "oklahoma", "oregon", "pennsylvania", "rhode island", "south carolina", "south dakota", "tennessee", "texas", "utah", "vermont", "virginia", "west virginia", "wisconsin", "wyoming"]],
  ["Canada", ["canada"], NA, ["French"], ["toronto", "vancouver", "montreal", "ottawa", "calgary", "ontario", "quebec", "british columbia", "alberta", "manitoba", "nova scotia", "saskatchewan", "new brunswick", "waterloo", "edmonton", "winnipeg", "halifax", "burnaby", "mississauga"]],
  ["United Kingdom", ["united kingdom", "uk", "u.k.", "britain", "great britain", "england", "scotland"], EU.filter((x) => x !== "eu" && x !== "european union"), [], ["london", "manchester", "edinburgh", "cambridge", "bristol", "leeds", "glasgow", "liverpool", "birmingham", "belfast", "cardiff", "oxford", "brighton", "sheffield", "nottingham", "newcastle", "milton keynes", "southampton", "leicester", "coventry", "aberdeen", "wales", "greater london"]],
  ["Ireland", ["ireland"], EU, [], ["dublin", "cork", "limerick", "galway", "waterford"]],
  ["Germany", ["germany", "deutschland"], [...EU, "dach"], ["German"], ["berlin", "munich", "hamburg", "frankfurt", "cologne", "stuttgart", "munchen", "koln", "dusseldorf", "nuremberg", "nurnberg", "leipzig", "dresden", "hannover", "hanover", "bremen", "dortmund", "essen", "karlsruhe", "mannheim", "heidelberg", "bonn", "aachen", "wuppertal", "mainz", "potsdam", "wurzburg", "freiburg", "kiel", "erfurt", "saarbrucken", "wiesbaden", "darmstadt", "augsburg", "bavaria", "walldorf", "magdeburg", "flensburg"]],
  ["Austria", ["austria"], [...EU, "dach"], ["German"], ["vienna", "wien", "graz", "linz", "salzburg", "innsbruck"]],
  ["Switzerland", ["switzerland"], ["europe", "emea", "dach"], ["German", "French", "Italian"], ["zurich", "geneva", "basel", "lausanne", "bern", "winterthur", "st. gallen", "zug", "lugano", "geneve"]],
  ["Netherlands", ["netherlands", "holland", "the netherlands"], [...EU, "benelux"], ["Dutch"], ["amsterdam", "rotterdam", "utrecht", "the hague", "eindhoven", "den haag", "delft", "groningen", "maastricht", "leiden", "haarlem", "hilversum", "tilburg", "amstelveen"]],
  ["Belgium", ["belgium"], [...EU, "benelux"], ["Dutch", "French"], ["brussels", "antwerp", "ghent", "brussel", "bruxelles", "leuven", "gent", "liege", "antwerpen"]],
  ["Luxembourg", ["luxembourg"], [...EU, "benelux"], ["French", "German"], []],
  ["France", ["france"], EU, ["French"], ["paris", "lyon", "marseille", "toulouse", "bordeaux", "nantes", "lille", "montpellier", "strasbourg", "rennes", "grenoble", "annecy", "rouen", "orleans", "ile-de-france", "sophia antipolis"]],
  ["Spain", ["spain", "españa"], EU, ["Spanish"], ["madrid", "barcelona", "valencia", "malaga", "seville", "sevilla", "bilbao", "zaragoza", "alicante", "palma de mallorca", "catalonia", "san sebastian"]],
  ["Portugal", ["portugal"], EU, ["Portuguese"], ["lisbon", "porto", "lisboa", "braga", "coimbra", "aveiro"]],
  ["Italy", ["italy"], EU, ["Italian"], ["milan", "rome", "turin", "milano", "roma", "torino", "bologna", "florence", "firenze", "naples", "napoli", "catania", "cagliari", "bolzano", "genoa", "padova"]],
  ["Denmark", ["denmark"], [...EU, "nordics", "scandinavia"], ["Danish"], ["copenhagen", "aarhus", "odense", "kobenhavn", "aalborg"]],
  ["Sweden", ["sweden"], [...EU, "nordics", "scandinavia"], ["Swedish"], ["stockholm", "gothenburg", "malmo", "goteborg", "uppsala", "lund", "linkoping"]],
  ["Norway", ["norway"], ["europe", "emea", "nordics", "scandinavia"], ["Norwegian"], ["oslo", "bergen", "trondheim", "stavanger"]],
  ["Finland", ["finland"], [...EU, "nordics"], ["Finnish"], ["helsinki", "espoo", "tampere", "turku"]],
  ["Estonia", ["estonia"], [...EU, "baltics"], ["Estonian"], ["tallinn", "tartu"]],
  ["Latvia", ["latvia"], [...EU, "baltics"], ["Latvian"], ["riga"]],
  ["Lithuania", ["lithuania"], [...EU, "baltics"], ["Lithuanian"], ["vilnius", "kaunas"]],
  ["Poland", ["poland"], [...EU, "cee"], ["Polish"], ["warsaw", "krakow", "kraków", "wroclaw", "gdansk", "warszawa", "poznan", "lodz", "katowice", "gdynia"]],
  ["Czechia", ["czechia", "czech republic"], [...EU, "cee"], ["Czech"], ["prague", "brno", "praha", "ostrava"]],
  ["Romania", ["romania"], [...EU, "cee"], ["Romanian"], ["bucharest", "cluj", "bucuresti", "iasi", "timisoara", "cluj-napoca"]],
  ["Hungary", ["hungary"], [...EU, "cee"], ["Hungarian"], ["budapest"]],
  ["Greece", ["greece"], EU, ["Greek"], ["athens", "thessaloniki"]],
  ["Cyprus", ["cyprus"], EU, ["Greek"], ["limassol", "nicosia", "larnaca"]],
  ["Malta", ["malta"], EU, [], ["valletta"]],
  ["Serbia", ["serbia"], ["europe", "emea", "cee"], ["Serbian"], ["belgrade", "novi sad"]],
  ["Ukraine", ["ukraine"], ["europe", "emea", "cee"], ["Ukrainian"], ["kyiv", "lviv"]],
  ["Turkey", ["turkey", "türkiye"], ["europe", "emea"], ["Turkish"], ["istanbul", "ankara", "izmir"]],
  ["Israel", ["israel"], MENA, ["Hebrew"], ["tel aviv", "jerusalem", "haifa", "herzliya"]],
  ["United Arab Emirates", ["united arab emirates", "uae", "u.a.e."], MENA, ["Arabic"], ["dubai", "abu dhabi"]],
  ["Saudi Arabia", ["saudi arabia", "ksa"], MENA, ["Arabic"], ["riyadh", "jeddah"]],
  ["Qatar", ["qatar"], MENA, ["Arabic"], ["doha"]],
  ["Egypt", ["egypt"], [...MENA, "africa"], ["Arabic"], ["cairo"]],
  ["South Africa", ["south africa"], AFR, [], ["cape town", "johannesburg"]],
  ["Nigeria", ["nigeria"], AFR, [], ["lagos", "abuja"]],
  ["Kenya", ["kenya"], AFR, [], ["nairobi"]],
  ["Singapore", ["singapore"], [...APAC, "sea", "southeast asia"], [], []],
  ["Malaysia", ["malaysia"], [...APAC, "sea", "southeast asia"], ["Malay"], ["kuala lumpur", "penang", "cyberjaya"]],
  ["Indonesia", ["indonesia"], [...APAC, "sea", "southeast asia"], ["Indonesian"], ["jakarta", "bali", "bandung", "yogyakarta"]],
  ["Thailand", ["thailand"], [...APAC, "sea", "southeast asia"], ["Thai"], ["bangkok", "chiang mai"]],
  ["Vietnam", ["vietnam", "viet nam"], [...APAC, "sea", "southeast asia"], ["Vietnamese"], ["ho chi minh", "hanoi", "da nang", "ho chi minh city"]],
  ["Philippines", ["philippines"], [...APAC, "sea", "southeast asia"], [], ["manila", "cebu", "makati", "taguig"]],
  ["Japan", ["japan"], APAC, ["Japanese"], ["tokyo", "osaka", "kyoto", "fukuoka"]],
  ["South Korea", ["south korea", "korea"], APAC, ["Korean"], ["seoul", "busan"]],
  ["China", ["china"], APAC, ["Mandarin"], ["beijing", "shanghai", "shenzhen", "guangzhou", "hangzhou"]],
  ["Hong Kong", ["hong kong"], APAC, ["Cantonese"], []],
  ["Taiwan", ["taiwan"], APAC, ["Mandarin"], ["taipei"]],
  ["Pakistan", ["pakistan"], APAC, [], ["karachi", "lahore", "islamabad", "rawalpindi"]],
  ["Bangladesh", ["bangladesh"], APAC, [], ["dhaka"]],
  ["Sri Lanka", ["sri lanka"], APAC, [], ["colombo"]],
  ["Nepal", ["nepal"], APAC, [], ["kathmandu"]],
  ["Australia", ["australia"], [...APAC, "anz", "oceania"], [], ["sydney", "melbourne", "brisbane", "perth", "canberra", "adelaide", "new south wales", "queensland", "australian capital territory"]],
  ["New Zealand", ["new zealand"], [...APAC, "anz", "oceania"], [], ["auckland", "wellington", "christchurch"]],
  ["Brazil", ["brazil", "brasil"], LATAM, ["Portuguese"], ["são paulo", "sao paulo", "rio de janeiro", "sao paolo", "curitiba", "belo horizonte", "florianopolis", "porto alegre", "sao jose dos campos"]],
  ["Mexico", ["mexico", "méxico"], [...LATAM, ...NA], ["Spanish"], ["mexico city", "guadalajara", "monterrey", "cdmx"]],
  ["Argentina", ["argentina"], LATAM, ["Spanish"], ["buenos aires", "cordoba argentina"]],
  ["Colombia", ["colombia"], LATAM, ["Spanish"], ["bogota", "bogotá", "medellin", "cali colombia"]],
  ["Chile", ["chile"], LATAM, ["Spanish"], ["santiago"]],
  ["Croatia", ["croatia"], [...EU, "cee"], ["Croatian"], ["zagreb"]],
  ["Slovenia", ["slovenia"], [...EU, "cee"], ["Slovenian"], ["ljubljana", "maribor"]],
  ["Slovakia", ["slovakia"], [...EU, "cee"], ["Slovak"], ["bratislava", "kosice"]],
  ["Bulgaria", ["bulgaria"], [...EU, "cee"], ["Bulgarian"], ["sofia", "plovdiv", "varna"]],
  ["Iceland", ["iceland"], ["europe", "emea", "eea", "nordics"], [], ["reykjavik"]],
  ["Albania", ["albania"], ["europe", "emea", "cee"], [], ["tirana"]],
  ["Bosnia and Herzegovina", ["bosnia and herzegovina", "bosnia"], ["europe", "emea", "cee"], [], ["sarajevo"]],
  ["North Macedonia", ["north macedonia", "macedonia"], ["europe", "emea", "cee"], [], ["skopje"]],
  ["Montenegro", ["montenegro"], ["europe", "emea", "cee"], [], ["podgorica"]],
  ["Kosovo", ["kosovo"], ["europe", "emea", "cee"], [], ["pristina"]],
  ["Moldova", ["moldova"], ["europe", "emea", "cee"], ["Romanian"], ["chisinau"]],
  ["Georgia", ["sakartvelo"], ["europe", "emea"], [], ["tbilisi", "batumi"]],
  ["Armenia", ["armenia"], ["europe", "emea"], [], ["yerevan"]],
  ["Azerbaijan", ["azerbaijan"], ["emea"], [], ["baku"]],
  ["Kazakhstan", ["kazakhstan"], ["asia"], ["Russian"], ["almaty", "astana"]],
  ["Kuwait", ["kuwait"], MENA, ["Arabic"], []],
  ["Bahrain", ["bahrain"], MENA, ["Arabic"], ["manama"]],
  ["Oman", ["oman"], MENA, ["Arabic"], ["muscat"]],
  ["Jordan", ["jordan"], MENA, ["Arabic"], ["amman"]],
  ["Lebanon", ["lebanon"], MENA, ["Arabic"], ["beirut"]],
  ["Morocco", ["morocco"], [...MENA, "africa"], ["Arabic", "French"], ["casablanca", "rabat"]],
  ["Tunisia", ["tunisia"], [...MENA, "africa"], ["Arabic", "French"], ["tunis"]],
  ["Ghana", ["ghana"], AFR, [], ["accra"]],
  ["Mauritius", ["mauritius"], AFR, ["French"], ["ebene"]],
  ["Ivory Coast", ["ivory coast", "cote d'ivoire"], AFR, ["French"], ["abidjan"]],
  ["Rwanda", ["rwanda"], AFR, [], ["kigali"]],
  ["Costa Rica", ["costa rica"], LATAM, ["Spanish"], ["escazu", "heredia"]],
  ["Uruguay", ["uruguay"], LATAM, ["Spanish"], ["montevideo"]],
  ["Ecuador", ["ecuador"], LATAM, ["Spanish"], ["quito"]],
  ["Panama", ["panama"], LATAM, ["Spanish"], []],
  ["Peru", ["peru"], LATAM, ["Spanish"], ["lima"]],
];
export const COUNTRIES = C.map(([name, aliases, regions, languages, cities]) => ({ name, aliases, regions: [...new Set(regions)], languages, cities }));
export const COUNTRY_NAMES = COUNTRIES.map((c) => c.name).sort();
export const findCountry = (name) => COUNTRIES.find((c) => c.name.toLowerCase() === String(name || "").trim().toLowerCase() || c.aliases.includes(String(name || "").trim().toLowerCase())) || null;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const cache = new Map();
const words = (list) => { const k = list.join("|"); if (!cache.has(k)) cache.set(k, list.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map((w) => esc(plain(w))).join("|")})(?![\\p{L}\\p{N}])`, "iu") : /(?!)/); return cache.get(k); };
// one spelling for matching: no accents, and a country's name inside another place's name taken out
function plain(text) {
  return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/g, "o").replace(/ł/g, "l").replace(/ß/g, "ss")
    .replace(/\bnorthern ireland\b/gi, "United Kingdom").replace(/\b(latin|south|central|s\.?) ?(america|amer)\b/gi, "latam").replace(/\bnew south wales\b/gi, "Sydney").replace(/\bnew mexico\b/gi, "Arizona").replace(/\bnew england\b/gi, "Boston")
    .replace(/\b(tbilisi|batumi)\b[\s,]*georgia\b/gi, "$1").replace(/\bD\.C\./g, "DC");
}
// "US" is also a pronoun: only count it in capitals
const hasAlias = (text, c) => { const t = plain(text); return words(c.aliases.filter((a) => a !== "us")).test(t) || (c.aliases.includes("us") && /(?<![\p{L}])US(?![\p{L}])/u.test(t)); };
const hasCity = (text, c) => c.cities.length > 0 && words(c.cities).test(plain(text));

// the job is located in the user's country (city given or country named)
export function isLocal(location, home) {
  const c = findCountry(home?.country);
  if (!c || !location) return false;
  const city = String(home?.city || "").trim().toLowerCase();
  return countriesIn(location).includes(c.name) || (!!city && words([city]).test(plain(location)));
}

// a remote scope that includes the user: worldwide wording, their country, or one of its regions
export const WORLDWIDE = /\b(anywhere(?! in (?!the world))|worldwide|world-wide|global(ly)?|any (country|location)|all (countries|locations)|distributed)\b/i;
// "all locations" and "distributed" only mean worldwide when no country or region is named beside them ("US: All locations")
export const worldwide = (text) => { const t = String(text || "").replace(/\b(any|all) (country|countries|locations?)\b|\bdistributed\b/gi, " "); return WORLDWIDE.test(t) || (WORLDWIDE.test(text || "") && !countriesIn(text).length && !regionNamed(text)); };
export function homeMentioned(scope, home) {
  const c = findCountry(home?.country);
  return !!c && (hasAlias(scope, c) || words(c.regions).test(plain(scope)));
}
export function remoteIncludes(scope, home) {
  return homeMentioned(scope, home) || (worldwide(scope) && !/\b(only|within)\b/i.test(scope));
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

// US state codes, minus those that are also country codes people write after a city (IN, DE, IL, CO, ID)
const ST = "A[LKZR]|CA|CT|DC|FL|GA|HI|IA|K[SY]|LA|M[EDAINSOT]|N[EVHJMYCD]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[TA]|W[AVIY]";
const US_STATE = new RegExp(`(?:^|,\\s*|\\s[-–]\\s*|[a-z][-–]\\s?)(?:${ST})(?=$|\\s*[,)–-]|\\s+(?:Metro|Remote|Office)\\b)|,\\s*(?:${ST})(?=\\s)`);
const STATE_NAMES = COUNTRIES.find((c) => c.name === "United States").cities.slice(COUNTRIES.find((c) => c.name === "United States").cities.indexOf("alabama"));
const AFTER_COMMA = new RegExp(`,\\s*(?:${STATE_NAMES.join("|")})\\s*$`, "i");
const ISO = { IND: "India", CRI: "Costa Rica", HRV: "Croatia", PHL: "Philippines", CAN: "Canada", MEX: "Mexico", GBR: "United Kingdom", DEU: "Germany", FRA: "France", ESP: "Spain", PRT: "Portugal", POL: "Poland", NLD: "Netherlands", IRL: "Ireland", ITA: "Italy", BRA: "Brazil", SGP: "Singapore", AUS: "Australia", ARE: "United Arab Emirates", ROU: "Romania" };
const TWO = { ES: "Spain", FR: "France", DE: "Germany", IT: "Italy", NL: "Netherlands", PL: "Poland", PT: "Portugal", GB: "United Kingdom", IE: "Ireland", CH: "Switzerland", AT: "Austria", BE: "Belgium", SE: "Sweden" };
// every country a location text names, by name, state, code or big city
// many roles share a location, so answers are kept
const known = new Map();
export function countriesIn(text) {
  const t = String(text || "");
  if (!known.has(t)) { if (known.size > 5000) known.clear(); known.set(t, readCountries(t)); }
  return [...known.get(t)];
}
function readCountries(text) {
  const out = new Set();
  for (const raw of String(text || "").split(/[;|•\n]/)) {
    const seg = plain(raw).trim();
    if (!seg) continue;
    if (/\bUS-[A-Z]{2}\b/.test(seg)) { out.add("United States"); continue; }     // "US-CA-Dublin"
    let found = false;
    const pair = /^[^,]+,[^,]+$/.test(seg), inUS = pair && (US_STATE.test(seg) || AFTER_COMMA.test(seg)) && !COUNTRIES.some((c) => c.name !== "United States" && hasAlias(seg, c));
    const canada = COUNTRIES.find((c) => c.name === "Canada");
    if (inUS && !(/,\s*CA$/.test(seg) && hasCity(seg, canada) && !/^ontario/i.test(seg))) { out.add("United States"); continue; }
    for (const c of COUNTRIES) {
      if (hasAlias(seg, c)) { out.add(c.name); found = true; continue; }
      if (!hasCity(seg, c)) continue;
      // "Cambridge, MA" and "London, Ontario" share another country's city name
      out.add(c.name === "United Kingdom" && /,\s*(Ontario|ON)\b/.test(seg) ? "Canada" : c.name); found = true;
    }
    if (found) continue;
    const iso = seg.match(/(?:^|,\s*)([A-Z]{3})(?=$|\s*-)/)?.[1], two = seg.match(/^([A-Z]{2})\s*-\s|\s-\s([A-Z]{2})$/);
    if (ISO[iso]) out.add(ISO[iso]);
    else if (US_STATE.test(seg)) out.add("United States");
    else if (two && TWO[two[1] || two[2]]) out.add(TWO[two[1] || two[2]]);
  }
  return [...out];
}
// the first country a location string names
export const countryIn = (text) => countriesIn(text)[0] || null;
// a role open in several countries: the one you asked for comes first
export function mainCountry(text, wanted = []) {
  const all = countriesIn(text);
  if (all.length < 2) return all[0] || null;
  const asked = new Set((wanted || []).map((w) => findCountry(w)?.name).filter(Boolean));
  return all.find((c) => asked.has(c)) || all[0] || null;
}
const REGIONS = [...new Set(COUNTRIES.flatMap((c) => c.regions))];
export const regionNamed = (text) => regionsIn(String(text || "")).length > 0;
const regionsIn = (text) => REGIONS.filter((r) => words([r]).test(plain(text)));

// Does this job's place fit the places you asked for?
// "Remote, US" is remote for people in the US, so it doesn't fit "Remote worldwide" or "Remote India".
export function placeOk(text, remote, wanted) {
  const t = String(text || ""), named = countriesIn(t), regions = regionsIn(t), isRemote = remote || /\bremote\b|\banywhere\b|work from home/i.test(t);
  const open = worldwide(t) || (!named.length && !regions.length);
  return wanted.some((loc) => {
    const l = String(loc).trim(), m = l.match(/^remote\b[\s,:(-]*(.*?)\)?$/i);
    if (!m) { const c = findCountry(l); return c ? named.includes(c.name) : !!l && words([l]).test(plain(t)); }
    if (!isRemote) return false;
    if (open) return true;
    const where = m[1].toLowerCase();
    if (!where || /^(worldwide|anywhere|global)/.test(where)) return false;
    const c = findCountry(where);
    if (c) return named.includes(c.name) || regions.some((r) => c.regions.includes(r));
    // a region: named itself, a part of it (DACH in Europe), or a country in it
    const inside = COUNTRIES.filter((x) => x.regions.includes(where));
    return inside.length ? named.some((n) => inside.some((x) => x.name === n)) || regions.some((r) => inside.some((x) => x.regions.includes(r))) : words([where]).test(plain(t));
  });
}
// certain enough to drop: it names places, and none of them fit
export const elsewhere = (text, wanted) => (countriesIn(text).length > 0 || regionsIn(String(text || "")).length > 0) && !placeOk(text, true, wanted);
