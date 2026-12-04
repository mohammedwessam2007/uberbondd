// UberMind meaning layer: match questions to lenses and passages by what they
// MEAN, not by shared words. No imports and no I/O: the same file is inlined
// into the brain page, so the hooks and the browser understand identically.
//
//  1. Arabic (Egyptian and Modern Standard) -> English concepts: a hand-written
//     bilingual concept dictionary (DERIVED_ANALYSIS) turns an Arabic question
//     into the English concept words the library is written in.
//  2. Concept expansion: everyday phrasing ("he ghosted me", "playing me")
//     -> the psychological and strategic concepts behind it.
//
// Deep understanding of the situation is done by the answering AI itself in
// the protocol's Understanding stage; this layer makes the router hear the
// question's concepts before that. A latent-semantic space learned from the
// library was tried and removed: it added noise and reproduced prejudiced
// associations from 19th-century texts.

export const MEANING_VERSION = 'uberbond.ubermind-meaning.v2';

// ---------------------------------------------------------------------------
// Arabic normalisation and the bilingual concept dictionary
// ---------------------------------------------------------------------------
export const hasArabic = t => /[؀-ۿ]/.test(String(t || ''));

export function normalizeArabic(t) {
  return String(t || '')
    .replace(/[ً-ْٰـ]/g, '') // diacritics, tatweel
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
}

// Egyptian and MSA clitics, layered: conjunction (و ف), progressive/future
// (ب ه ح + person marker ي ت ن ا), article (ال), preposition (ب ل ك);
// suffixes: object/possessive pronouns (ني ك ه ها نا كم هم), the Egyptian
// dative (لي ليا لك له لها لنا لهم), plurals, and the م...ش negation circumfix.
const AR_PREFIXES = ['وبال', 'فبال', 'وال', 'بال', 'فال', 'كال', 'لل', 'ال', 'وهت', 'وهي', 'وبت', 'وبي', 'هت', 'هي', 'هن', 'ها', 'حت', 'حي', 'حن', 'بت', 'بي', 'بن', 'با', 'ات', 'است', 'وب', 'وه', 'وح', 'وي', 'وت', 'ي', 'ت', 'ن', 'و', 'ف', 'ب', 'ل', 'ح', 'ه', 'ا'];
const AR_SUFFIXES = ['تهم', 'تها', 'تنا', 'توا', 'ليا', 'لهم', 'لها', 'لنا', 'لكم', 'لي', 'لك', 'له', 'كم', 'هم', 'ها', 'نا', 'ني', 'وا', 'ين', 'ون', 'ات', 'يه', 'تي', 'ه', 'ي', 'ك', 'ت', 'ش'];
const AR_FUNCTION = new Set(['في', 'من', 'علي', 'على', 'عن', 'الي', 'الى', 'مع', 'ده', 'دي', 'دا', 'دول', 'اللي', 'الذي', 'التي', 'انا', 'انت', 'انتي', 'هو', 'هي', 'احنا', 'نحن', 'هما', 'هم', 'مش', 'لا', 'لم', 'لن', 'ما', 'و', 'او', 'ولا', 'بس', 'كده', 'كدا', 'ليه', 'ازاي', 'ايه', 'امتي', 'فين', 'هل', 'كيف', 'لماذا', 'متي', 'اين', 'عشان', 'علشان', 'لان', 'لأن', 'يعني', 'برضه', 'خالص', 'اوي', 'قوي', 'جدا', 'شويه', 'كل', 'حاجه', 'حد', 'واحد', 'ان', 'انه', 'انها', 'اني', 'كان', 'كانت', 'يكون', 'لو', 'اذا']);

// Negation: a negator directly before an emotion word cancels it ("مش زعلان",
// "I'm not angry"). Only emotion concepts are cancelled; "won't pay" or
// "مش واثق" keep their meaning because the negation is part of the phrase.
const AR_NEGATORS = new Set(['مش', 'مو', 'مب', 'لست', 'لسنا', 'ليس', 'ليست', 'لا', 'ما', 'مكنتش', 'مكانش']);
const EMOTION_CONCEPT = /^(?:\S+ )*(upset|angry|anger|afraid|fear|anxious|anxiety|sad|sadness|depressed|jealous|jealousy|guilt|guilty|ashamed|shame|embarrassed|hurt|stressed|frustrated|furious|lonely|regret)\b/;
const EN_NEGATION = /\b(not|never|no longer|isn['’]?t|aren['’]?t|wasn['’]?t|weren['’]?t|ain['’]?t|don['’]?t|doesn['’]?t|didn['’]?t|am not|i['’]?m not)\s+(?:(?:really|that|very|so|even|at all|feeling|feel)\s+)*$/i;

/** Candidate stems of an Arabic token, longest first (layered light stemming; the dictionary decides). */
export function arabicStems(tok) {
  const w = normalizeArabic(tok); const out = new Set([w]);
  let frontier = [w];
  if (w.length >= 5 && w.startsWith('م') && w.endsWith('ش')) frontier.push(w.slice(1, -1));
  for (let layer = 0; layer < 2; layer += 1) {
    const next = [];
    for (const x of frontier) {
      for (const p of AR_PREFIXES) if (x.length - p.length >= 2 && x.startsWith(p)) next.push(x.slice(p.length));
      for (const sfx of AR_SUFFIXES) if (x.length - sfx.length >= 2 && x.endsWith(sfx)) next.push(x.slice(0, -sfx.length));
    }
    for (const x of next) out.add(x);
    frontier = next;
  }
  return [...out].sort((a, b) => b.length - a.length);
}

/**
 * Arabic word or phrase (normalised) -> English concept words. Egyptian colloquial
 * and MSA forms side by side. Phrases are matched before single words.
 */
export const AR_CONCEPTS = Object.freeze({
  // people and relationships
  'شريك': 'partner cofounder', 'شريكي': 'partner cofounder', 'الشريك': 'partner cofounder', 'شراكه': 'partnership equity cofounder',
  'صاحبي': 'friend', 'صاحب': 'friend owner', 'صديق': 'friend', 'صحاب': 'friends', 'اصحاب': 'friends',
  'مراتي': 'wife spouse relationship', 'جوزي': 'husband spouse relationship', 'زوج': 'husband spouse', 'زوجه': 'wife spouse', 'خطيبتي': 'fiancee relationship', 'خطيبي': 'fiance relationship', 'حبيبتي': 'girlfriend love relationship', 'حبيبي': 'love relationship',
  'ابويا': 'father parents family', 'امي': 'mother parents family', 'اهلي': 'parents family', 'اهل': 'family parents', 'عيله': 'family', 'اخويا': 'brother family', 'اختي': 'sister family',
  'مدير': 'boss manager', 'مديري': 'boss manager', 'المدير': 'boss manager', 'رئيس': 'boss leader', 'موظف': 'employee staff', 'موظفين': 'employees staff team', 'فريق': 'team', 'التيم': 'team', 'تيم': 'team', 'زميل': 'colleague', 'زميلي': 'colleague',
  'عميل': 'client customer', 'زبون': 'customer client', 'عملا': 'clients customers', 'مورد': 'supplier vendor', 'المورد': 'supplier vendor', 'منافس': 'competitor rival', 'المنافس': 'competitor rival', 'منافسين': 'competitors rivals',
  'مستثمر': 'investor', 'مستثمرين': 'investors fundraising', 'محامي': 'lawyer legal', 'الناس': 'people social',
  // emotions
  'زعلان': 'upset angry hurt', 'زعلانه': 'upset angry hurt', 'زعل': 'upset hurt anger', 'متضايق': 'upset annoyed frustrated', 'مضايق': 'upset annoyed', 'مخنوق': 'suffocated stressed overwhelmed',
  'غضب': 'anger angry', 'غضبان': 'angry anger', 'متعصب': 'angry furious temper', 'عصبي': 'angry temper irritable', 'اتعصب': 'angry lost temper', 'متنرفز': 'angry irritated', 'مولع': 'furious angry',
  'خايف': 'afraid fear anxious', 'خايفه': 'afraid fear anxious', 'خوف': 'fear anxiety', 'قلقان': 'anxious worried anxiety', 'قلق': 'anxiety worry', 'متوتر': 'stressed anxious tense', 'توتر': 'stress tension', 'مرعوب': 'terrified fear panic',
  'حزين': 'sad sadness grief', 'حزن': 'sadness grief', 'مكتئب': 'depressed sadness', 'اكتئاب': 'depression sadness', 'وحيد': 'lonely alone', 'وحده': 'loneliness alone',
  'ذنب': 'guilt guilty', 'حاسس بالذنب': 'guilt guilty', 'ندمان': 'regret remorse', 'ندم': 'regret remorse', 'مكسوف': 'ashamed embarrassed shame', 'كسوف': 'shame embarrassment', 'عار': 'shame disgrace', 'محرج': 'embarrassed shame',
  'غيره': 'jealousy envy jealous', 'غيران': 'jealous envy', 'حسد': 'envy jealousy', 'حقد': 'resentment hatred', 'كره': 'hatred hate', 'بكره': 'hate',
  'مبسوط': 'happy pleased', 'فرحان': 'happy joy', 'سعيد': 'happy happiness', 'فخور': 'proud pride', 'ممتن': 'grateful gratitude',
  'محبط': 'frustrated disappointed', 'احباط': 'frustration disappointment', 'مصدوم': 'shocked betrayed', 'تايه': 'confused lost uncertain', 'محتار': 'confused indecisive uncertain', 'متلخبط': 'confused',
  'تعبان': 'tired exhausted', 'مرهق': 'exhausted tired', 'زهقان': 'bored fed up', 'مش قادر': 'overwhelmed unable',
  'حاسس': 'feel feeling emotion', 'احساس': 'feeling emotion', 'مشاعر': 'feelings emotions', 'مشاعري': 'feelings emotions',
  // manipulation, conflict, trust
  'بيضحك عليا': 'deceive manipulate lying trick', 'بيضحك علي': 'deceive manipulate lying trick', 'ضحك عليا': 'deceived tricked manipulated', 'بيستغلني': 'exploit manipulate use', 'استغلال': 'exploitation manipulation',
  'بيكدب': 'lying liar deceive', 'كداب': 'liar lying', 'كدب': 'lie lying', 'كذب': 'lie lying deception', 'خداع': 'deception manipulation', 'نصب': 'scam fraud', 'نصاب': 'scammer fraud',
  'تلاعب': 'manipulation', 'بيتلاعب': 'manipulate manipulation', 'تحكم': 'control controlling', 'بيتحكم': 'control controlling', 'سيطره': 'control domination', 'ضغط': 'pressure', 'بيضغط': 'pressure pressuring', 'ابتزاز': 'blackmail coercion threat',
  'بيهددني': 'threaten threat', 'تهديد': 'threat', 'خيانه': 'betrayal betray', 'خانني': 'betrayed betrayal', 'غدر': 'betrayal treachery', 'ثقه': 'trust', 'مش واثق': 'distrust doubt', 'شك': 'doubt suspicion', 'شاكك': 'suspicious doubt',
  'بيتجاهلني': 'ignore ignored avoidance', 'تجاهل': 'ignoring avoidance', 'بيتهرب': 'avoid avoidance dodging', 'بيهرب': 'avoid avoidance', 'مختفي': 'ghosting avoidance disappeared', 'بيطنش': 'ignoring avoidance',
  'خناقه': 'fight argument conflict', 'خناق': 'fight conflict', 'خلاف': 'disagreement conflict dispute', 'مشكله': 'problem conflict', 'نقاش': 'argument discussion', 'بيزعق': 'shouting yelling anger',
  'بيقول اني': 'accuse blame says', 'بيلومني': 'blame blaming', 'لوم': 'blame', 'اتهام': 'accusation blame', 'بيتهمني': 'accuse accusation blame', 'مبالغ': 'overreacting exaggerating', 'بتبالغ': 'overreacting exaggerating', 'حساس': 'sensitive overreacting',
  'احترام': 'respect', 'مش محترم': 'disrespect', 'اهانه': 'insult humiliation', 'اهانني': 'insulted humiliated', 'اتريق': 'mocked ridicule', 'تريقه': 'mockery ridicule contempt', 'كرامه': 'dignity pride respect',
  'اعتذار': 'apology repair', 'يعتذر': 'apologize apology', 'سامح': 'forgive forgiveness', 'تسامح': 'forgiveness',
  // business, money, law
  'فلوس': 'money finance', 'مال': 'money capital', 'مرتب': 'salary pay', 'راتب': 'salary pay', 'زياده': 'raise increase', 'علاوه': 'raise salary', 'سعر': 'price pricing', 'اسعار': 'prices pricing', 'خصم': 'discount',
  'ربح': 'profit', 'خساره': 'loss losing', 'خسرت': 'lost loss', 'دين': 'debt', 'ديون': 'debts', 'سلف': 'loan lend', 'سلفته': 'lent loan', 'فاتوره': 'invoice payment', 'مستحقات': 'payment owed invoice',
  'استثمار': 'investment investing', 'استثمر': 'invest', 'بورصه': 'stock market trading', 'اسهم': 'stocks shares equity', 'سهم': 'stock share', 'كريبتو': 'crypto trading', 'مدخرات': 'savings', 'تحويشه': 'savings', 'مخاطره': 'risk', 'مخاطر': 'risks',
  'شركه': 'company business', 'شركتي': 'company business startup', 'بيزنس': 'business', 'مشروع': 'project startup business', 'ستارت اب': 'startup', 'تمويل': 'funding fundraising', 'حصه': 'equity share stake', 'نسبه': 'equity percentage stake',
  'عقد': 'contract agreement', 'العقد': 'contract agreement', 'اتفاق': 'agreement deal', 'اتفاقيه': 'agreement contract', 'صفقه': 'deal', 'تفاوض': 'negotiation negotiate', 'مفاوضات': 'negotiation', 'افاوض': 'negotiate',
  'قضيه': 'lawsuit legal case', 'محكمه': 'court legal', 'قانون': 'law legal', 'قانوني': 'legal', 'ضرايب': 'tax taxes', 'ضرائب': 'tax taxes',
  'سمعه': 'reputation', 'اشاعات': 'rumors rumour reputation', 'اشاعه': 'rumor reputation', 'فضيحه': 'scandal reputation', 'بيشوه': 'smear reputation attack',
  'منافسه': 'competition compete', 'بيقلدنا': 'copied clone competitor', 'قلد': 'copied clone', 'سوق': 'market', 'عملاء': 'customers clients', 'مبيعات': 'sales selling',
  'وظيفه': 'job career', 'شغل': 'work job', 'شغلي': 'work job career', 'استقاله': 'resign quit', 'استقيل': 'resign quit', 'اترفد': 'fired', 'رفد': 'fire fired', 'ترقيه': 'promotion career', 'مستقبل': 'future career long term', 'قرار': 'decision choose', 'اختار': 'choose decision',
  'اقنع': 'persuade convince', 'اقناع': 'persuasion influence', 'يقتنع': 'convinced persuade', 'تاثير': 'influence', 'نفوذ': 'power influence', 'قوه': 'power strength', 'سلطه': 'power authority',
  'هاكر': 'hacker security', 'اتهكر': 'hacked security breach', 'اختراق': 'breach hack security', 'باسورد': 'password security',
  // time / urgency
  'ديدلاين': 'deadline', 'ميعاد': 'deadline appointment', 'مواعيد': 'deadlines schedule', 'متاخر': 'late delayed missed', 'اتاخر': 'late missed deadline', 'النهارده': 'today', 'دلوقتي': 'now', 'بسرعه': 'quickly urgent',
  // --- wider coverage (v2): Egyptian verb forms and MSA, by situation ---
  // partner / business relationship
  'فاتح معايا': 'partner cofounder business', 'شغال معايا': 'partner colleague business', 'شركا': 'partners cofounder', 'شركاء': 'partners cofounder', 'شريكه': 'partner cofounder', 'الشراكه': 'partnership cofounder equity', 'نصيب': 'share equity stake', 'نصيبي': 'share equity stake', 'الارباح': 'profits money split', 'ارباح': 'profits money', 'الحسابات': 'accounts money finance', 'حسابات': 'accounts money finance', 'الخزنه': 'money cash', 'يخبي': 'hiding concealing deceive', 'خبي': 'hiding concealing deceive', 'بيخبي': 'hiding concealing deceive lying', 'يخفي': 'hiding concealing deceive', 'اخفاء': 'concealment deception',
  // credit, humiliation, status
  'ينسب': 'credit stealing credit reputation', 'وينسبه': 'credit stealing credit', 'نسبه لنفسه': 'took credit stealing credit', 'لنفسه': 'self credit', 'قدام الكل': 'public humiliation reputation', 'قدام الناس': 'public humiliation reputation', 'يذل': 'humiliate humiliation insult', 'ذل': 'humiliation insult', 'اذلال': 'humiliation insult', 'بيهزقني': 'humiliate insult', 'تهزيق': 'humiliation insult', 'يحرجني': 'embarrass humiliate', 'بيقلل مني': 'belittle disrespect contempt', 'بيستقصدني': 'targeting bullying', 'تنمر': 'bullying harassment',
  // customers, price, negotiation
  'يدفع': 'pay payment price', 'دفع': 'payment pay', 'مش عايز يدفع': 'refuses to pay unpaid invoice', 'نص السعر': 'half price discount negotiation', 'ارخص': 'cheaper price undercut', 'رخيص': 'cheap price', 'غالي': 'expensive price', 'غلا': 'expensive price', 'يساوم': 'bargain negotiate', 'فصال': 'bargain haggling negotiation', 'بيفاصل': 'bargain haggling negotiation', 'عرض': 'offer deal', 'العرض': 'offer deal', 'يروح لحد تاني': 'walk away alternative competitor leverage', 'حد تاني': 'alternative competitor', 'رفع الاسعار': 'price raise increase', 'رفع': 'raise increase', 'امضي': 'sign contract deal', 'يمضي': 'sign contract', 'توقيع': 'signing contract', 'الزبون': 'customer client', 'زباين': 'customers clients', 'المشتري': 'buyer customer', 'تاجر': 'merchant buyer seller',
  // competition
  'محل': 'shop store business', 'جنبي': 'nearby competitor', 'نفس حاجتي': 'same product competitor copy', 'نفس المنتج': 'same product competitor copy', 'سرق': 'stole stolen copied', 'سرقه': 'theft stolen', 'سرق الفكره': 'copied idea stolen idea competitor', 'منافسه شرسه': 'fierce competition', 'المنافسين': 'competitors rivals', 'شركه منافسه': 'competitor rival company',
  // relationships, family
  'مراتي بتقولي': 'wife says relationship', 'بتكبر المواضيع': 'overreacting exaggerating gaslighting', 'مفيش حاجه حصلت': 'denial gaslighting nothing happened', 'محصلش': 'denial gaslighting', 'بيخوني': 'cheating betrayal infidelity', 'بتخوني': 'cheating betrayal infidelity', 'خيانه زوجيه': 'infidelity cheating betrayal', 'والدي': 'father parents family', 'والدتي': 'mother parents family', 'ابني': 'son child family', 'بنتي': 'daughter child family', 'عيالي': 'children kids family', 'اولادي': 'children kids family', 'استلف': 'borrowed loan debt', 'اتسلف': 'borrowed loan debt', 'يرجعها': 'pay back repayment debt', 'مش راضي': 'refuses refusal', 'رافض': 'refuses refusal',
  // investing, risk
  'البيتكوين': 'bitcoin crypto investing risk', 'بيتكوين': 'bitcoin crypto investing risk', 'عمله رقميه': 'crypto investing risk', 'الدهب': 'gold investing savings', 'دهب': 'gold investing', 'عقار': 'real estate investing', 'شقه': 'apartment real estate', 'كل فلوسي': 'all-in savings risk', 'كل تحويشه': 'all-in savings risk', 'تحويشه عمري': 'life savings all-in risk', 'اخسر': 'lose loss risk', 'هخسر': 'lose loss risk', 'مغامره': 'gamble risk', 'قمار': 'gambling gamble risk', 'رهان': 'bet gamble risk',
  // reputation
  'بيشتمني': 'insult smear reputation attack', 'شتيمه': 'insult smear', 'بيقول عليا': 'slander reputation rumor', 'بيتكلم عليا': 'rumor slander reputation', 'بتتكلم عليا': 'rumor slander reputation', 'بيتكلموا عليا': 'rumor slander reputation', 'حرامي': 'thief accusation reputation', 'صفحه': 'page online social media', 'بوست': 'post online social media', 'تشهير': 'defamation smear reputation', 'افتراء': 'slander false accusation', 'سمعتي': 'reputation', 'وحشه': 'bad negative', 'كلام وحش': 'badmouthing rumor slander',
  // security
  'ايميل': 'email', 'الباسورد': 'password security', 'كلمه السر': 'password security', 'الحساب هيتقفل': 'phishing scam account locked security', 'هيتقفل': 'locked threat', 'لينك': 'link phishing', 'اتسربت': 'leaked leak privacy', 'تسريب': 'leak privacy breach', 'احتيال': 'fraud scam', 'رساله مشبوهه': 'phishing scam', 'تليفوني': 'phone device', 'موبايلي': 'phone device', 'الصور': 'photos privacy',
  // strategy, career, decisions
  'اكمل': 'continue decision', 'اسيبه': 'leave quit decision', 'اسيب': 'leave quit decision', 'اسافر': 'travel relocate abroad decision', 'اهاجر': 'emigrate relocate abroad decision', 'هجره': 'emigration relocation', 'الطب': 'medicine career', 'الكليه': 'college education career', 'الجامعه': 'university education career', 'دراسه': 'study education', 'شغلانتين': 'two jobs choice decision career', 'شغلانه': 'job career', 'مش عارف اختار': 'indecision decision choose', 'مش عارف اعمل ايه': 'indecision stuck decision', 'محتار بين': 'torn between decision choose',
  // crisis
  'خلصت': 'ran out depleted', 'الفلوس خلصت': 'cash crisis ran out of money', 'المرتبات': 'payroll salaries', 'هتقفل': 'shutting down collapse crisis', 'هنقفل': 'shutting down collapse crisis', 'افلاس': 'bankruptcy collapse crisis', 'مفلس': 'broke bankrupt crisis', 'مش لاقي حل': 'stuck no solution crisis', 'مصيبه': 'disaster crisis', 'كارثه': 'disaster crisis', 'ورطه': 'trouble crisis stuck', 'متورط': 'trouble crisis stuck',
  // persuasion
  'اقنعه': 'persuade convince', 'يقبل': 'accept agree persuade', 'بقبول': 'acceptance persuade', 'اسوق': 'market selling marketing', 'تسويق': 'marketing selling', 'ابيع': 'sell selling', 'بيع': 'selling sales', 'منتجي': 'product my product', 'منتج': 'product', 'تجربه': 'trial try', 'بتجربه': 'trial pilot',
  // law
  'اخل': 'breach violated contract', 'اخل بالاتفاق': 'breach of contract', 'الاتفاق المكتوب': 'written contract agreement', 'لم يسلم': 'non-delivery breach contract', 'مسلمش': 'did not deliver breach', 'البضاعه': 'goods delivery supplier', 'انذار': 'warning notice legal threat', 'انذارا قضائيا': 'legal notice cease and desist lawsuit', 'قضائي': 'legal court lawsuit', 'محامي': 'lawyer legal', 'اقاضي': 'sue lawsuit', 'هرفع قضيه': 'sue lawsuit',
  // emotions, self
  'لا استحق': 'unworthy impostor shame', 'مش استاهل': 'unworthy impostor shame', 'محتال': 'impostor fraud shame', 'هيكتشفوا': 'exposed impostor fear', 'سيكتشف': 'exposed impostor fear', 'متازم': 'distressed stressed anxious crisis', 'مضغوط': 'stressed pressure', 'مش عارف انام': 'insomnia anxiety stress', 'انام': 'sleep', 'نوم': 'sleep', 'بغير': 'jealous jealousy', 'بالغيره': 'jealousy jealous', 'الغيره': 'jealousy jealous', 'نجاح': 'success', 'فاشل': 'failure shame', 'فشلت': 'failed failure shame',
  // funding
  'تمويل اولي': 'seed funding fundraising', 'جوله استثمار': 'funding round fundraising investors', 'جوله': 'round fundraising', 'صناديق': 'funds investors vc', 'راس المال': 'capital venture capital investors', 'اقيم': 'valuation value', 'تقييم': 'valuation', 'الناشئه': 'startup', 'تطبيقي': 'app startup product', 'تطبيق': 'app product',
  // tax / structure
  'اسجل شركتي': 'incorporate entity register company', 'تسجيل': 'registration incorporate', 'ادفع ضرائب اقل': 'tax minimize taxes structure', 'اقامه': 'residency visa', 'دبي': 'dubai uae relocate tax residency', 'الامارات': 'uae relocate residency tax',
  // --- v2b broad Arabic/Egyptian vocabulary ---
  'بحبها': 'love relationship', 'بحبه': 'love relationship', 'حب': 'love relationship', 'بتكلم واحد': 'cheating betrayal jealousy relationship', 'بيكلم واحده': 'cheating betrayal jealousy relationship', 'من ورايا': 'behind my back betrayal secret', 'من وراه': 'behind back secret', 'بيخون': 'cheating betrayal', 'مرتبطه': 'relationship', 'مرتبط': 'relationship', 'الجواز': 'marriage relationship', 'جواز': 'marriage relationship', 'طلاق': 'divorce relationship', 'انفصال': 'separation breakup relationship', 'سابتني': 'breakup left relationship', 'سابني': 'breakup left relationship',
  'بيتاخروا': 'late lateness team', 'بيتاخر': 'late lateness', 'محدش بيسمع': 'disobey not listening team respect', 'مبيسمعوش': 'not listening disobey', 'كلامي': 'instructions authority', 'الموظفين': 'employees staff team', 'العمال': 'workers staff team', 'عمال': 'workers staff', 'مرؤوسين': 'subordinates team', 'ادير': 'manage lead', 'اداره': 'management manage', 'قياده': 'leadership lead',
  'انزل في السعر': 'lower price discount negotiation', 'ينزل في السعر': 'lower price discount negotiation', 'كميه': 'quantity bulk order deal', 'جمله': 'wholesale bulk deal', 'بالجمله': 'wholesale bulk deal', 'مكسب': 'profit margin', 'هامش': 'margin',
  'نزلت السوق': 'entered market competitor', 'دخلت السوق': 'entered market competitor', 'بتاخد عملائي': 'stealing customers competitor', 'بياخد زباين': 'stealing customers competitor', 'عملائي': 'my customers clients',
  'اشتغل معاه': 'work with family business', 'حاجه بتاعتي': 'own business independence career', 'مشروعي': 'my project business startup', 'استقل': 'independence own business', 'بيزنس العيله': 'family business',
  'حول فلوس': 'transfer money scam phishing', 'حولي': 'transfer money scam', 'تحويل': 'transfer money', 'كلمني واحد': 'stranger call scam', 'ابنك في مشكله': 'scam emergency phishing', 'كود': 'code verification phishing', 'رقم الكارت': 'card number phishing scam', 'الفيزا': 'card bank phishing', 'البنك': 'bank money',
  'غلطه': 'mistake error guilt', 'غلطت': 'mistake guilt', 'غلطتي': 'mistake guilt', 'مكسوف اقول': 'shame afraid to tell', 'خايف اقول': 'afraid to tell fear', 'محرج اقول': 'embarrassed to tell shame',
  'فكره': 'idea', 'محدش عمله': 'never been done novel invention', 'جديده': 'new novel', 'اختراع': 'invention', 'اخترع': 'invent invention', 'ابتكار': 'innovation invention',
  'اتعاقدت': 'contracted contract agreement', 'متعاقد': 'contract agreement', 'التعاقد': 'contract', 'معاده': 'deadline on time', 'في معاده': 'on time deadline', 'تاخير': 'delay late', 'غرامه': 'penalty fine contract', 'شرط جزائي': 'penalty clause contract',
  'المستثمر': 'investor fundraising', 'يدخل معايا': 'join invest partner', 'يمول': 'fund investor', 'ممول': 'funder investor',
  'ينشر': 'spreading posting rumor', 'بينشر': 'spreading posting rumor', 'اكاذيب': 'lies lying slander', 'اكاذيبا': 'lies slander', 'يشوه سمعتي': 'smear reputation', 'يفتري': 'slander false accusation',
  'ابيع': 'sell', 'اسهمي': 'my stocks shares investing', 'انهيار': 'crash collapse crisis', 'انهار': 'crashed collapse', 'هبوط': 'drop crash market', 'نزول': 'drop decline', 'خسرت فلوس': 'lost money loss',
  'القلق': 'anxiety worry', 'الدائم': 'chronic constant', 'التركيز': 'focus concentration', 'اركز': 'focus concentrate', 'مركز': 'focused', 'مشتت': 'distracted scattered anxious',
  'يرفض': 'refuses refusal', 'اعاده المبلغ': 'refund money back', 'استرجاع': 'refund return', 'رجع الفلوس': 'refund money back', 'يرجع الفلوس': 'refund money back', 'العيب': 'defect fault', 'عيب': 'defect fault', 'بايظ': 'broken defective', 'ضمان': 'warranty guarantee',
  'عرضي عمل': 'job offers career decision', 'عرض شغل': 'job offer career', 'عروض': 'offers', 'بلدين': 'two countries relocate decision', 'بلد': 'country relocate', 'برا': 'abroad relocate', 'بره': 'abroad relocate', 'الغربه': 'abroad emigration',
  'متضايق من': 'upset with hurt', 'زعلان من': 'upset with hurt', 'زعلني': 'upset hurt offended', 'جرحني': 'hurt wounded', 'جرح': 'hurt wound'
});

/** English concept words for an Arabic question (empty string if none). */
export function arabicToConcepts(text) {
  const norm = normalizeArabic(text).replace(/[^؀-ۿ\s]/g, ' ');
  const found = []; let rest = ` ${norm} `;
  const phrases = Object.keys(AR_CONCEPTS).filter(k => k.includes(' ')).sort((a, b) => b.length - a.length);
  for (const p of phrases) { const np = normalizeArabic(p); if (rest.includes(` ${np} `)) { found.push(AR_CONCEPTS[p]); rest = rest.replace(` ${np} `, ' '); } }
  const dict = new Map(Object.entries(AR_CONCEPTS).filter(([k]) => !k.includes(' ')).map(([k, v]) => [normalizeArabic(k), v]));
  let prev = '';
  for (const tok of rest.split(/\s+/).filter(Boolean)) {
    const negated = AR_NEGATORS.has(prev); prev = tok;
    if (AR_FUNCTION.has(tok)) continue;
    for (const s of arabicStems(tok)) if (dict.has(s)) { if (!(negated && EMOTION_CONCEPT.test(dict.get(s)))) found.push(dict.get(s)); break; }
  }
  return found.join(' ');
}

// ---------------------------------------------------------------------------
// Everyday phrasing -> underlying concepts (English)
// ---------------------------------------------------------------------------
export const CONCEPT_EXPANSIONS = Object.freeze([
  [/\b(ghost(ed|ing)?|ignor(es|ing|ed) me|stopped (answering|replying)|avoid(s|ing)? me|dodg(es|ing))\b/i, 'avoidance withdrawal stonewalling ignoring attachment'],
  [/\b(play(ing|ed)? me|us(ing|ed) me|tak(ing|en) advantage|stab(bed)? me in the back)\b/i, 'manipulation exploitation betrayal deception trust'],
  [/\b(gaslight\w*|say(s|ing)? (that )?(i'?m|i am|you'?re|you are) (crazy|imagining|overreacting|too sensitive)|twist(s|ing)? my words)\b/i, 'gaslighting manipulation denial reality overreacting'],
  [/\b(guilt[- ]?trip\w*|makes? me feel (bad|guilty))\b/i, 'guilt manipulation pressure'],
  [/\b(walk(ing)? on eggshells|afraid to (speak|say))\b/i, 'fear control safety anxiety'],
  [/\b(blew up|lost (my|his|her) temper|snapp?ed|yell(ed|ing)|scream\w*)\b/i, 'anger temper outburst regulation'],
  [/\b(can'?t sleep|panic\w*|freak(ing|ed)? out|overwhelm\w*)\b/i, 'anxiety stress panic regulation'],
  [/\b(lowball\w*|undercut\w*|squeez\w*)\b/i, 'price negotiation pressure leverage'],
  [/\b(sign (it )?(today|now|by)|limited time|last chance|expires?)\b/i, 'urgency scarcity pressure negotiation deadline'],
  [/\b(credit for my work|took credit|steal(s|ing)? credit)\b/i, 'credit recognition status fairness reputation'],
  [/\b(wants? (more|bigger) (equity|share|stake|cut))\b/i, 'equity cofounder negotiation fairness power'],
  [/\b(owe(s|d)? me|pay me back|lent (him|her|them))\b/i, 'debt money trust friendship repayment'],
  [/\b(behind my back|talking about me|badmouth\w*)\b/i, 'reputation rumour betrayal coalition triangulation'],
  [/\b(side with|take sides|split into)\b/i, 'coalition loyalty group conflict team'],
  [/\b(flatter\w*|charming|too good to be true|love[- ]?bomb\w*)\b/i, 'flattery manipulation charm caution scam'],
  [/\b(quit|resign\w*|leave (my|the) job|start(ing)? my own)\b/i, 'career decision risk uncertainty choice'],
  [/\b(stuck|don'?t know what to do|can'?t decide|torn between)\b/i, 'decision uncertainty choice indecision'],
  [/\b(lawyer|letter from|cease and desist|sue|sued)\b/i, 'legal threat lawsuit contract'],
  [/\b(late paying|hasn'?t paid|unpaid|overdue)\b/i, 'invoice payment debt client collection'],
  [/\b(hate my|burn(ed|t)? out|exhausted)\b/i, 'burnout exhaustion stress motivation']
]);

export function expandConcepts(text) {
  const t = String(text || ''); const add = [];
  for (const [re, concepts] of CONCEPT_EXPANSIONS) if (re.test(t)) add.push(concepts);
  return add.join(' ');
}

// ---------------------------------------------------------------------------
// English situation lexicon: the many ordinary words people use for the same
// situation -> the canonical concept words the router and lenses are keyed on.
// Each entry: [concepts, 'surface|forms|or phrases']. Plain-word forms also
// match their s/es/ed/d/ing/er/ers inflections.
// ---------------------------------------------------------------------------
export const EN_LEXICON = Object.freeze([
  // people at work
  ['team employee staff', 'staff|employee|worker|crew|workforce|direct report|my people|my guys|engineer|developer|intern|contractor|freelancer'],
  ['boss manager leader', 'boss|manager|supervisor|my lead|team lead|director|ceo|founder|owner of the company|head of'],
  ['team crisis quit', 'walked out|walk out|mass resignation|everyone quit|quit on me|leaving the company|turnover|poached'],
  ['hire hiring team', 'recruit|onboard|job offer|candidate|interview someone|headcount'],
  ['fire firing team', 'let go|lay off|layoff|dismiss|terminate|sack|performance review|underperform'],
  ['rumor reputation team', 'whisper|gossip|talk behind|behind my back|talking about me|grapevine'],
  // partners and money between people
  ['partner cofounder', 'cofounder|co-founder|business partner|business buddy|business friend|partnership|joint venture|my partner in|we started the company|went into business'],
  ['betray betrayal money partner', 'joint fund|shared account|company account|own account|siphon|embezzl|skim|cook the books|moved our money|took the money|hid the money|hiding money|secret account'],
  ['equity shares split', 'equity|stake|vesting|cap table|ownership|percent of the company|bigger cut|bigger share|more shares|dilute|dilution'],
  ['debt money trust friend', 'lent|loan|borrowed|owes me|owe me|pay me back|never paid back|iou'],
  // relationships, family, intimacy
  ['family parents', 'dad|father|mom|mum|mother|parent|son|daughter|kids|children|child|brother|sister|sibling|in-law|uncle|aunt|cousin|grandma|grandpa'],
  ['relationship love', 'wife|husband|spouse|girlfriend|boyfriend|partner at home|fiance|fiancee|marriage|married|dating|my ex|divorce|breakup|broke up'],
  ['jealous trust relationship', 'check his phone|check her phone|checking his phone|checking her phone|seeing someone|cheating|cheated|affair|unfaithful|flirting with|texting another'],
  ['friend friends social', 'friend|buddy|bestie|best friend|roommate|neighbour|neighbor|group chat|friendship'],
  ['family decision', 'dropped out|drop out|disowned|won\'t speak to me|stopped talking to me|cut me off|not speaking'],
  // emotions
  ['anger angry', 'angry|anger|furious|livid|rage|raging|pissed|mad at|blow up|blowing up|blew up|snap at|snapping|yell|yelling|shout|shouting|temper|irritable'],
  ['anxiety anxious fear', 'anxious|anxiety|afraid|fear|nervous|worried|worry|panic|dread|on edge|can\'t sleep|insomnia|scared|terrified|freaking out|racing thoughts|stomach in knots'],
  ['sad sadness hurt', 'sad|hurt|disappointed|let down|depressed|down lately|heartbroken|crying|cry|grief|grieving|lonely|empty inside|miserable'],
  ['shame guilt', 'ashamed|embarrassed|humiliated|guilty|regret|impostor|imposter|fraud inside|don\'t deserve|not good enough|failure as a'],
  ['jealous jealousy', 'envious|envy|jealous|resent|resentment|bitter about'],
  ['gaslight manipulat', 'remember things wrong|never happened|making it up|imagining things|you\'re crazy|too sensitive|rewrites what happened|denies what he said|denies what she said|twists my words'],
  ['manipulat lying trust', 'lied to me|lies to me|lying to me|deceiv|tricked me|conned|played me|playing me|using me|used me|guilt trip|silent treatment|love bomb|backstab|stabbed me in the back|two-faced|fake friend'],
  // competition, market
  ['competitor rival compete', 'across the street|next door|new player|same thing for|same product|knock-off|knockoff|copycat|imitat|clone|cloned|copied our|copied my|stole my idea|stole our idea|entered our market|bigger company|big player|incumbent'],
  ['price undercut cheap', 'for half|half the price|half what i|cheaper than|lower price|lowball|price war|race to the bottom|undercut|discounting'],
  // selling, persuasion
  ['sell selling pitch buyer customer persuade', 'retailer|supermarket|stock my|carry my|shelf|shelves|distributor|wholesale|wholesaler|stockist|chain store|get into stores|land a client|win the account|close the deal|cold email|prospect|lead gen|get them to buy|win over|get a meeting'],
  ['persuade convince influence', 'change his mind|change her mind|change their mind|get him to|get her to|get them to|win them over|talk them into|bring around|buy-in|get approval'],
  ['customer client', 'client|customer|buyer|patron|account manager|user|subscriber'],
  // pricing / payment
  ['price pricing charge', 'how much to charge|raise my rates|rate card|quote|quotation|invoice|fee|pricing'],
  ['payment invoice debt client', 'won\'t pay|refuses to pay|hasn\'t paid|didn\'t pay|late payment|unpaid|overdue|chargeback|refund request'],
  // investing, risk
  ['invest investing risk', 'stocks|shares|etf|index fund|options|futures|forex|bitcoin|ethereum|crypto|coin|token|nft|real estate|property|rental|startup equity|angel invest'],
  ['leverage risk gamble', 'margin|collateral|mortgage my|second mortgage|borrow to invest|leverage|leveraged|all in|all-in|bet everything|life savings|retirement fund|house up as'],
  // reputation
  ['reputation smear attack', 'posting lies|posts lies|spreading lies|bad review|one-star|1-star|trashing us|trashing me|badmouth|defame|defamation|libel|slander|call-out|callout|cancel|cancelled|viral post|hit piece|negative press'],
  ['online social', 'online|twitter|instagram|tiktok|facebook|linkedin|reddit|youtube|forum|blog'],
  // security
  ['hacked security breach', 'got into my|logged into my|accessed my|took over my|account takeover|compromised|someone has my|my password|two-factor|2fa|malware|ransomware|virus|spyware|stalkerware|sim swap|impersonat'],
  ['phishing scam security', 'phishing|suspicious email|suspicious link|verify your account|account will be locked|account suspended|gift card|wire the money|urgent transfer|prize|lottery|fake invoice'],
  ['email', 'email|e-mail|inbox|contacts|messaging my contacts'],
  // law
  ['legal law lawsuit', 'cease and desist|lawsuit|sue|suing|sued|court|judge|subpoena|legal notice|legal letter|attorney|solicitor|lawyer|litigation|arbitration|settlement|injunction|patent troll|trademark'],
  ['contract breach', 'breach|broke the agreement|broke the contract|didn\'t deliver|never delivered|violated|terms and conditions|nda|non-compete|signed agreement|written agreement'],
  // strategy, career, location
  ['career decision strategy', 'career|change careers|switch careers|quit my job|leave my job|stay or go|stay or leave|should i stay|go back to school|med school|masters|phd|dropped out|major in|what should i do with my life|next step|crossroads'],
  ['relocate residency decision', 'move to|moving to|relocate|relocating|emigrate|immigrate|abroad|another country|dubai|london|berlin|canada|usa|europe|visa|stay and build|stay here'],
  ['strategy long term plan', 'five years|10 years|ten years|long run|long-term|big picture|roadmap|where should i focus|priorit'],
  // crisis
  ['crisis emergency urgent', 'froze my account|frozen account|payroll is|can\'t make payroll|run out of cash|running out of money|ran out of money|runway|bankrupt|insolvent|about to collapse|on fire|everything is falling apart|last week to|shutting down|go under|going under'],
  // startup, funding
  ['startup fundraising investor', 'seed round|pre-seed|series a|angel|vc|venture capital|accelerator|incubator|y combinator|term sheet|valuation|pitch deck|raise money|raising money|runway'],
  // invention
  ['invention idea product', 'gadget|prototype|concept for|an idea for|nobody has made|doesn\'t exist yet|patent|invent|new kind of|build a device|mvp|side project'],
  // tax / structure
  ['tax structure entity', 'pay less tax|tax bill|irs|hmrc|vat|llc|ltd|corporation|holding company|free zone|offshore|tax residency|incorporate|register my company|where to register'],
  // --- v2b broad vocabulary (general synonyms per situation) ---
  ['negotiat deal terms', 'haggle|bargain|counter|counteroffer|counter-offer|their offer|my offer|best price|final offer|meet halfway|middle ground|concession|walk away|deal breaker|dealbreaker|terms|renegotiat|bulk order|volume discount|went silent after|no reply after|ghosted after'],
  ['salary raise negotiat', 'pay rise|pay raise|ask for a raise|asking for a raise|compensation|underpaid|my salary|bonus|promotion'],
  ['eviction legal crisis debt', 'landlord|tenant|evict|eviction|rent arrears|back rent|lease|repossess|foreclos|debt collector|collections agency|bailiff'],
  ['scam phishing security', 'card number|cvv|pin code|one-time code|otp|verification code|bank asking|text from my bank|caller said|pretending to be|claims to be from|your son is in trouble|send money urgently|transfer money now'],
  ['scam accusation reputation smear', 'calling my product a scam|calling us a scam|calling me a scam|accusing me|accused us|says we are frauds|fake reviews about|review bomb'],
  ['video online social', 'video|videos|youtuber|influencer|podcast|streamer|comment section|thread about'],
  ['undermine boss team leader respect', 'undermin|talks over me|goes over my head|goes around me|disrespects me|ignores my instructions|won\'t listen|doesn\'t listen|insubordinat|always late|keeps coming late|slacking'],
  ['poach competitor hire', 'hiring away|poaching|stealing my staff|stealing our staff|recruiting my|lured away'],
  ['investor board persuade', 'the board|board members|shareholders|stakeholders|my investors|the investors|committee'],
  ['career decision salary freelance', 'salaried|full-time job|9 to 5|nine to five|freelanc|self-employed|side hustle|startup or job|corporate job'],
  ['market crash investing crisis risk', 'market crash|market crashed|crashed|sell my shares|sell my stocks|portfolio is down|down 30|down 50|bear market|recession|downturn'],
  ['lying lie trust', 'lies to me|lying constantly|keeps lying|caught him lying|caught her lying|dishonest|hides things|sneaky'],
  ['teen child family parenting', 'teen|teenage|teenager|my kid|toddler|parenting|grounded|curfew'],
  ['holding entity tax structure', 'holding|subsidiary|estonia|e-residency|delaware|cayman|cyprus|ireland|singapore|free-zone|tax haven|double taxation|transfer pricing'],
  ['product refund defect law contract', 'defect|defective|faulty|broken on arrival|damaged goods|warranty|refund|money back|return policy'],
  ['fear anxiety focus', 'can\'t focus|cannot focus|can\'t concentrate|cannot concentrate|brain fog|restless|tense all the time'],
  ['mistake shame guilt fear', 'made a mistake|huge mistake|messed up|screwed up|my fault|afraid to tell|hiding a mistake'],
  ['idea invention startup app', 'app idea|startup idea|business idea|nobody has built|no one has done|first of its kind|disrupt'],
  ['family career decision', 'join the family business|family business|my father wants|my parents want|expect me to'],
  ['competition market', 'entered the market|new entrant|taking my customers|stealing my customers|losing customers to|market share|they are cheaper']
]);

const EN_RE = EN_LEXICON.map(([concepts, forms]) => {
  const alts = forms.split('|').map(f => {
    const e = f.trim().toLowerCase().replace(/[.*+?^${}()[\]\\]/g, '\\$&').replace(/'/g, "['’]?");
    return f.includes(' ') || f.includes('-') ? e : `${e}(?:s|es|ed|d|ing|er|ers|ly|al|ment)?`;
  });
  return [new RegExp(`(?:^|[^a-z])(?:${alts.join('|')})(?![a-z])`, 'i'), concepts];
});

/** English concept words for the situations an English question describes. */
export function englishToConcepts(text) {
  const t = ` ${String(text || '').toLowerCase()} `; const out = [];
  for (const [re, concepts] of EN_RE) {
    const g = new RegExp(re.source, 'gi'); let m; let keep = false;
    while ((m = g.exec(t))) { if (!(EMOTION_CONCEPT.test(concepts) && EN_NEGATION.test(t.slice(Math.max(0, m.index - 40), m.index + 1)))) { keep = true; break; } }
    if (keep) out.push(concepts);
  }
  return out.join(' ');
}

// ---------------------------------------------------------------------------
// Arabizi (Franco-Arabic: "sharky 3ayez nesba akbar") -> Arabic concepts.
// Latin spellings and Arabic words are both reduced to a consonant skeleton
// (vowels dropped, digit-letters mapped: 3=ع 7=ح 5=خ 2=ء ...), so any common
// spelling of a word in the Arabic dictionary is recognised without listing it.
// ---------------------------------------------------------------------------
const AR_SKEL = { 'ب': 'b', 'ت': 't', 'ث': 't', 'ج': 'g', 'ح': 'H', 'خ': 'x', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'S', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'E', 'غ': 'G', 'ف': 'f', 'ق': '', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'ء': '', 'ا': '', 'و': '', 'ي': '' };
const collapse = s => s.replace(/(.)\1+/g, '$1');
/** Consonant skeleton of a (normalised) Arabic word. */
export function arabicSkeleton(w) {
  return collapse([...normalizeArabic(w)].map(c => AR_SKEL[c] ?? '').join('')).replace(/h$/, '');
}
/** Consonant skeleton of an Arabizi word. */
export function arabiziSkeleton(w) {
  return collapse(String(w).toLowerCase()
    .replace(/3'|gh/g, 'G').replace(/sh|ch/g, 'S').replace(/kh|5/g, 'x').replace(/th/g, 't').replace(/dh/g, 'z')
    .replace(/3/g, 'E').replace(/7/g, 'H').replace(/[289']/g, (c) => (c === '9' ? 's' : '')).replace(/6/g, 't').replace(/j/g, 'g').replace(/q/g, '')
    .replace(/[aeiouyw]/g, '').replace(/[^a-zA-Z]/g, '')).replace(/h$/, '');
}
export const hasArabizi = t => /\b[a-z]*[2-9][a-z0-9']*\b/i.test(String(t || '')) || /\b(msh|mesh|ana|enta|enty|howa|heya|3ayez|3ayza|keda|leh|ezay|bta3|bta3y|delwa2ty)\b/i.test(String(t || ''));
const ARABIZI_STOP = new Set(['ana', 'enta', 'enti', 'enty', 'howa', 'hwa', 'heya', 'hya', 'ehna', 'e7na', 'homa', 'msh', 'mesh', 'mish', 'w', 'we', 'wa', 'f', 'fe', 'fi', 'fy', 'el', 'il', 'al', 'l', 'men', 'mn', 'min', '3la', '3ala', 'ala', 'ma3', 'ma3a', 'm3', 'bs', 'bas', 'keda', 'kda', 'leh', 'ezay', 'ezzay', 'eh', 'eih', 'ya', 'yaa', 'b', 'bta3', 'bta3y', 'beta3', 'da', 'di', 'dih', 'dol', 'kan', 'kont', 'ahu', 'aho', 'lw', 'law', 'aw', 'walla', 'wala', 'lel', 'lil', 'odam', '2odam', '3and', '3ndy', 'a3mel', 'ha', 'hay', '3amel', '3amla', '3amlen', 'ya', 'basha', 'gedan', 'awi', '2awi', 'kteer', 'ktir', 'shwaya', 'shwya', '7aga', '7ad', 'kol', 'koll', '3ashan', '3shan', 'lazem', 'momken', 'khalas', 'tab', 'tayeb', 'aywa', 'la2', 'ah', 'yalla', 'ya3ni', 'brdo', 'bardo', '5ales', 'embare7', 'bokra', 'delwa2ty', 'dlw2ty', 'nahrda', 'enaharda', 'elnaharda', 'izzay', 'ezayak', 'ezayek', 'ok', 'okay', 'eshta', 'tamam', 'wallahi', 'wallah', 'inshallah', 'mashallah', 'ba2a', 'ba2et', 'ba2a', 'kaman', 'tany', 'tani', 'zay', 'zy', 'ely', 'elly', 'illi', 'lma', 'lama', 'emta', 'fen', 'feen', 'mra', 'marra']);
const ARABIZI_PRE = ['Hy', 'Ht', 'by', 'bt', 'bn', 'b', 'H', 'h', 'y', 't', 'n', 'l', 'f', 'm'];
const ARABIZI_SUF = ['hm', 'kn', 'n', 'k', 'h', 't', 'm'];
let SKEL_DICT = null;
function skeletonDict() {
  if (SKEL_DICT) return SKEL_DICT;
  SKEL_DICT = new Map();
  for (const [k, v] of Object.entries(AR_CONCEPTS)) {
    if (k.includes(' ')) continue;
    for (const s of arabicStems(k)) {
      const sk = arabicSkeleton(s); if (sk.length < (s === normalizeArabic(k) ? 2 : 3)) continue;
      const senses = SKEL_DICT.get(sk) || []; if (!senses.some(x => x.v === v)) senses.push({ v, fem: /ه$/.test(normalizeArabic(s)) }); SKEL_DICT.set(sk, senses);
    }
  }
  return SKEL_DICT;
}
/** One sense for an ambiguous skeleton: a final -a/-ah/-eh in the Latin spelling means ة. */
function pickSense(senses, raw) {
  if (senses.length === 1) return senses[0].v;
  const fem = /(a|ah|eh|et)$/.test(raw);
  const m = senses.filter(x => x.fem === fem);
  return (m.length ? m : senses)[0].v;
}
/** English concepts for an Arabizi question (empty string if none). */
export function arabiziToConcepts(text) {
  if (!hasArabizi(text)) return '';
  const dict = skeletonDict(); const out = [];
  for (const raw of String(text).toLowerCase().split(/[^a-z0-9']+/).filter(Boolean)) {
    if (ARABIZI_STOP.has(raw) || /^\d+$/.test(raw)) continue;
    const sk = arabiziSkeleton(raw.replace(/^(el|il|al|wel|wl|bel|bl|fel|fl|lel|ll)(?=[a-z0-9]{3})/, ''));
    const cands = [sk];
    for (const p of ARABIZI_PRE) if (sk.startsWith(p) && sk.length - p.length >= 2) cands.push(sk.slice(p.length));
    for (const c of [...cands]) for (const s of ARABIZI_SUF) if (c.endsWith(s) && c.length - s.length >= 2) cands.push(c.slice(0, -s.length));
    // two-consonant skeletons are ambiguous; accept them only for an unstripped
    // token that carries an Arabizi digit-letter (5ayef), never for plain Latin words
    const hit = cands.filter(c => c.length >= 2).sort((a, b) => b.length - a.length).find(c => dict.has(c) && (c.length >= 3 || (c === sk && /[2-9]/.test(raw))));
    if (hit) out.push(pickSense(dict.get(hit), raw));
  }
  return out.join(' ');
}

/** Everything the system should "hear" in a question: original words, Arabic concepts, implied concepts. */
const EMOTION_WORDS = /^(upset|angry|mad|furious|anxious|afraid|scared|worried|nervous|sad|depressed|jealous|envious|guilty|ashamed|embarrassed|hurt|stressed|frustrated|lonely|bitter|resentful|offended)$/i;
/** Removes emotion words that a negator cancels ("not angry"), so neither the router nor the concepts hear them. */
export function maskNegatedEmotions(text) {
  return String(text || '').replace(/\b(not|never|no longer|isn['’]?t|aren['’]?t|wasn['’]?t|weren['’]?t|ain['’]?t|don['’]?t feel|doesn['’]?t feel|didn['’]?t feel)((?:\s+(?:really|that|very|so|even|too|feeling|feel))*)\s+([a-z]+)/gi,
    (m, neg, fill, w) => (EMOTION_WORDS.test(w) ? `${neg}${fill}` : m));
}

export function understandQuestion(question) {
  const q = maskNegatedEmotions(String(question || ''));
  const ar = hasArabic(q) ? arabicToConcepts(q) : '';
  const english = q.replace(/[؀-ۿ]+/g, ' ');
  const franco = arabiziToConcepts(english);
  const en = englishToConcepts(english);
  const implied = expandConcepts(`${english} ${ar} ${franco}`);
  const text = `${english} ${ar} ${franco} ${en} ${implied}`.replace(/\s+/g, ' ').trim();
  return { text, arabicConcepts: `${ar} ${franco}`.trim(), englishConcepts: en, impliedConcepts: implied, arabic: Boolean(ar || franco), arabizi: Boolean(franco) };
}
