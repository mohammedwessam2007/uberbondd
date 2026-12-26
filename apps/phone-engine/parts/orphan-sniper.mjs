#!/usr/bin/env node
// Built from UberBond by scripts/build-phone-engine.mjs. Do not edit. Source cfd45405e86974963d3be64e9d4fec2b

// packages/orphan-sniper/index.mjs
import fs from "node:fs";
import path from "node:path";

// src/orphan-radar.mjs
var API = "https://api.wordpress.org/plugins/info/1.2/";
var DAY_MS = 24 * 60 * 60 * 1e3;
var COMPANIES = /\b(automattic|wordpress\.org|woocommerce|woothemes|wordpress contributors|sakurainternet|yoast|google|facebook|meta|microsoft|paypal|stripe|mailchimp|godaddy|hubspot|elementor|syed balkhi|awesome motive|wpdeveloper|themeisle|jetpack|godaddy|cloudflare|bluehost|siteground|hostinger|firefox|mozilla|capital one|cisco|norton\w*|honey|apple|bosa|qwant|mendeley|logitech|avira|avast|avg|mcafee|kaspersky|bitdefender|adobe|amazon|ebay|yahoo|duckduckgo|dropbox|evernote|vue\.js|phantom|metamask|opera|samsung|ibm|oracle|zoom|slack|ghostery|grammarly|workona|blackbox ai|zhipu\w*|baidu|tencent|bytedance|alibaba|naver|kakao|yandex)\b|阿里巴巴|百度|腾讯|\b(inc|ltd|llc|gmbh|corp|corporation|limited)\b\.?$/i;
var SEARCH_CHANGER = /custom web search|(&|and) (web )?search$/i;
var BRANDS = ["dnslytics", "yikes", "rtowebsites", "pontet", "gmbh", "inc", "llc", "ltd", "corp"];
var TRADE = ["labs", "studio", "agency", "media", "digital", "solutions", "technologies", "systems", "software", "group", "ventures", "apps", "interactive"];
var ENDINGS = /.{3}(labs|studios?|agency|digital|solutions|technologies|software|systems|ventures|gmbh)$/;
var FREE_MAIL = /^(gmail|googlemail|outlook|hotmail|live|msn|icloud|me|mac|proton|protonmail|pm|yahoo|ymail|aol|gmx|web|mail|yandex|qq|163|126|zoho|fastmail|tutanota|duck|hey)\./;
var PUBLIC_HOST = /(^|\.)(github\.com|github\.io|gitlab\.com|gitlab\.io|google\.com|notion\.site|notion\.so|wixsite\.com|wordpress\.com|blogspot\.com|medium\.com|discord\.gg|t\.me|twitter\.com|x\.com|facebook\.com|reddit\.com|netlify\.app|vercel\.app|web\.app|mozilla\.org|wordpress\.org|chrome\.google\.com|chromewebstore\.google\.com)$/;
var words = (value) => String(value ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
var host = (value) => {
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
};
var ROLES = /^(it|support|mysupport|info|admin|contact|hello|sales|help|team|office|service|vote|extensions?|apps|feedback|marketing)([-.+_]|$)/;
function ownerReason(owner, name, { company = null, website = null, email = null, slug = null } = {}) {
  if (COMPANIES.test(String(owner ?? "")) || company && COMPANIES.test(company)) return "a large or registered company";
  if (SEARCH_CHANGER.test(String(name ?? ""))) return "changes the search page";
  const mark = (list, marks) => list.find((word) => marks.includes(word));
  for (const [what, text] of [["owner", owner], ["company", company]]) {
    const found2 = mark(words(text), [...BRANDS, ...TRADE]);
    if (found2) return `${what} says "${found2}"`;
  }
  const [local = "", domain = ""] = String(email ?? "").toLowerCase().split("@");
  const own = (at) => Boolean(at) && !FREE_MAIL.test(at) && !PUBLIC_HOST.test(at);
  const who = String(owner ?? "").trim();
  if (/^https?:|\.(com|io|ru|app|org|net|co|ai)\b/i.test(who)) return "owner is a web address";
  if (/(^|[\s_-])(interactive|apps|team)$/i.test(who)) return "owner is a team, not a person";
  const ends = /\s/.test(who) ? null : who.toLowerCase().match(ENDINGS);
  if (ends) return `owner says "${ends[1]}"`;
  if (who && firstName(who) === "there") {
    const flat = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const mailbox = flat(local);
    if (own(domain) && (ROLES.test(local) || mailbox !== flat(who) && [domain.split(".")[0], shortName(name)].map(flat).includes(mailbox))) return "a shared mailbox on its own domain";
    const brand = who.toLowerCase().replace(/[^a-z0-9]/g, "");
    const labels = [domain, host(website)].filter(own).map((at) => {
      const parts = at.split(".");
      return String(parts.length > 2 && /^(co|com)$/.test(parts.at(-2)) ? parts.at(-3) : parts.at(-2) ?? parts[0]).replace(/-/g, "");
    });
    if (who !== who.toLowerCase() && brand.length >= 3 && labels.some((label) => label === brand || brand.length >= 5 && label.includes(brand))) return "owner is named like its own website";
  }
  for (const [what, at] of [["website", host(website)], ["email domain", domain]]) {
    if (!own(at)) continue;
    const parts = at.split(".").slice(0, -1).flatMap((part) => [part, ...part.split("-")]);
    const found2 = mark(parts, [...BRANDS, ...TRADE]) ?? parts.find((part) => ENDINGS.test(part) || BRANDS.slice(0, 4).some((brand) => part.includes(brand)));
    if (found2) return `${what} says "${found2}"`;
  }
  const found = mark(words(slug), BRANDS);
  return found ? `slug says "${found}"` : null;
}
var isLargeOwner = (owner, name, extra) => ownerReason(owner, name, extra) !== null;
function badEmail(email) {
  const match = String(email ?? "").trim().toLowerCase().match(/^([^\s@<>"]+)@([^\s@<>"]+\.[a-z]{2,})$/);
  if (!match) return true;
  const [, local, domain] = match;
  return local.length < 2 || /no-?_?reply|do-?_?not-?_?reply/.test(`${local}@${domain}`) || domain === "google.com" || /(^|\.)(incoming|reply)\.(gitlab|github)\.com$/.test(domain) || /(^|\.)gitlab\./.test(domain) && /incoming|issue|\+/.test(local) || domain === "github.com" && /notifications|reply|issue|support/.test(local) || domain === "users.noreply.github.com";
}
var plain = (value) => String(value ?? "").replace(/<[^>]*>/g, "").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
function readPlugin(item, now) {
  const updated = Date.parse(String(item.last_updated ?? "").slice(0, 10));
  if (!/^[a-z0-9-]{1,200}$/.test(item.slug ?? "") || !Number.isFinite(updated)) return null;
  const votes = Number(item.num_ratings) || 0;
  const bad = Object.entries(item.ratings ?? {}).filter(([stars]) => Number(stars) <= 2).reduce((sum, [, count]) => sum + Number(count), 0);
  return { slug: item.slug, name: plain(item.name).slice(0, 120), author: plain(item.author).slice(0, 80), profile: /^https:\/\/profiles\.wordpress\.org\//.test(item.author_profile ?? "") ? item.author_profile : null, unit: "websites", shop: "WordPress", installs: Number(item.active_installs) || 0, days: Math.floor((now - updated) / DAY_MS), updated: String(item.last_updated).slice(0, 10), tested: String(item.tested ?? "").slice(0, 12), votes, bad, unanswered: Math.max(0, (Number(item.support_threads) || 0) - (Number(item.support_threads_resolved) || 0)), wanted: Object.hasOwn(item.tags ?? {}, "adopt-me"), page: `https://wordpress.org/plugins/${item.slug}/` };
}
var isOrphan = (plugin) => plugin.wanted ? plugin.installs >= 200 : plugin.installs >= 5e3 && plugin.days >= 365 && !COMPANIES.test(plugin.author) && !SEARCH_CHANGER.test(plugin.name);
async function scanPlugins({ page, fetchImpl = fetch, now = Date.now() }) {
  const ask = async (fields) => {
    const query = new URLSearchParams({ action: "query_plugins", "request[per_page]": "100", ...Object.fromEntries(["description", "sections", "icons", "banners", "versions", "screenshots"].map((name) => [`request[fields][${name}]`, "0"])), ...fields });
    const response = await fetchImpl(`${API}?${query}`, { headers: { accept: "application/json", "user-agent": "UberBondPluginRadar/1.0" }, signal: AbortSignal.timeout(3e4) });
    if (!response.ok) throw new Error(`WordPress answered ${response.status}`);
    return (await response.json()).plugins ?? [];
  };
  const found = await ask({ "request[browse]": "popular", "request[page]": String(page) });
  const wanted = page === 1 ? await ask({ "request[tag]": "adopt-me" }) : [];
  const read = [...wanted.map((item) => ({ ...item, tags: { ...item.tags, "adopt-me": "adopt-me" } })), ...found].map((item) => readPlugin(item, now)).filter(Boolean);
  return { orphans: read.filter(isOrphan), read: read.length, smallest: found.length ? Math.min(...found.map((item) => Number(item.active_installs) || 0)) : 0 };
}
function readAddon(item, now) {
  const updated = Date.parse(item.last_updated ?? "");
  if (!/^[\p{L}\p{N}._~%-]{1,200}$/u.test(item.slug ?? "") || !Number.isFinite(updated) || item.is_disabled) return null;
  const word = (value) => typeof value === "string" ? value : value?.["en-US"] ?? Object.values(value ?? {})[0] ?? "";
  const promoted = Array.isArray(item.promoted) ? item.promoted.length > 0 : Boolean(item.promoted);
  const author = item.authors?.[0];
  return { slug: `firefox/${item.slug}`, name: plain(word(item.name)).slice(0, 120), email: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(word(item.support_email)) ? word(item.support_email) : null, website: /^https?:\/\//.test(word(item.homepage?.url ?? item.homepage)) ? word(item.homepage?.url ?? item.homepage) : null, author: plain(author?.name).slice(0, 80), profile: /^https:\/\/addons\.mozilla\.org\//.test(author?.url ?? "") ? author.url : null, unit: "daily users", shop: "Firefox", installs: Number(item.average_daily_users) || 0, days: Math.floor((now - updated) / DAY_MS), updated: item.last_updated.slice(0, 10), tested: null, votes: Number(item.ratings?.count) || 0, bad: 0, rating: Number(item.ratings?.average) || null, unanswered: 0, wanted: false, promoted, page: `https://addons.mozilla.org/en-US/firefox/addon/${encodeURIComponent(item.slug)}/` };
}
async function scanAddons({ page, fetchImpl = fetch, now = Date.now() }) {
  const response = await fetchImpl(`https://addons.mozilla.org/api/v5/addons/search/?type=extension&app=firefox&sort=users&page_size=50&page=${page}`, { headers: { accept: "application/json", "user-agent": "UberBondPluginRadar/1.0" }, signal: AbortSignal.timeout(3e4) });
  if (!response.ok) throw new Error(`Firefox answered ${response.status}`);
  const found = (await response.json()).results ?? [];
  const read = found.map((item) => readAddon(item, now)).filter(Boolean);
  return { orphans: read.filter((item) => !item.promoted && isOrphan(item)), read: read.length, smallest: found.length ? Math.min(...found.map((item) => Number(item.average_daily_users) || 0)) : 0 };
}
var said = (plugin) => (plugin.complaints ?? []).map((item) => item.text ?? "").join(" \n ");
function flags(plugin) {
  const heard = said(plugin);
  return { alreadyMonetized: plugin.offersInAppPurchases === true || plugin.alreadySells === true || /\b(paid|lifetime|pro version|premium version|subscription)\b/i.test(heard), malwareRisk: /\b(malware|spyware|adware|steals?|stealing|stolen|virus|trojan)\b/i.test(heard), lifetimeTrap: /\blifetime\s+(licen[cs]e|deal|access|plan|purchase|pro|premium|membership)\b|\b(bought|paid for|purchased)\b[^.]{0,30}\blifetime\b/i.test(`${heard} ${plugin.summary ?? ""}`) };
}
var TOGGLE = /\b(mute (the )?tabs?|view image|(toggle|disable|quick|enable)[ -]javascript|javascript (toggle|switcher|on[ /]off))\b/i;
var SMALL = /\b(auto[ -]?scroll(er|ing)?|copy (all )?(tab )?urls?|copy all links|ruler|measure(ment)?|dimensions?|disable (keyboard )?shortcuts|webp|avif|overlay remover|remove overlays?|mirror|flip (video|camera)|volume (control|booster|changer|slider|adjuster|master)|(control|boost)\w* volume|page load time|load time|edit anything|docs quick create|quick create|json (viewer|formatter|view)|formatt?er for json)\b/i;
var COSMETIC = /\b(colou?red favicons?|favicon (colou?rs?|changer)|more colou?rs|social media post generator|download aliexpress images|alidownloader)\b/i;
var commodity = (plugin) => TOGGLE.test(`${plugin.name} ${plugin.summary ?? ""}`) || SMALL.test(plugin.name ?? "") || COSMETIC.test(plugin.name ?? "");
var payoutBlocked = (email) => /@([^@\s]+\.)?(yandex\.[a-z]+|mail\.ru|[^@\s.]+\.(ru|by))$/i.test(String(email ?? "").trim());
var PLAY = /\b(youtube|twitch|netflix|disney|spotify|tiktok|games?|gaming|roblox|minecraft|blooket|kahoot|vpn|ad ?block(er|ing)?|new tab|wallpapers?|themes?|emojis?|anime|manga|dating|video downloader|slither\.?io|captchas?|street view|skins?|mods? (for|menu)|bots? for|\.io (mod|bots?|games?)|coupons?|cash ?back|horoscope|weather)\b/i;
var NICHES = [
  ["sales and CRM", 80, /\b(salesforce|hubspot|crm|pipedrive|zoho crm|lead generation|prospecting|sales (teams?|reps?|outreach|pipeline)|cold (email|outreach)|email finder)\b/i],
  ["online sellers", 75, /\b(shopify|etsy|ebay|dropship(ping|pers?)?|amazon (seller|fba|listing|product research|keyword)|fba|asin|e-?commerce|aliexpress seller|marketplace analytics|(amazon|marketplace)\b[^.]{0,40}\bsellers?|product research)\b/i],
  ["recruiting and LinkedIn", 75, /\b(linkedin|recruit(er|ers|ing|ment)|job applications?|applicant tracking)\b/i],
  ["invoices and accounts", 70, /\b(invoic(e|es|ing)|stripe|quickbooks|xero|bookkeeping|accounting)\b/i],
  ["freelance work", 70, /\b(upwork|fiverr|freelancers?)\b/i],
  ["SEO and analytics", 70, /\b(seo|serp|backlinks?|keyword (research|tool|density)|google analytics|ga4|google tag manager|meta tags?|search console|rank check(er)?|ad ?spy|ad library|page ?speed|digital marketing|marketing tags?)\b/i],
  ["data extraction", 65, /\b(scrap(e|er|ers|ing)|web scraping|xpath|(extract|export)\w*\b[^.]{0,30}\b(data|emails?|leads?|tables?|csv|excel|contacts?)|(url|link|email|chat) (extractor|exporter))\b/i],
  ["work tools", 60, /\b(notion|gmail|google sheets|spreadsheets?|excel|jira|trello|asana|clickup|zendesk|airtable|google (docs|workspace|calendar))\b/i],
  ["meetings and transcripts", 60, /\b(transcri(be|bes|ption|pt|pts)|meetings?|google meet|zoom (meetings?|calls?)|meeting recorder|screen recorder)\b/i],
  ["testing and developers", 50, /\b(selenium|playwright|cypress|test automation|qa (testers?|engineers?)|api testing|exploratory testing|rest client|http requests?|request headers?|modify.headers|websocket client|cors|xdebug|css selectors?|web developers?|browser automation|debugging (tags|events|requests))\b/i],
  ["documents and typing", 45, /\b(text expander|text snippets?|form fill(er|ing)|auto ?fill forms|ocr|text from (image|picture)s?|page monitor(ing)?|website monitor(ing)?|chatpdf|chat with (any )?pdf|markdown)\b/i],
  ["WordPress sites", 45, /\b(wordpress|woocommerce|elementor)\b/i]
];
function niche(plugin) {
  if (PLAY.test(plugin.name ?? "")) return null;
  const text = `${plugin.name} ${plugin.summary ?? ""} ${String(plugin.category ?? "").replace(/[/_]/g, " ")}`;
  const found = NICHES.find(([, , pattern]) => pattern.test(plugin.name ?? "")) ?? (PLAY.test(plugin.summary ?? "") ? null : NICHES.find(([, , pattern]) => pattern.test(text)));
  return found ? { name: found[0], boost: found[1] } : null;
}
var usersOf = (plugin) => plugin.installs ?? plugin.users ?? 0;
function moneyScore(plugin) {
  const fit = niche(plugin);
  if (!fit) return commodity(plugin) ? -100 : 0;
  const pain = plugin.rating && plugin.votes >= 10 ? Math.min(Math.max(0, 4.5 - plugin.rating) * 8, 12) : 0;
  return fit.boost + pain + Math.min(plugin.days / 365, 4) * 3 + Math.log10(usersOf(plugin) + 1) * 2 - (commodity(plugin) ? 100 : 0);
}
function shortlist(list, { least = 15e3, most = 3e5, days = 365 } = {}) {
  const kept2 = [];
  const dropped2 = [];
  for (const plugin of list) {
    const reasons = [];
    const warn = flags(plugin);
    const fit = niche(plugin);
    const broken = (plugin.complaints ?? []).some((item) => item.broken);
    const owner = ownerReason(plugin.author ?? plugin.owner, plugin.name, { company: plugin.company, website: plugin.website, email: plugin.email, slug: plugin.slug });
    if (badEmail(plugin.email)) reasons.push("no good public email");
    if (usersOf(plugin) < least || usersOf(plugin) > most) reasons.push("users outside the range");
    if (!(plugin.days >= days)) reasons.push("updated within a year");
    if (plugin.company || plugin.trader) reasons.push("company or registered trader");
    else if (owner) reasons.push(owner);
    if (commodity(plugin)) reasons.push("a one-click tool");
    if (warn.malwareRisk) reasons.push("reviews speak of malware");
    if (warn.lifetimeTrap) reasons.push("lifetime buyers to serve");
    if (payoutBlocked(plugin.email)) reasons.push("payments probably do not reach the owner (.ru or .by address)");
    if (!(plugin.rating && Number(plugin.rating.toFixed(1)) < 4.5) && !broken) reasons.push("no sign of trouble (rating 4.5 or higher, or none)");
    if (!fit) reasons.push("no money niche");
    if (reasons.length) {
      dropped2.push({ ...plugin, reasons });
      continue;
    }
    kept2.push({ ...plugin, score: Math.round(moneyScore(plugin)), why: [fit.name, `${usersOf(plugin).toLocaleString("en-US")} ${plugin.unit ?? "users"}`, `last update ${plugin.updated}`, plugin.rating ? `${plugin.rating.toFixed(1)} stars from ${plugin.votes} votes` : "users report it broken", ...warn.alreadyMonetized ? ["already sells something"] : []] });
  }
  return { kept: kept2.sort((a, b) => b.score - a.score), dropped: dropped2 };
}
var FIRST_NAMES = new Set(`aaron abdul abel balvin cristi abdullah abhishek abraham adam aditya adnan adrian adrien ahmad ahmed aidan aiden ajay akash akira alan albert alberto aldo alejandro aleksandar aleksandr aleksander alessandro alex alexander alexandre alexandra alexey alexis alfredo ali alice alicia alina alireza alisha allan allen alok alvaro amal amanda amar amir amit amy ana anand anas anastasia anders andre andrea andreas andrei andres andrew andrey andy angel angela angelo anil anita anja ankit ankur anna anne anthony anton antoine antonio anupam anurag arash arif arjun armando arnaud arnold aron arthur artur artem arun arvind asad ashish ashley ashok asif atsushi aurelien austin axel ayoub bala balazs barbara bart bartek bartosz bas beatriz ben benedikt benjamin bernard bernardo bert bharat bilal bill bjorn blake bo bob bogdan boris brad brandon brayan brent brett brian brice bruce bruno bryan burak byron caio caleb camila carl carlo carlos carmen carol carolina caroline casey catalin catherine cedric cesar chad chaitanya chandan charles charlie chen cheng chetan chiara chirag chloe chris christian christina christine christoph christophe christopher cindy claire claude clay damon dheeraj gojko mladen oswald vahid claudia claudio clement cody colin connor cory craig cristian cristina curtis cyril dae daisuke dale damian damien dan dana daniel daniela danielle danilo dante dariusz darko darren dave david davide dawid dean deepak deepika denis dennis derek dev devin dharmesh dhruv diana diego dima dimitri dinesh dirk divya dmitriy dmitry dominic dominik don donald dong doug douglas duc duy dylan ed eddie eddy edgar eduard eduardo edward edwin ehsan eitan elad elena eli elias elijah elisa elizabeth ella ellen emanuel emil emile emilia emilio emily emma emmanuel emre enrico enrique eric erik erika ernesto esteban ethan eugene eva evan evgeny ezequiel fabian fabien fabio fabrice fady faisal farhan fatih fatima faraz federico felipe felix feng fernando filip filipe fiona flavio florent florian francesco francis francisco franck francois frank franz fred frederic frederik fredrik gabor gabriel gabriele gael ganesh gareth garrett gary gaurav gautam gavin geoff george georgios gerald gerard german gianluca gilles giorgio giovanni giuseppe glen glenn gokhan gordon goran gourav graham grant greg gregor gregory grzegorz guilherme guillaume guillermo gunnar gustav gustavo guy hai hamid hamza hana hank hannah hans hao haris harish harold harry harsh haruki hasan hassan hayden heather hector heiko helen helena hemant henri henrik henry herbert hiroshi hitesh ho hoang holger howard hubert hugo hung hussain hussein huy ian ibrahim igor ilya ifeoma imran ines ingo ioan ion irfan irina isaac isabel isabella isaiah ismael ismail ivan ivana iwan jack jackson jacob jacopo jacques jaime jake jakob jakub jamal james jamie jan jana jane janet jared jarek jari jaroslav jason jasper javad javed javier jay jayesh jean jeff jeffrey jelle jennifer jens jeremy jeroen jerome jerry jesse jessica jesus ji jia jian jiang jiho jim jimmy jin jing jirka jiri joan joanna joao joaquin jochen joe joel joey johan johann johannes john johnny jon jonas jonathan jong joost jordan jordi jorge jose josef joseph josh joshua josip joy juan judith juho jules julia julian julie julien julio jun jung junior junaid jurgen justin jyoti kacper kai kaito kalle kamal kamil karan karel karen karim karl karol karthik kasper kate katherine katie katja kaveh kayla kazuki keith ken kenji kenneth kenny kenta kerem kevin khaled khalid kieran kim kiran kirill klaus koen kohei konrad konstantin koray kris kristian kristof krzysztof kuba kumar kunal kurt kyle kyu laith lamar lars lasse laszlo laura lauren laurent lawrence lazar leah leandro lee lei leif leila lena leo leon leonard leonardo leonid leticia levi li lia liam lidia lili lim lin linda ling lisa liu liviu liz lloyd logan loic lorenz lorenzo lorin lou louis louise lo\xEFc luc luca lucas lucia lucian luciano lucie lucy ludovic luigi luis lukas luke lukasz lutz lydia lynn maciej madison magdalena magnus mahdi mahesh mahmoud maja makoto maksim malik manish manoj manuel marc marcel marcelo marcin marco marcos marcus marek margaret maria mariam marian mariana marie mariia marina mario marius marjan mark marko markus marta martha martin martina marty marvin mary masato massimo mate mateo mateus mateusz matheus mathew mathias mathieu matias matt matteo matthew matthias matti mattia maurice mauricio mauro max maxim maxime maximilian maya mayank mazen md megan mehdi mehmet mei melanie melissa merlin mert meruem micael michael michaela michal michel michele michelle mickael miguel mihai mihail mika mikael mike mikhail miki milan milena miles milos min minh mira mirko miroslav mitchell mohamad mohamed mohammad mohammed mohit moises monica moritz morten mostafa moustafa muhammad murali murat mustafa nabil nadia nadine nam nancy naoki naomi narendra nasir natalia natalie nate nathan nathaniel naveen nazar neal neeraj neil nelson nemanja neo nick nicklas nickolas nico nicola nicolae nicolas nicole niels nihal nik nikhil nikita nikola nikolai nikolaj nikolas nikos nils nima nina nir nisha nitin niv noah noam noel nolan nora norbert norman nuno oana octavian oded ognjen olaf ole oleg oleksandr olga oliver olivia olivier omar omer ondrej onur orhan ori oriol orlando oscar osman oswaldo otto ovidiu owen pablo paco padraig pamela pankaj paola paolo parth pascal pasha pat patricia patrick patrik paul paula paulina paulo pavel pavlo pawel pedro pelle pengfei per peter petr petra petros phil philip philipp philippe phillip phong pierre pierrick pieter pietro ping pinto piotr pooja prakash pranav prasad prashant pratik praveen prem preston priya priyanka quang quentin quinn rachel radek radoslav radu rafael rafal raghav rahul rainer raj rajan rajat rajesh rakesh ralf ralph ram rami ramin ramiro ramon ran randall randy ranjan raphael rashid raul ravi ray raymond rayan reda reece reid reiner rekha remi remy renan renato rene reza ricardo riccardo richard rick ricky rico riku rishabh rishi rita ritesh ritu rob robbie robert roberto robin rocco rodolfo rodrigo roger rohan rohit roi roland rolf roman romain romeo ron ronald ronan ronen roni ronny rory rosa rosario rose ross roy ruben rudolf rui rune rupert rupesh russ russell rustam ruth ruud ryan ryo ryota saad sabrina sachin sacha saeed safwan sagar sahil said sajid sakshi sal salah saleem salim salman salvador sam samantha sameer sami samir samuel samy sandeep sander sandra sandro sanjay santiago santosh sara sarah sasha sascha satish satoshi saul saurabh savvas sayed scott sean seb sebastian sebastien seif selim sen seong serge sergei sergey sergio seth shahid shai shaked shan shane shankar shannon shaul shaun shawn shay sheng shi shin shiva shivam shlomo shoaib shubham shunsuke siddharth sidney siegfried sigurd silas silvia silvio simeon simon simone sina sinan siva sjoerd slava slawomir sneha soham sohail sol solomon sonia sonja sophia sophie soren sota spencer srinivas stacy stan stanislav stefan stefano stelian stella sten stepan stephan stephane stephanie stephen sterling steve steven stian stijn stuart subhash sudhir suhail sujit suman sumit sunil suraj surya susan sushil sven svetlana swapnil swati syed sylvain szymon tadas taha tahir takashi takumi takuya tal talha tamar tamas tamer tan tanguy tanmay tanya tao tariq tarun tatiana tayyab ted teemu tejas teo teodor teresa terry thabo thai thales thanh thang theo theodore theodoros thiago thibault thibaut thien thierry thijs thilo thomas thorsten tiago tianyu tiberiu tien tijmen tillman tim timo timon timothee timothy timur tina ting tino tobias toby todd tom tomas tomasz tommaso tommy tomoya tong toni tony torben torsten toshiki tracy travis tremaine trent trevor tristan tristram troy trung tuan tudor tuomas turgut tushar ty tyler tymon tymoteusz tyson udit ugo ujjwal ulf ulrich umar umberto umut upendra uri uriel usama utkarsh uwe vadim vaibhav valentin valentina valeria valeriy valery vamsi vanessa vani varun vasco vasile vasily vatsal vedant veli venkat vera vered veronica vic vicente victor victoria vidal vignesh vijay vikas vikram viktor vilius ville vimal vinay vince vincent vinicius vinit vinod vipin vipul viral virgil vishal vishnu vito vitor vitaliy vitaly vittorio viv vivek vivian vlad vladimir vladislav vojtech volkan volker wade wael wahid wail walid walter wang warren wassim wayne wei wen wendy wenjie werner wes wesley wessam wiktor wilbert wilfried will willem william willian willy wilson winston wisam wojciech wolfgang won woody wouter wu xavi xavier xi xia xiang xiao xiaoming xin xing xu xuan yaakov yacine yahya yair yakov yan yang yaniv yann yannick yannis yao yaron yaroslav yash yasir yasmin yasser yazan ye yehuda yen yi yifan yigal ying yiannis yitzhak yo yoann yoav yogesh yohan yohann yonatan yong yoni yoon yoram yorick yoshi yosuke yotam youcef youness young yousef youssef yu yuan yudi yue yuhang yuichi yuki yukio yun yung yunus yuri yuriy yury yusuf yuta yuto yuval yves yvonne zach zachary zack zafer zahid zain zak zaki zander zara zbigniew zdenek zeeshan zeynep zhang zhao zheng zhenya zhi zhong zhou zhu zi zia ziad zied zikri zoe zohar zoltan zoran zsolt zuzana zvi`.split(/\s+/));
var NOT_NAMES = /* @__PURE__ */ new Set([...TRADE, ...BRANDS, ..."the a an and for of to by with my our your app apps dev devs developer developers team teams tool tools tech web chrome extension extensions plugin plugins official online free pro best easy quick smart super simple cool new open source code coder project projects club io ai soft ware world hub zone box lab net site shop store data cloud page tab tabs browser google mr mrs dr sir seo crm sales email mail market marketing design designs creative support help info hello contact admin service services company community foundation university school software studio one all go get just not only plus max mini auto fast sheet sheets notion gmail linkedin amazon shopify meet video audio screen link links note notes task tasks time day life work job jobs money".split(" ")]);
var nameLike = (word) => new RegExp("^\\p{L}[\\p{L}'\u2019-]+$", "u").test(word) && (!new RegExp("^\\p{Lu}{3,}$", "u").test(word) || FIRST_NAMES.has(word.toLowerCase())) && !new RegExp("\\p{Ll}\\p{Lu}", "u").test(word);
var dottedName = (text) => {
  const [, first] = String(text ?? "").trim().toLowerCase().match(new RegExp("^(\\p{L}{3,})\\.\\p{L}", "u")) ?? [];
  return first && FIRST_NAMES.has(first) && !NOT_NAMES.has(first) ? first[0].toUpperCase() + first.slice(1) : null;
};
function firstName(author, email = "") {
  const name = nameOf(author);
  return name !== "there" ? name : dottedName(author) ?? dottedName(String(email ?? "").split("@")[0]) ?? "there";
}
function nameOf(author) {
  const parts = String(author ?? "").replaceAll("_", " ").trim().replace(/\s*[([].*?[)\]]\s*/g, " ").trim().split(/\s+/).filter(Boolean);
  if (new RegExp("-\\p{Ll}", "u").test(parts[0] ?? "")) parts.splice(0, 1, ...parts[0].split("-").filter(Boolean));
  const [first] = parts;
  if (!first || parts.length > 4 || !nameLike(first) || /[@\d_/\\,|&+:!?]/.test(parts.join(" ")) || parts.some((part) => NOT_NAMES.has(part.toLowerCase().replace(/\.$/, "")) || new RegExp("\\.\\p{L}{2,}", "u").test(part))) return "there";
  const plainName = first.toLowerCase().split(/[-'’]/)[0].normalize("NFD").replace(new RegExp("\\p{M}", "gu"), "");
  const known = FIRST_NAMES.has(plainName) || FIRST_NAMES.has(first.toLowerCase());
  if (!known || !parts.every((part) => nameLike(part) || new RegExp("^(\\p{Lu}+|\\p{Lu}\\.)$", "u").test(part))) return "there";
  return first[0].toLocaleUpperCase("en-US") + (first === first.toLocaleUpperCase("en-US") ? first.slice(1).toLocaleLowerCase("en-US") : first.slice(1));
}
var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
var shortName = (name) => {
  const cut = String(name ?? "").split(/\s+[-–—|]\s+|\s*[:|(｜：（【]\s*|\s*[,，]\s+/)[0].trim();
  const short = cut.length >= 4 ? cut : String(name ?? "").trim();
  return short.length > 45 ? short.slice(0, 45).replace(/\s\S*$/, "") : short;
};
var cutQuote = (text) => {
  const clean2 = String(text).replace(/[“”"]/g, "'").replace(/[\[\]]/g, "").trim();
  const list = clean2.split(/\s+/);
  return list.length > 16 || clean2.length > 100 ? `${list.slice(0, 16).join(" ").slice(0, 100)}\u2026` : clean2.replace(/[.\s]+$/, "");
};
function checkedDetail(plugin) {
  if (plugin.detail) return String(plugin.detail).trim();
  const when = String(plugin.updated ?? "").match(/^(\d{4})-(\d{2})/);
  const complaint = plugin.complaints?.find((item) => item.broken);
  if (complaint) return `A recent user of ${shortName(plugin.name)} wrote: \u201C${cutQuote(complaint.text)}\u201D.${when ? ` The last version is from ${MONTHS[Number(when[2]) - 1]} ${when[1]}.` : ""}`;
  return `[Use ${shortName(plugin.name)} once and write here the exact fault you saw, with the version.]`;
}
function orphanMessage(plugin, senderName) {
  const chrome = plugin.shop === "Chrome";
  const sells = flags(plugin).alreadyMonetized;
  const access = chrome ? "You could add me as an Item Manager in your Chrome Web Store account, so the listing stays yours." : plugin.shop === "Firefox" ? "You could add me as a developer on the add-on page, and you stay the owner." : "You could add me as a committer on WordPress.org, and you stay the owner.";
  const deal = sells ? "After that I could look after repairs. Only new Pro revenue is shared, 40% of the net to you, in writing; what you earn now stays yours." : "After that, if you like the work, I could add an optional Pro version. You get 40% of net Pro revenue, in writing.";
  const letter = (how, then) => [`Hi ${firstName(plugin.author, plugin.email)},`, "", checkedDetail(plugin), "", `${plugin.wanted ? "I saw that you look for help with it. " : ""}I would like to fix one real issue first, free, so you can read the code before you decide. ${how}`, "", then, "", "A short no is enough and I will not write again.", "", senderName].join("\n");
  const full = letter(access, `${deal} Every feature that is free today stays free, with no ads and no trackers.`);
  if (full.split(/\s+/).length < 130) return full;
  const role = chrome ? "Add me as an Item Manager and the listing stays yours." : "You add me as a developer and stay the owner.";
  return letter(role, `${sells ? "Later I could look after repairs: only new Pro revenue is shared, 40% of the net to you, and your income now stays yours." : "If you like the work, an optional Pro version: 40% of net Pro revenue to you, in writing."} All that is free now stays free, no ads or trackers.`);
}
function messageProblems(text, plugin = {}) {
  const problems = [];
  const add = (broken, what) => {
    if (broken) problems.push(what);
  };
  add(/^\s*(hi|hello|hey)\s*[,!.:]?\s*$/im.test(text), "bare greeting");
  add(/\[[^\]\n]*\]/.test(text), "placeholder in square brackets");
  add(text.split(/\s+/).filter(Boolean).length > 150, "over 150 words");
  if (plugin.shop === "Chrome") {
    add(!/Item Manager/.test(text), "no Item Manager offer");
    add(!/40%/.test(text), "no 40% share");
    add(!(/\bfix\b/i.test(text) && /\bfree\b/i.test(text)), "no free fix");
  }
  add(flags(plugin).alreadyMonetized && /a paid version/i.test(text), "offers a paid version to one that already sells");
  add(/runs well in today/i.test(text), 'says "runs well in today"');
  add(/I saw that the last update/i.test(text), "talks about the last update instead of a fault");
  add(/as I read it|later, maybe/i.test(text), "sounds unsure");
  return problems;
}
async function readComplaints(plugin, { fetchImpl = fetch, now = Date.now(), most = 3 } = {}) {
  const headers = { accept: "application/json", "user-agent": "UberBondPluginRadar/1.0" };
  const ask = async (url) => {
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(3e4) });
    return response.ok ? response.json() : null;
  };
  let list = [];
  if (plugin.shop === "Firefox") {
    const data = await ask(`https://addons.mozilla.org/api/v5/ratings/rating/?addon=${encodeURIComponent(plugin.slug.slice(8))}&score=1,2&page_size=25`);
    list = (data?.results ?? []).map((item) => ({ stars: item.score, date: String(item.created ?? "").slice(0, 10), text: plain(item.body) }));
  } else {
    const data = await ask(`${API}?action=plugin_information&request[slug]=${encodeURIComponent(plugin.slug)}&request[fields][reviews]=1&request[fields][sections]=1`);
    const html = data?.sections?.reviews ?? "";
    list = html.split(/<div class="review">/).slice(1).map((part) => ({ stars: Number(part.match(/data-rating="(\d)"/)?.[1] ?? 5), date: Number.isFinite(Date.parse(part.match(/review-date">([^<]+)/)?.[1] ?? "")) ? new Date(Date.parse(part.match(/review-date">([^<]+)/)[1])).toISOString().slice(0, 10) : "", text: plain((part.match(/review-title">([^<]*)/)?.[1] ?? "") + ". " + (part.match(/review-body">([\s\S]*?)<\/div>/)?.[1] ?? "")) })).filter((item) => item.stars <= 2);
  }
  const broken = /not work|doesn.?t work|stopped|broke|bug|crash|error|useless|fail|no longer|dead|outdated|abandon|update|incompatib|fatal/i;
  return list.filter((item) => item.text.length > 8 && item.date && now - Date.parse(item.date) < 3 * 365 * DAY_MS).sort((a, b) => Number(broken.test(b.text)) - Number(broken.test(a.text)) || b.date.localeCompare(a.date)).slice(0, most).map((item) => ({ ...item, text: item.text.slice(0, 220), broken: broken.test(item.text) }));
}

// src/chrome-radar.mjs
var HOME = "https://chromewebstore.google.com";
var DAY_MS2 = 864e5;
var ID = /^[a-p]{32}$/;
var HEADERS = { "user-agent": "UberBondPluginRadar/1.0", "accept-language": "en" };
var SEEDS = Object.freeze(["/category/extensions", ...["productivity/workflow", "productivity/developer", "productivity/communication", "productivity/tools", "productivity/education", "lifestyle/shopping"].map((name) => `/category/extensions/${name}`), ...["ai_assistants", "deep_work_collection", "spring_cleaning", "tabs_control"].map((name) => `/collection/${name}`)]);
var MONEY = /(^|-)(salesforce|hubspot|pipedrive|crm|lead|leads|analytics|ga4|seo|serp|keyword|backlink|notion|gmail|sheets?|excel|shopify|amazon|ebay|etsy|fiverr|upwork|linkedin|freelance|transcri\w*|meetings?|recorder|recruit\w*|scrap\w*|xpath|selenium|playwright|invoic\w*|jira|trello|asana|zendesk|airtable|stripe|quickbooks|wordpress|woocommerce|dropship\w*)(-|$)/i;
var xmlText = (value) => String(value ?? "").replace(/&amp;/g, "&");
var readSitemapIndex = (xml) => [...String(xml).matchAll(/<sitemap>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]*)<\/lastmod>)?/g)].flatMap(([, loc, lastmod]) => {
  const shard = xmlText(loc).match(/^https:\/\/chromewebstore\.google\.com\/sitemap\?shard=(\d{1,3})$/)?.[1];
  return shard === void 0 ? [] : [{ shard: Number(shard), lastmod: lastmod ?? null }];
});
var readSitemapShard = (xml) => [...new Map([...String(xml).matchAll(/<loc>https:\/\/chromewebstore\.google\.com\/detail\/([^<\/]*)\/([a-p]{32})<\/loc>/g)].map(([, slug, id]) => [id, { id, slug }])).values()];
var allowed = (path2) => /^\/(?:category|collection)\/[\w/]+$/.test(path2) || /^\/detail\/[a-p]{32}$/.test(path2) || /^\/sitemap(?:\?shard=\d{1,3})?$/.test(path2);
var blocks = (html) => [...html.matchAll(/AF_initDataCallback\(\{key: '[^']+', hash: '[^']*', data:([\s\S]*?), sideChannel: \{\}\}\);<\/script>/g)].flatMap((match) => {
  try {
    return [JSON.parse(match[1])];
  } catch {
    return [];
  }
});
var time = (value) => Array.isArray(value) && Number.isFinite(value[0]) ? value[0] * 1e3 : null;
var clean = (value, size = 200) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, size);
var card = (row) => {
  let manifest = null;
  try {
    manifest = JSON.parse(row[18] ?? "null");
  } catch {
  }
  return { id: row[0], name: clean(row[2], 120), rating: Number(row[3]) || null, votes: Number(row[4]) || 0, summary: clean(row[6]), category: row[11]?.[0] ?? null, version: clean(manifest?.version, 30) || null, users: Number(row[14]) || 0, created: time(row[17]), manifest: Number(manifest?.manifest_version ?? String(row[18] ?? "").match(/"manifest_version"\s*:\s*(\d)/)?.[1]) || null, sites: manifest ? [...new Set([...manifest.host_permissions ?? [], ...manifest.permissions ?? [], ...(manifest.content_scripts ?? []).flatMap((item) => item.matches ?? [])].filter((item) => typeof item === "string" && /:\/\/|<all_urls>/.test(item)))].slice(0, 12) : [] };
};
function readCards(html) {
  const found = /* @__PURE__ */ new Map();
  const walk = (value) => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "string" && ID.test(value[0]) && typeof value[2] === "string" && value.length > 14) {
      if (!found.has(value[0])) found.set(value[0], card(value));
    }
    value.forEach(walk);
  };
  blocks(html).forEach(walk);
  return [...found.values()];
}
function readDetail(html, id, now = Date.now()) {
  const data = blocks(html).find((block) => block?.[0]?.[0] === id);
  if (!data) return null;
  const cards = readCards(html);
  const main = cards.find((item) => item.id === id);
  const updated = time(data[14]);
  const owner = data[10] ?? [];
  if (!main || !updated) return null;
  const mail = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(owner[0] ?? "") ? owner[0] : null;
  const web = (value) => /^https?:\/\//.test(value ?? "") ? value : null;
  return { ...main, offersInAppPurchases: data[34] === 1, version: clean(data[13], 30) || main.version, updated: new Date(updated).toISOString().slice(0, 10), days: Math.floor((now - updated) / DAY_MS2), owner: clean(owner[5] ?? owner[6], 80), company: clean(owner[7], 80) || null, trader: owner[3] === 1, email: mail, website: web(data[26]) ?? web(data[0]?.[7]), page: `${HOME}/detail/${id}`, related: cards.filter((item) => item.id !== id) };
}
var isTarget = (item, { least = 15e3, most = 3e5, days = 365 } = {}) => item.users >= least && item.users <= most && item.days >= days && !isLargeOwner(item.owner, item.name, { company: item.company, website: item.website, email: item.email });
async function crawl({ state: state2 = { seen: {}, queue: {}, pages: 0 }, budget = 200, jobs = 3, pauseMs = 350, shards: shards2 = 0, fetchImpl = fetch, now = Date.now(), least = 15e3, most = 3e5, save: save2 = () => {
}, stopped = () => false } = {}) {
  const pause = (ms) => new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
  let refused = null;
  let left = budget;
  const get = async (path2) => {
    if (!allowed(path2)) throw new Error("This page is not allowed");
    const response = await fetchImpl(`${HOME}${path2}`, { headers: HEADERS, signal: AbortSignal.timeout(6e4) });
    if ([403, 429].includes(response.status)) {
      refused = `Chrome Web Store answered ${response.status}`;
      return null;
    }
    return response.ok ? response.text() : null;
  };
  const note = (list) => {
    for (const item of list) if (!state2.seen[item.id] && item.users >= least / 3 && item.users <= most * 4 && !(item.created && now - item.created < 365 * DAY_MS2)) {
      const fit = (niche(item)?.boost ?? 0) / 40;
      state2.queue[item.id] = item.users >= least && item.users <= most ? 2 + fit + (item.rating ? (5 - item.rating) / 5 : 0) + (item.created && now - item.created > 3 * 365 * DAY_MS2 ? 0.3 : 0) : 1 + fit / 10;
    }
  };
  const readSitemap = async () => {
    const map = state2.sitemap ??= { shards: null, proof: [] };
    for (const item of map.proof) item.url ??= `${HOME}/sitemap?shard=${item.shard}`;
    if (map.proof.length >= shards2) return;
    try {
      if (!map.shards) {
        const xml = await get("/sitemap");
        const list = xml ? readSitemapIndex(xml).map((item) => item.shard) : [];
        if (!list.length) return;
        map.shards = list;
        await pause(pauseMs);
      }
      for (const shard of map.shards) {
        if (refused || stopped() || map.proof.length >= shards2) break;
        if (map.proof.some((item) => item.shard === shard)) continue;
        const xml = await get(`/sitemap?shard=${shard}`);
        if (!xml) continue;
        const ids = readSitemapShard(xml);
        const matched = ids.filter((item) => MONEY.test(item.slug));
        for (const { id } of matched) if (!state2.seen[id] && !Object.hasOwn(state2.queue, id)) state2.queue[id] = 2.6;
        map.proof.push({ shard, url: `${HOME}/sitemap?shard=${shard}`, ids: ids.length, matched: matched.length, at: (/* @__PURE__ */ new Date()).toISOString() });
        save2(state2);
        await pause(pauseMs);
      }
    } catch {
    }
  };
  if (!state2.pages) for (const seed of SEEDS) {
    const html = await get(seed);
    if (html) note(readCards(html));
    if (refused) break;
    await pause(pauseMs);
  }
  if (!refused) await readSitemap();
  const worker = async () => {
    while (left > 0 && !refused && !stopped()) {
      let id = null;
      let best = -1;
      for (const key in state2.queue) if (state2.queue[key] > best) {
        id = key;
        best = state2.queue[key];
      }
      if (!id) {
        await pause(pauseMs);
        if (!Object.keys(state2.queue).length) return;
        continue;
      }
      delete state2.queue[id];
      state2.seen[id] = 1;
      left -= 1;
      try {
        const html = await get(`/detail/${id}`);
        state2.pages += 1;
        const item = html && readDetail(html, id, now);
        if (item) {
          const { related, ...facts } = item;
          note(related);
          state2.seen[id] = facts;
        } else if (refused) {
          delete state2.seen[id];
          state2.queue[id] = best;
        }
      } catch {
      }
      if (state2.pages % 100 === 0) save2(state2);
      await pause(pauseMs);
    }
  };
  await Promise.all(Array.from({ length: jobs }, worker));
  save2(state2);
  return { state: state2, refused, targets: Object.values(state2.seen).filter((item) => item !== 1 && isTarget(item, { least, most })) };
}
var asPlugin = (item) => ({ slug: `chrome/${item.id}`, name: item.name, author: item.owner, email: item.email, website: item.website, profile: null, unit: "users", shop: "Chrome", installs: item.users, days: item.days, updated: item.updated, tested: null, votes: item.votes, rating: item.rating, bad: 0, unanswered: 0, wanted: false, everywhere: item.sites.some((site) => ["<all_urls>", "*://*/*", "http://*/*", "https://*/*"].includes(site)), page: item.page, manifest: item.manifest, offersInAppPurchases: item.offersInAppPurchases === true, category: item.category, sites: item.sites, summary: item.summary, version: item.version ?? null, company: item.company, trader: item.trader });

// packages/orphan-sniper/index.mjs
var option = (name, fallback) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] ?? fallback : fallback;
};
var wait = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});
var folder = path.resolve(option("--folder", "orphan-sniper-data"));
var number = (name, fallback, least, most) => Math.max(least, Math.min(most, Number(option(name, fallback)) || 0));
var pages = number("--pages", 300, 0, 2e4);
var shards = number("--shards", 3, 0, 60);
var sender = String(option("--sender", "")).trim();
fs.mkdirSync(folder, { recursive: true });
var write = (name, text) => {
  const file = path.join(folder, name);
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
};
var json = (name, value) => write(name, JSON.stringify(value, null, 1));
var stateFile = path.join(folder, "chrome.json");
var state;
try {
  state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
if (!state?.seen) state = { seen: {}, queue: {}, pages: 0 };
var save = () => write("chrome.json", JSON.stringify(state));
var stop = false;
process.once("SIGINT", () => {
  stop = true;
});
var walked = await crawl({ state, budget: pages, shards, jobs: 3, pauseMs: 300, save, stopped: () => stop });
if (walked.refused) console.error(`${walked.refused}. I stopped there and did not try again.`);
json("sitemap-proof.json", state.sitemap?.proof ?? []);
var shop = async (scan) => {
  const found = [];
  for (let page = 1; page <= 20; page += 1) {
    const part = await scan({ page });
    found.push(...part.orphans);
    if (part.smallest < 15e3) break;
    await wait(400);
  }
  return found;
};
var others = await Promise.allSettled([shop(scanAddons), shop(scanPlugins)]);
others.forEach((result, index) => {
  if (result.status === "rejected") console.error(`${["Firefox", "WordPress"][index]}: ${result.reason.message}`);
});
var rest = others.flatMap((result) => result.status === "fulfilled" ? result.value : []);
for (const item of rest) if (!badEmail(item.email) && item.installs >= 15e3 && item.installs <= 3e5) {
  item.complaints = await readComplaints(item).catch(() => []);
  await wait(250);
}
var details = {};
try {
  details = JSON.parse(fs.readFileSync(path.join(folder, "details.json"), "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
var checked = (item) => {
  const note = item.shop === "Chrome" && Object.hasOwn(details, item.slug.slice(7)) ? details[item.slug.slice(7)] : null;
  if (!note) return item;
  const { detail, sells = false } = typeof note === "string" ? { detail: note } : note;
  return { ...item, ...sells ? { alreadySells: true } : {}, ...detail ? { detail: String(detail).trim(), inspected: true } : {} };
};
var { kept, dropped } = shortlist([...Object.values(state.seen).filter((item) => item !== 1).map(asPlugin).map(checked), ...rest]);
var owners = /* @__PURE__ */ new Set();
var rows = [];
for (const item of kept) {
  const key = item.email.toLowerCase();
  if (owners.has(key)) {
    dropped.push({ ...item, reasons: ["the owner is already on the list"] });
    continue;
  }
  owners.add(key);
  if (!item.detail && !item.complaints?.some((complaint) => complaint.broken)) {
    rows.push({ ...item, message: null, waitsFor: "a proven fault" });
    continue;
  }
  const message = orphanMessage(item, sender || "[YOUR NAME]");
  const problems = messageProblems(message, item).filter((text) => sender || !text.startsWith("placeholder"));
  if (problems.length) dropped.push({ ...item, reasons: problems });
  else rows.push({ ...item, message });
}
var cell = (value) => `"${String(value ?? "").replace(/^([=+@\t\r-])/, "'$1").replaceAll('"', '""')}"`;
var columns = ["score", "inspected", "waitsFor", "manifest", "category", "shop", "name", "author", "email", "website", "page", "installs", "updated", "rating", "votes", "offersInAppPurchases", "why", "message"];
json("targets-monetizable.json", rows);
json("targets.json", rows);
json("dropped.json", dropped);
write("targets-monetizable.csv", `\uFEFF${[columns.join(","), ...rows.map((row) => columns.map((name) => cell(name === "why" ? row.why.join("; ") : row[name])).join(","))].join("\r\n")}`);
console.log(`${state.pages} Chrome pages read, ${Object.keys(state.queue).length} waiting. ${rows.length} on the shortlist, ${rows.filter((row) => row.message).length} with a letter, ${dropped.length} left out.
${folder}`);
if (!sender) console.log('The messages end with [YOUR NAME]. Run again with --sender "Your Name" before you send one.');
