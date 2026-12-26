// Finds WordPress plugins and Firefox add-ons that many people use and nobody
// looks after.
//
// It uses the official public lists. Chrome has its own file, chrome-radar.mjs.
// It ranks what is worth a talk with the owner. Taking over works only with the owner's yes, or through the official
// team when an owner no longer answers. People trust an update from a plugin
// they installed, so a new owner must tell them and may not hide advertising.
const API = 'https://api.wordpress.org/plugins/info/1.2/'; const DAY_MS = 24 * 60 * 60 * 1000;
const COMPANIES = /\b(automattic|wordpress\.org|woocommerce|woothemes|wordpress contributors|sakurainternet|yoast|google|facebook|meta|microsoft|paypal|stripe|mailchimp|godaddy|hubspot|elementor|syed balkhi|awesome motive|wpdeveloper|themeisle|jetpack|godaddy|cloudflare|bluehost|siteground|hostinger|firefox|mozilla|capital one|cisco|norton\w*|honey|apple|bosa|qwant|mendeley|logitech|avira|avast|avg|mcafee|kaspersky|bitdefender|adobe|amazon|ebay|yahoo|duckduckgo|dropbox|evernote|vue\.js|phantom|metamask|opera|samsung|ibm|oracle|zoom|slack|ghostery|grammarly|workona|blackbox ai|zhipu\w*|baidu|tencent|bytedance|alibaba|naver|kakao|yandex)\b|阿里巴巴|百度|腾讯|\b(inc|ltd|llc|gmbh|corp|corporation|limited)\b\.?$/i;
/** Add-ons that move your searches to another search page. Nobody should want to inherit them. */
const SEARCH_CHANGER = /custom web search|(&|and) (web )?search$/i;
/** Words that show a business behind a name. Whole words only, so "Vince" and "medial" do not match. */
const BRANDS = ['dnslytics', 'yikes', 'rtowebsites', 'pontet', 'gmbh', 'inc', 'llc', 'ltd', 'corp']; const TRADE = ['labs', 'studio', 'agency', 'media', 'digital', 'solutions', 'technologies', 'systems', 'software', 'group', 'ventures', 'apps', 'interactive'];
/** A domain part may also end with one of these, such as "acmelabs". Short marks would hit normal words. */
const ENDINGS = /.{3}(labs|studios?|agency|digital|solutions|technologies|software|systems|ventures|gmbh)$/;
const FREE_MAIL = /^(gmail|googlemail|outlook|hotmail|live|msn|icloud|me|mac|proton|protonmail|pm|yahoo|ymail|aol|gmx|web|mail|yandex|qq|163|126|zoho|fastmail|tutanota|duck|hey)\./;
const PUBLIC_HOST = /(^|\.)(github\.com|github\.io|gitlab\.com|gitlab\.io|google\.com|notion\.site|notion\.so|wixsite\.com|wordpress\.com|blogspot\.com|medium\.com|discord\.gg|t\.me|twitter\.com|x\.com|facebook\.com|reddit\.com|netlify\.app|vercel\.app|web\.app|mozilla\.org|wordpress\.org|chrome\.google\.com|chromewebstore\.google\.com)$/;
const words = value => String(value ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const host = value => { try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
/** Names before the @ that stand for a business, not for one person. */
const ROLES = /^(it|support|mysupport|info|admin|contact|hello|sales|help|team|office|service|vote|extensions?|apps|feedback|marketing)([-.+_]|$)/;
/** Why an owner looks like a company, or null. `extra` may give company, website, email and slug. */
export function ownerReason(owner, name, { company = null, website = null, email = null, slug = null } = {}) {
  if (COMPANIES.test(String(owner ?? '')) || (company && COMPANIES.test(company))) return 'a large or registered company';
  if (SEARCH_CHANGER.test(String(name ?? ''))) return 'changes the search page';
  const mark = (list, marks) => list.find(word => marks.includes(word));
  for (const [what, text] of [['owner', owner], ['company', company]]) { const found = mark(words(text), [...BRANDS, ...TRADE]); if (found) return `${what} says "${found}"`; }
  const [local = '', domain = ''] = String(email ?? '').toLowerCase().split('@'); const own = at => Boolean(at) && !FREE_MAIL.test(at) && !PUBLIC_HOST.test(at); const who = String(owner ?? '').trim();
  if (/^https?:|\.(com|io|ru|app|org|net|co|ai)\b/i.test(who)) return 'owner is a web address';
  if (/(^|[\s_-])(interactive|apps|team)$/i.test(who)) return 'owner is a team, not a person';
  const ends = /\s/.test(who) ? null : who.toLowerCase().match(ENDINGS); if (ends) return `owner says "${ends[1]}"`;
  // Without a person's name, a brand that matches its own website or a shared mailbox is a business.
  if (who && firstName(who) === 'there') {
    const flat = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''); const mailbox = flat(local);
    // The domain or product name before the @ is a business too, unless it is simply the owner's own handle.
    if (own(domain) && (ROLES.test(local) || (mailbox !== flat(who) && [domain.split('.')[0], shortName(name)].map(flat).includes(mailbox)))) return 'a shared mailbox on its own domain';
    const brand = who.toLowerCase().replace(/[^a-z0-9]/g, ''); const labels = [domain, host(website)].filter(own).map(at => { const parts = at.split('.'); return String(parts.length > 2 && /^(co|com)$/.test(parts.at(-2)) ? parts.at(-3) : parts.at(-2) ?? parts[0]).replace(/-/g, ''); });
    if (who !== who.toLowerCase() && brand.length >= 3 && labels.some(label => label === brand || (brand.length >= 5 && label.includes(brand)))) return 'owner is named like its own website';
  }
  for (const [what, at] of [['website', host(website)], ['email domain', domain]]) {
    if (!own(at)) continue;
    const parts = at.split('.').slice(0, -1).flatMap(part => [part, ...part.split('-')]); const found = mark(parts, [...BRANDS, ...TRADE]) ?? parts.find(part => ENDINGS.test(part) || BRANDS.slice(0, 4).some(brand => part.includes(brand)));
    if (found) return `${what} says "${found}"`;
  }
  // A slug also describes the tool ("social-media-..."), so only company names count there.
  const found = mark(words(slug), BRANDS); return found ? `slug says "${found}"` : null;
}
export const isLargeOwner = (owner, name, extra) => ownerReason(owner, name, extra) !== null;
/** An address that no person reads, or that is not the owner's own. */
export function badEmail(email) {
  const match = String(email ?? '').trim().toLowerCase().match(/^([^\s@<>"]+)@([^\s@<>"]+\.[a-z]{2,})$/); if (!match) return true; const [, local, domain] = match;
  return local.length < 2 || /no-?_?reply|do-?_?not-?_?reply/.test(`${local}@${domain}`) || domain === 'google.com' || /(^|\.)(incoming|reply)\.(gitlab|github)\.com$/.test(domain) || (/(^|\.)gitlab\./.test(domain) && /incoming|issue|\+/.test(local)) || (domain === 'github.com' && /notifications|reply|issue|support/.test(local)) || domain === 'users.noreply.github.com';
}
const plain = value => String(value ?? '').replace(/<[^>]*>/g, '').replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

export function readPlugin(item, now) {
  const updated = Date.parse(String(item.last_updated ?? '').slice(0, 10)); if (!/^[a-z0-9-]{1,200}$/.test(item.slug ?? '') || !Number.isFinite(updated)) return null;
  const votes = Number(item.num_ratings) || 0; const bad = Object.entries(item.ratings ?? {}).filter(([stars]) => Number(stars) <= 2).reduce((sum, [, count]) => sum + Number(count), 0);
  return { slug: item.slug, name: plain(item.name).slice(0, 120), author: plain(item.author).slice(0, 80), profile: /^https:\/\/profiles\.wordpress\.org\//.test(item.author_profile ?? '') ? item.author_profile : null, unit: 'websites', shop: 'WordPress', installs: Number(item.active_installs) || 0, days: Math.floor((now - updated) / DAY_MS), updated: String(item.last_updated).slice(0, 10), tested: String(item.tested ?? '').slice(0, 12), votes, bad, unanswered: Math.max(0, (Number(item.support_threads) || 0) - (Number(item.support_threads_resolved) || 0)), wanted: Object.hasOwn(item.tags ?? {}, 'adopt-me'), page: `https://wordpress.org/plugins/${item.slug}/` };
}
/** Many users, no care for a year, and no large company behind it. */
export const isOrphan = plugin => plugin.wanted ? plugin.installs >= 200 : plugin.installs >= 5000 && plugin.days >= 365 && !COMPANIES.test(plugin.author) && !SEARCH_CHANGER.test(plugin.name);
export const orphanScore = plugin => Math.log10(plugin.installs + 1) * 20 + Math.min(plugin.days / 365, 4) * 8 + Math.min(plugin.unanswered, 10) * 2 + (plugin.wanted ? 40 : 0);

/** One small piece: the list of plugins whose owners look for someone, and one page of the most used. */
export async function scanPlugins({ page, fetchImpl = fetch, now = Date.now() }) {
  const ask = async fields => {
    const query = new URLSearchParams({ action: 'query_plugins', 'request[per_page]': '100', ...Object.fromEntries(['description', 'sections', 'icons', 'banners', 'versions', 'screenshots'].map(name => [`request[fields][${name}]`, '0'])), ...fields });
    const response = await fetchImpl(`${API}?${query}`, { headers: { accept: 'application/json', 'user-agent': 'UberBondPluginRadar/1.0' }, signal: AbortSignal.timeout(30_000) }); if (!response.ok) throw new Error(`WordPress answered ${response.status}`);
    return (await response.json()).plugins ?? [];
  };
  const found = await ask({ 'request[browse]': 'popular', 'request[page]': String(page) }); const wanted = page === 1 ? await ask({ 'request[tag]': 'adopt-me' }) : [];
  const read = [...wanted.map(item => ({ ...item, tags: { ...item.tags, 'adopt-me': 'adopt-me' } })), ...found].map(item => readPlugin(item, now)).filter(Boolean);
  return { orphans: read.filter(isOrphan), read: read.length, smallest: found.length ? Math.min(...found.map(item => Number(item.active_installs) || 0)) : 0 };
}
/** The same facts for a Firefox add-on. The number is people who use it on a normal day. */
export function readAddon(item, now) {
  const updated = Date.parse(item.last_updated ?? ''); if (!/^[\p{L}\p{N}._~%-]{1,200}$/u.test(item.slug ?? '') || !Number.isFinite(updated) || item.is_disabled) return null;
  const word = value => typeof value === 'string' ? value : value?.['en-US'] ?? Object.values(value ?? {})[0] ?? ''; const promoted = Array.isArray(item.promoted) ? item.promoted.length > 0 : Boolean(item.promoted); const author = item.authors?.[0];
  return { slug: `firefox/${item.slug}`, name: plain(word(item.name)).slice(0, 120), email: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(word(item.support_email)) ? word(item.support_email) : null, website: /^https?:\/\//.test(word(item.homepage?.url ?? item.homepage)) ? word(item.homepage?.url ?? item.homepage) : null, author: plain(author?.name).slice(0, 80), profile: /^https:\/\/addons\.mozilla\.org\//.test(author?.url ?? '') ? author.url : null, unit: 'daily users', shop: 'Firefox', installs: Number(item.average_daily_users) || 0, days: Math.floor((now - updated) / DAY_MS), updated: item.last_updated.slice(0, 10), tested: null, votes: Number(item.ratings?.count) || 0, bad: 0, rating: Number(item.ratings?.average) || null, unanswered: 0, wanted: false, promoted, page: `https://addons.mozilla.org/en-US/firefox/addon/${encodeURIComponent(item.slug)}/` };
}
export async function scanAddons({ page, fetchImpl = fetch, now = Date.now() }) {
  const response = await fetchImpl(`https://addons.mozilla.org/api/v5/addons/search/?type=extension&app=firefox&sort=users&page_size=50&page=${page}`, { headers: { accept: 'application/json', 'user-agent': 'UberBondPluginRadar/1.0' }, signal: AbortSignal.timeout(30_000) }); if (!response.ok) throw new Error(`Firefox answered ${response.status}`);
  const found = (await response.json()).results ?? []; const read = found.map(item => readAddon(item, now)).filter(Boolean);
  return { orphans: read.filter(item => !item.promoted && isOrphan(item)), read: read.length, smallest: found.length ? Math.min(...found.map(item => Number(item.average_daily_users) || 0)) : 0 };
}
const said = plugin => (plugin.complaints ?? []).map(item => item.text ?? '').join(' \n ');
/** What the public facts warn about, before anyone writes to the owner. */
export function flags(plugin) {
  const heard = said(plugin);
  return { alreadyMonetized: plugin.offersInAppPurchases === true || plugin.alreadySells === true || /\b(paid|lifetime|pro version|premium version|subscription)\b/i.test(heard), malwareRisk: /\b(malware|spyware|adware|steals?|stealing|stolen|virus|trojan)\b/i.test(heard), lifetimeTrap: /\blifetime\s+(licen[cs]e|deal|access|plan|purchase|pro|premium|membership)\b|\b(bought|paid for|purchased)\b[^.]{0,30}\blifetime\b/i.test(`${heard} ${plugin.summary ?? ''}`) };
}
/** A tool that does one small thing in one click. Nobody pays for it. */
const TOGGLE = /\b(mute (the )?tabs?|view image|(toggle|disable|quick|enable)[ -]javascript|javascript (toggle|switcher|on[ /]off))\b/i;
const SMALL = /\b(auto[ -]?scroll(er|ing)?|copy (all )?(tab )?urls?|copy all links|ruler|measure(ment)?|dimensions?|disable (keyboard )?shortcuts|webp|avif|overlay remover|remove overlays?|mirror|flip (video|camera)|volume (control|booster|changer|slider|adjuster|master)|(control|boost)\w* volume|page load time|load time|edit anything|docs quick create|quick create|json (viewer|formatter|view)|formatt?er for json)\b/i;
/** Looks and one-click helpers: many users, nobody pays. */
const COSMETIC = /\b(colou?red favicons?|favicon (colou?rs?|changer)|more colou?rs|social media post generator|download aliexpress images|alidownloader)\b/i;
export const commodity = plugin => TOGGLE.test(`${plugin.name} ${plugin.summary ?? ''}`) || SMALL.test(plugin.name ?? '') || COSMETIC.test(plugin.name ?? '');
/** Paddle and PayPal cannot pay an owner there, so 40% would be an empty promise. The address is only a hint. */
export const payoutBlocked = email => /@([^@\s]+\.)?(yandex\.[a-z]+|mail\.ru|[^@\s.]+\.(ru|by))$/i.test(String(email ?? '').trim());
/** Fun and home use. No company pays for these, whatever else the text says. */
const PLAY = /\b(youtube|twitch|netflix|disney|spotify|tiktok|games?|gaming|roblox|minecraft|blooket|kahoot|vpn|ad ?block(er|ing)?|new tab|wallpapers?|themes?|emojis?|anime|manga|dating|video downloader|slither\.?io|captchas?|street view|skins?|mods? (for|menu)|bots? for|\.io (mod|bots?|games?)|coupons?|cash ?back|horoscope|weather)\b/i;
/** Work that earns money. The first one that fits counts, the best paid are first. */
const NICHES = [
  ['sales and CRM', 80, /\b(salesforce|hubspot|crm|pipedrive|zoho crm|lead generation|prospecting|sales (teams?|reps?|outreach|pipeline)|cold (email|outreach)|email finder)\b/i],
  ['online sellers', 75, /\b(shopify|etsy|ebay|dropship(ping|pers?)?|amazon (seller|fba|listing|product research|keyword)|fba|asin|e-?commerce|aliexpress seller|marketplace analytics|(amazon|marketplace)\b[^.]{0,40}\bsellers?|product research)\b/i],
  ['recruiting and LinkedIn', 75, /\b(linkedin|recruit(er|ers|ing|ment)|job applications?|applicant tracking)\b/i],
  ['invoices and accounts', 70, /\b(invoic(e|es|ing)|stripe|quickbooks|xero|bookkeeping|accounting)\b/i],
  ['freelance work', 70, /\b(upwork|fiverr|freelancers?)\b/i],
  ['SEO and analytics', 70, /\b(seo|serp|backlinks?|keyword (research|tool|density)|google analytics|ga4|google tag manager|meta tags?|search console|rank check(er)?|ad ?spy|ad library|page ?speed|digital marketing|marketing tags?)\b/i],
  ['data extraction', 65, /\b(scrap(e|er|ers|ing)|web scraping|xpath|(extract|export)\w*\b[^.]{0,30}\b(data|emails?|leads?|tables?|csv|excel|contacts?)|(url|link|email|chat) (extractor|exporter))\b/i],
  ['work tools', 60, /\b(notion|gmail|google sheets|spreadsheets?|excel|jira|trello|asana|clickup|zendesk|airtable|google (docs|workspace|calendar))\b/i],
  ['meetings and transcripts', 60, /\b(transcri(be|bes|ption|pt|pts)|meetings?|google meet|zoom (meetings?|calls?)|meeting recorder|screen recorder)\b/i],
  ['testing and developers', 50, /\b(selenium|playwright|cypress|test automation|qa (testers?|engineers?)|api testing|exploratory testing|rest client|http requests?|request headers?|modify.headers|websocket client|cors|xdebug|css selectors?|web developers?|browser automation|debugging (tags|events|requests))\b/i],
  ['documents and typing', 45, /\b(text expander|text snippets?|form fill(er|ing)|auto ?fill forms|ocr|text from (image|picture)s?|page monitor(ing)?|website monitor(ing)?|chatpdf|chat with (any )?pdf|markdown)\b/i],
  ['WordPress sites', 45, /\b(wordpress|woocommerce|elementor)\b/i]
];
export function niche(plugin) {
  if (PLAY.test(plugin.name ?? '')) return null; const text = `${plugin.name} ${plugin.summary ?? ''} ${String(plugin.category ?? '').replace(/[/_]/g, ' ')}`;
  const found = NICHES.find(([, , pattern]) => pattern.test(plugin.name ?? '')) ?? (PLAY.test(plugin.summary ?? '') ? null : NICHES.find(([, , pattern]) => pattern.test(text)));
  return found ? { name: found[0], boost: found[1] } : null;
}
const usersOf = plugin => plugin.installs ?? plugin.users ?? 0;
export function moneyScore(plugin) {
  const fit = niche(plugin); if (!fit) return commodity(plugin) ? -100 : 0;
  const pain = plugin.rating && plugin.votes >= 10 ? Math.min(Math.max(0, 4.5 - plugin.rating) * 8, 12) : 0;
  return fit.boost + pain + Math.min(plugin.days / 365, 4) * 3 + Math.log10(usersOf(plugin) + 1) * 2 - (commodity(plugin) ? 100 : 0);
}
/** Only the plugins worth a letter, the best first. Every other one comes back with its reasons. */
export function shortlist(list, { least = 15_000, most = 300_000, days = 365 } = {}) {
  const kept = []; const dropped = [];
  for (const plugin of list) {
    const reasons = []; const warn = flags(plugin); const fit = niche(plugin); const broken = (plugin.complaints ?? []).some(item => item.broken); const owner = ownerReason(plugin.author ?? plugin.owner, plugin.name, { company: plugin.company, website: plugin.website, email: plugin.email, slug: plugin.slug });
    if (badEmail(plugin.email)) reasons.push('no good public email');
    if (usersOf(plugin) < least || usersOf(plugin) > most) reasons.push('users outside the range');
    if (!(plugin.days >= days)) reasons.push('updated within a year');
    if (plugin.company || plugin.trader) reasons.push('company or registered trader'); else if (owner) reasons.push(owner);
    if (commodity(plugin)) reasons.push('a one-click tool');
    if (warn.malwareRisk) reasons.push('reviews speak of malware');
    if (warn.lifetimeTrap) reasons.push('lifetime buyers to serve');
    if (payoutBlocked(plugin.email)) reasons.push('payments probably do not reach the owner (.ru or .by address)');
    // The store shows one decimal, so 4.46 is a 4.5 there and here.
    if (!(plugin.rating && Number(plugin.rating.toFixed(1)) < 4.5) && !broken) reasons.push('no sign of trouble (rating 4.5 or higher, or none)');
    if (!fit) reasons.push('no money niche');
    if (reasons.length) { dropped.push({ ...plugin, reasons }); continue; }
    kept.push({ ...plugin, score: Math.round(moneyScore(plugin)), why: [fit.name, `${usersOf(plugin).toLocaleString('en-US')} ${plugin.unit ?? 'users'}`, `last update ${plugin.updated}`, plugin.rating ? `${plugin.rating.toFixed(1)} stars from ${plugin.votes} votes` : 'users report it broken', ...(warn.alreadyMonetized ? ['already sells something'] : [])] });
  }
  return { kept: kept.sort((a, b) => b.score - a.score), dropped };
}

/** First names from many cultures, to greet a person only when we are sure it is one. */
const FIRST_NAMES = new Set(`aaron abdul abel balvin cristi abdullah abhishek abraham adam aditya adnan adrian adrien ahmad ahmed aidan aiden ajay akash akira alan albert alberto aldo alejandro aleksandar aleksandr aleksander alessandro alex alexander alexandre alexandra alexey alexis alfredo ali alice alicia alina alireza alisha allan allen alok alvaro amal amanda amar amir amit amy ana anand anas anastasia anders andre andrea andreas andrei andres andrew andrey andy angel angela angelo anil anita anja ankit ankur anna anne anthony anton antoine antonio anupam anurag arash arif arjun armando arnaud arnold aron arthur artur artem arun arvind asad ashish ashley ashok asif atsushi aurelien austin axel ayoub bala balazs barbara bart bartek bartosz bas beatriz ben benedikt benjamin bernard bernardo bert bharat bilal bill bjorn blake bo bob bogdan boris brad brandon brayan brent brett brian brice bruce bruno bryan burak byron caio caleb camila carl carlo carlos carmen carol carolina caroline casey catalin catherine cedric cesar chad chaitanya chandan charles charlie chen cheng chetan chiara chirag chloe chris christian christina christine christoph christophe christopher cindy claire claude clay damon dheeraj gojko mladen oswald vahid claudia claudio clement cody colin connor cory craig cristian cristina curtis cyril dae daisuke dale damian damien dan dana daniel daniela danielle danilo dante dariusz darko darren dave david davide dawid dean deepak deepika denis dennis derek dev devin dharmesh dhruv diana diego dima dimitri dinesh dirk divya dmitriy dmitry dominic dominik don donald dong doug douglas duc duy dylan ed eddie eddy edgar eduard eduardo edward edwin ehsan eitan elad elena eli elias elijah elisa elizabeth ella ellen emanuel emil emile emilia emilio emily emma emmanuel emre enrico enrique eric erik erika ernesto esteban ethan eugene eva evan evgeny ezequiel fabian fabien fabio fabrice fady faisal farhan fatih fatima faraz federico felipe felix feng fernando filip filipe fiona flavio florent florian francesco francis francisco franck francois frank franz fred frederic frederik fredrik gabor gabriel gabriele gael ganesh gareth garrett gary gaurav gautam gavin geoff george georgios gerald gerard german gianluca gilles giorgio giovanni giuseppe glen glenn gokhan gordon goran gourav graham grant greg gregor gregory grzegorz guilherme guillaume guillermo gunnar gustav gustavo guy hai hamid hamza hana hank hannah hans hao haris harish harold harry harsh haruki hasan hassan hayden heather hector heiko helen helena hemant henri henrik henry herbert hiroshi hitesh ho hoang holger howard hubert hugo hung hussain hussein huy ian ibrahim igor ilya ifeoma imran ines ingo ioan ion irfan irina isaac isabel isabella isaiah ismael ismail ivan ivana iwan jack jackson jacob jacopo jacques jaime jake jakob jakub jamal james jamie jan jana jane janet jared jarek jari jaroslav jason jasper javad javed javier jay jayesh jean jeff jeffrey jelle jennifer jens jeremy jeroen jerome jerry jesse jessica jesus ji jia jian jiang jiho jim jimmy jin jing jirka jiri joan joanna joao joaquin jochen joe joel joey johan johann johannes john johnny jon jonas jonathan jong joost jordan jordi jorge jose josef joseph josh joshua josip joy juan judith juho jules julia julian julie julien julio jun jung junior junaid jurgen justin jyoti kacper kai kaito kalle kamal kamil karan karel karen karim karl karol karthik kasper kate katherine katie katja kaveh kayla kazuki keith ken kenji kenneth kenny kenta kerem kevin khaled khalid kieran kim kiran kirill klaus koen kohei konrad konstantin koray kris kristian kristof krzysztof kuba kumar kunal kurt kyle kyu laith lamar lars lasse laszlo laura lauren laurent lawrence lazar leah leandro lee lei leif leila lena leo leon leonard leonardo leonid leticia levi li lia liam lidia lili lim lin linda ling lisa liu liviu liz lloyd logan loic lorenz lorenzo lorin lou louis louise loïc luc luca lucas lucia lucian luciano lucie lucy ludovic luigi luis lukas luke lukasz lutz lydia lynn maciej madison magdalena magnus mahdi mahesh mahmoud maja makoto maksim malik manish manoj manuel marc marcel marcelo marcin marco marcos marcus marek margaret maria mariam marian mariana marie mariia marina mario marius marjan mark marko markus marta martha martin martina marty marvin mary masato massimo mate mateo mateus mateusz matheus mathew mathias mathieu matias matt matteo matthew matthias matti mattia maurice mauricio mauro max maxim maxime maximilian maya mayank mazen md megan mehdi mehmet mei melanie melissa merlin mert meruem micael michael michaela michal michel michele michelle mickael miguel mihai mihail mika mikael mike mikhail miki milan milena miles milos min minh mira mirko miroslav mitchell mohamad mohamed mohammad mohammed mohit moises monica moritz morten mostafa moustafa muhammad murali murat mustafa nabil nadia nadine nam nancy naoki naomi narendra nasir natalia natalie nate nathan nathaniel naveen nazar neal neeraj neil nelson nemanja neo nick nicklas nickolas nico nicola nicolae nicolas nicole niels nihal nik nikhil nikita nikola nikolai nikolaj nikolas nikos nils nima nina nir nisha nitin niv noah noam noel nolan nora norbert norman nuno oana octavian oded ognjen olaf ole oleg oleksandr olga oliver olivia olivier omar omer ondrej onur orhan ori oriol orlando oscar osman oswaldo otto ovidiu owen pablo paco padraig pamela pankaj paola paolo parth pascal pasha pat patricia patrick patrik paul paula paulina paulo pavel pavlo pawel pedro pelle pengfei per peter petr petra petros phil philip philipp philippe phillip phong pierre pierrick pieter pietro ping pinto piotr pooja prakash pranav prasad prashant pratik praveen prem preston priya priyanka quang quentin quinn rachel radek radoslav radu rafael rafal raghav rahul rainer raj rajan rajat rajesh rakesh ralf ralph ram rami ramin ramiro ramon ran randall randy ranjan raphael rashid raul ravi ray raymond rayan reda reece reid reiner rekha remi remy renan renato rene reza ricardo riccardo richard rick ricky rico riku rishabh rishi rita ritesh ritu rob robbie robert roberto robin rocco rodolfo rodrigo roger rohan rohit roi roland rolf roman romain romeo ron ronald ronan ronen roni ronny rory rosa rosario rose ross roy ruben rudolf rui rune rupert rupesh russ russell rustam ruth ruud ryan ryo ryota saad sabrina sachin sacha saeed safwan sagar sahil said sajid sakshi sal salah saleem salim salman salvador sam samantha sameer sami samir samuel samy sandeep sander sandra sandro sanjay santiago santosh sara sarah sasha sascha satish satoshi saul saurabh savvas sayed scott sean seb sebastian sebastien seif selim sen seong serge sergei sergey sergio seth shahid shai shaked shan shane shankar shannon shaul shaun shawn shay sheng shi shin shiva shivam shlomo shoaib shubham shunsuke siddharth sidney siegfried sigurd silas silvia silvio simeon simon simone sina sinan siva sjoerd slava slawomir sneha soham sohail sol solomon sonia sonja sophia sophie soren sota spencer srinivas stacy stan stanislav stefan stefano stelian stella sten stepan stephan stephane stephanie stephen sterling steve steven stian stijn stuart subhash sudhir suhail sujit suman sumit sunil suraj surya susan sushil sven svetlana swapnil swati syed sylvain szymon tadas taha tahir takashi takumi takuya tal talha tamar tamas tamer tan tanguy tanmay tanya tao tariq tarun tatiana tayyab ted teemu tejas teo teodor teresa terry thabo thai thales thanh thang theo theodore theodoros thiago thibault thibaut thien thierry thijs thilo thomas thorsten tiago tianyu tiberiu tien tijmen tillman tim timo timon timothee timothy timur tina ting tino tobias toby todd tom tomas tomasz tommaso tommy tomoya tong toni tony torben torsten toshiki tracy travis tremaine trent trevor tristan tristram troy trung tuan tudor tuomas turgut tushar ty tyler tymon tymoteusz tyson udit ugo ujjwal ulf ulrich umar umberto umut upendra uri uriel usama utkarsh uwe vadim vaibhav valentin valentina valeria valeriy valery vamsi vanessa vani varun vasco vasile vasily vatsal vedant veli venkat vera vered veronica vic vicente victor victoria vidal vignesh vijay vikas vikram viktor vilius ville vimal vinay vince vincent vinicius vinit vinod vipin vipul viral virgil vishal vishnu vito vitor vitaliy vitaly vittorio viv vivek vivian vlad vladimir vladislav vojtech volkan volker wade wael wahid wail walid walter wang warren wassim wayne wei wen wendy wenjie werner wes wesley wessam wiktor wilbert wilfried will willem william willian willy wilson winston wisam wojciech wolfgang won woody wouter wu xavi xavier xi xia xiang xiao xiaoming xin xing xu xuan yaakov yacine yahya yair yakov yan yang yaniv yann yannick yannis yao yaron yaroslav yash yasir yasmin yasser yazan ye yehuda yen yi yifan yigal ying yiannis yitzhak yo yoann yoav yogesh yohan yohann yonatan yong yoni yoon yoram yorick yoshi yosuke yotam youcef youness young yousef youssef yu yuan yudi yue yuhang yuichi yuki yukio yun yung yunus yuri yuriy yury yusuf yuta yuto yuval yves yvonne zach zachary zack zafer zahid zain zak zaki zander zara zbigniew zdenek zeeshan zeynep zhang zhao zheng zhenya zhi zhong zhou zhu zi zia ziad zied zikri zoe zohar zoltan zoran zsolt zuzana zvi`.split(/\s+/));
/** Words that make a name a brand, a team or a slogan. */
const NOT_NAMES = new Set([...TRADE, ...BRANDS, ...'the a an and for of to by with my our your app apps dev devs developer developers team teams tool tools tech web chrome extension extensions plugin plugins official online free pro best easy quick smart super simple cool new open source code coder project projects club io ai soft ware world hub zone box lab net site shop store data cloud page tab tabs browser google mr mrs dr sir seo crm sales email mail market marketing design designs creative support help info hello contact admin service services company community foundation university school software studio one all go get just not only plus max mini auto fast sheet sheets notion gmail linkedin amazon shopify meet video audio screen link links note notes task tasks time day life work job jobs money'.split(' ')]);
const nameLike = word => /^\p{L}[\p{L}'’-]+$/u.test(word) && (!/^\p{Lu}{3,}$/u.test(word) || FIRST_NAMES.has(word.toLowerCase())) && !/\p{Ll}\p{Lu}/u.test(word);
/** "kim.sample" as an owner or before the @ is a first and a family name, when the first part is a common first name. */
const dottedName = text => { const [, first] = String(text ?? '').trim().toLowerCase().match(/^(\p{L}{3,})\.\p{L}/u) ?? []; return first && FIRST_NAMES.has(first) && !NOT_NAMES.has(first) ? first[0].toUpperCase() + first.slice(1) : null; };
/** The first name to greet, or "there" when not sure. Only a common first name counts, so a handle or brand never does. */
export function firstName(author, email = '') { const name = nameOf(author); return name !== 'there' ? name : dottedName(author) ?? dottedName(String(email ?? '').split('@')[0]) ?? 'there'; }
function nameOf(author) {
  const parts = String(author ?? '').replaceAll('_', ' ').trim().replace(/\s*[([].*?[)\]]\s*/g, ' ').trim().split(/\s+/).filter(Boolean);
  // A handle such as "kim-example" is two words; "Jean-Pierre" stays one.
  if (/-\p{Ll}/u.test(parts[0] ?? '')) parts.splice(0, 1, ...parts[0].split('-').filter(Boolean));
  const [first] = parts;
  if (!first || parts.length > 4 || !nameLike(first) || /[@\d_/\\,|&+:!?]/.test(parts.join(' ')) || parts.some(part => NOT_NAMES.has(part.toLowerCase().replace(/\.$/, '')) || /\.\p{L}{2,}/u.test(part))) return 'there';
  const plainName = first.toLowerCase().split(/[-'’]/)[0].normalize('NFD').replace(/\p{M}/gu, ''); const known = FIRST_NAMES.has(plainName) || FIRST_NAMES.has(first.toLowerCase());
  // A common first name, alone or before a family name. Brands such as "Study Outlaws" fail here.
  if (!known || !parts.every(part => nameLike(part) || /^(\p{Lu}+|\p{Lu}\.)$/u.test(part))) return 'there';
  return first[0].toLocaleUpperCase('en-US') + (first === first.toLocaleUpperCase('en-US') ? first.slice(1).toLocaleLowerCase('en-US') : first.slice(1));
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const shortName = name => { const cut = String(name ?? '').split(/\s+[-–—|]\s+|\s*[:|(｜：（【]\s*|\s*[,，]\s+/)[0].trim(); const short = cut.length >= 4 ? cut : String(name ?? '').trim(); return short.length > 45 ? short.slice(0, 45).replace(/\s\S*$/, '') : short; };
const cutQuote = text => { const clean = String(text).replace(/[“”"]/g, "'").replace(/[\[\]]/g, '').trim(); const list = clean.split(/\s+/); return list.length > 16 || clean.length > 100 ? `${list.slice(0, 16).join(' ').slice(0, 100)}…` : clean.replace(/[.\s]+$/, ''); };
function checkedDetail(plugin) {
  if (plugin.detail) return String(plugin.detail).trim();
  const when = String(plugin.updated ?? '').match(/^(\d{4})-(\d{2})/); const complaint = plugin.complaints?.find(item => item.broken);
  if (complaint) return `A recent user of ${shortName(plugin.name)} wrote: “${cutQuote(complaint.text)}”.${when ? ` The last version is from ${MONTHS[Number(when[2]) - 1]} ${when[1]}.` : ''}`;
  // No letter without a fault that somebody saw. The square brackets stop it from going out.
  return `[Use ${shortName(plugin.name)} once and write here the exact fault you saw, with the version.]`;
}
export function orphanMessage(plugin, senderName) {
  const chrome = plugin.shop === 'Chrome'; const sells = flags(plugin).alreadyMonetized;
  const access = chrome ? 'You could add me as an Item Manager in your Chrome Web Store account, so the listing stays yours.' : plugin.shop === 'Firefox' ? 'You could add me as a developer on the add-on page, and you stay the owner.' : 'You could add me as a committer on WordPress.org, and you stay the owner.';
  const deal = sells ? 'After that I could look after repairs. Only new Pro revenue is shared, 40% of the net to you, in writing; what you earn now stays yours.' : 'After that, if you like the work, I could add an optional Pro version. You get 40% of net Pro revenue, in writing.';
  const letter = (how, then) => [`Hi ${firstName(plugin.author, plugin.email)},`, '', checkedDetail(plugin), '', `${plugin.wanted ? 'I saw that you look for help with it. ' : ''}I would like to fix one real issue first, free, so you can read the code before you decide. ${how}`, '', then, '', 'A short no is enough and I will not write again.', '', senderName].join('\n');
  const full = letter(access, `${deal} Every feature that is free today stays free, with no ads and no trackers.`);
  if (full.split(/\s+/).length < 130) return full;
  // A long checked finding leaves less room, so the offer is said shorter.
  const role = chrome ? 'Add me as an Item Manager and the listing stays yours.' : 'You add me as a developer and stay the owner.';
  return letter(role, `${sells ? 'Later I could look after repairs: only new Pro revenue is shared, 40% of the net to you, and your income now stays yours.' : 'If you like the work, an optional Pro version: 40% of net Pro revenue to you, in writing.'} All that is free now stays free, no ads or trackers.`);
}
/** Every rule that a letter breaks. An empty list means it may go out. */
export function messageProblems(text, plugin = {}) {
  const problems = []; const add = (broken, what) => { if (broken) problems.push(what); };
  add(/^\s*(hi|hello|hey)\s*[,!.:]?\s*$/im.test(text), 'bare greeting');
  add(/\[[^\]\n]*\]/.test(text), 'placeholder in square brackets');
  add(text.split(/\s+/).filter(Boolean).length > 150, 'over 150 words');
  if (plugin.shop === 'Chrome') { add(!/Item Manager/.test(text), 'no Item Manager offer'); add(!/40%/.test(text), 'no 40% share'); add(!(/\bfix\b/i.test(text) && /\bfree\b/i.test(text)), 'no free fix'); }
  add(flags(plugin).alreadyMonetized && /a paid version/i.test(text), 'offers a paid version to one that already sells');
  add(/runs well in today/i.test(text), 'says "runs well in today"');
  add(/I saw that the last update/i.test(text), 'talks about the last update instead of a fault'); add(/as I read it|later, maybe/i.test(text), 'sounds unsure');
  return problems;
}

/** What unhappy users wrote lately, from the official services. Names of the writers are dropped. */
export async function readComplaints(plugin, { fetchImpl = fetch, now = Date.now(), most = 3 } = {}) {
  const headers = { accept: 'application/json', 'user-agent': 'UberBondPluginRadar/1.0' }; const ask = async url => { const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30_000) }); return response.ok ? response.json() : null; }; let list = [];
  if (plugin.shop === 'Firefox') { const data = await ask(`https://addons.mozilla.org/api/v5/ratings/rating/?addon=${encodeURIComponent(plugin.slug.slice(8))}&score=1,2&page_size=25`); list = (data?.results ?? []).map(item => ({ stars: item.score, date: String(item.created ?? '').slice(0, 10), text: plain(item.body) })); }
  else { const data = await ask(`${API}?action=plugin_information&request[slug]=${encodeURIComponent(plugin.slug)}&request[fields][reviews]=1&request[fields][sections]=1`); const html = data?.sections?.reviews ?? ''; list = html.split(/<div class="review">/).slice(1).map(part => ({ stars: Number(part.match(/data-rating="(\d)"/)?.[1] ?? 5), date: Number.isFinite(Date.parse(part.match(/review-date">([^<]+)/)?.[1] ?? '')) ? new Date(Date.parse(part.match(/review-date">([^<]+)/)[1])).toISOString().slice(0, 10) : '', text: plain((part.match(/review-title">([^<]*)/)?.[1] ?? '') + '. ' + (part.match(/review-body">([\s\S]*?)<\/div>/)?.[1] ?? '')) })).filter(item => item.stars <= 2); }
  const broken = /not work|doesn.?t work|stopped|broke|bug|crash|error|useless|fail|no longer|dead|outdated|abandon|update|incompatib|fatal/i; return list.filter(item => item.text.length > 8 && item.date && now - Date.parse(item.date) < 3 * 365 * DAY_MS).sort((a, b) => Number(broken.test(b.text)) - Number(broken.test(a.text)) || b.date.localeCompare(a.date)).slice(0, most).map(item => ({ ...item, text: item.text.slice(0, 220), broken: broken.test(item.text) }));
}
