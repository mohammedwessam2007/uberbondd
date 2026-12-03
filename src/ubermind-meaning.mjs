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

export const MEANING_VERSION = 'uberbond.ubermind-meaning.v1';

// ---------------------------------------------------------------------------
// Arabic normalisation and the bilingual concept dictionary
// ---------------------------------------------------------------------------
export const hasArabic = t => /[؀-ۿ]/.test(String(t || ''));

export function normalizeArabic(t) {
  return String(t || '')
    .replace(/[ً-ْٰـ]/g, '') // diacritics, tatweel
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
}

const AR_PREFIXES = ['وبال', 'فبال', 'وال', 'بال', 'فال', 'كال', 'لل', 'ال', 'وب', 'وه', 'وح', 'بي', 'هي', 'هت', 'بت', 'بن', 'و', 'ف', 'ب', 'ل', 'ح', 'ه'];
const AR_SUFFIXES = ['تهم', 'تها', 'تنا', 'كم', 'هم', 'ها', 'نا', 'ني', 'وا', 'ين', 'ون', 'ات', 'يه', 'ه', 'ي', 'ك', 'ت'];

/** Candidate stems of an Arabic token, longest first (light, dictionary-checked stemming). */
export function arabicStems(tok) {
  const w = normalizeArabic(tok); const out = new Set([w]);
  const strip = x => { for (const s of AR_SUFFIXES) if (x.length - s.length >= 2 && x.endsWith(s)) out.add(x.slice(0, -s.length)); };
  strip(w);
  for (const p of AR_PREFIXES) if (w.length - p.length >= 2 && w.startsWith(p)) { const x = w.slice(p.length); out.add(x); strip(x); }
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
  'ديدلاين': 'deadline', 'ميعاد': 'deadline appointment', 'مواعيد': 'deadlines schedule', 'متاخر': 'late delayed missed', 'اتاخر': 'late missed deadline', 'النهارده': 'today urgent', 'دلوقتي': 'now urgent', 'بسرعه': 'quickly urgent'
});

/** English concept words for an Arabic question (empty string if none). */
export function arabicToConcepts(text) {
  const norm = normalizeArabic(text).replace(/[^؀-ۿ\s]/g, ' ');
  const found = []; let rest = ` ${norm} `;
  const phrases = Object.keys(AR_CONCEPTS).filter(k => k.includes(' ')).sort((a, b) => b.length - a.length);
  for (const p of phrases) { const np = normalizeArabic(p); if (rest.includes(` ${np} `)) { found.push(AR_CONCEPTS[p]); rest = rest.replace(` ${np} `, ' '); } }
  const dict = new Map(Object.entries(AR_CONCEPTS).filter(([k]) => !k.includes(' ')).map(([k, v]) => [normalizeArabic(k), v]));
  for (const tok of rest.split(/\s+/).filter(Boolean)) {
    for (const s of arabicStems(tok)) if (dict.has(s)) { found.push(dict.get(s)); break; }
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

/** Everything the system should "hear" in a question: original words, Arabic concepts, implied concepts. */
export function understandQuestion(question) {
  const ar = hasArabic(question) ? arabicToConcepts(question) : '';
  const english = String(question || '').replace(/[؀-ۿ]+/g, ' ');
  const implied = expandConcepts(`${english} ${ar}`);
  return { text: `${english} ${ar} ${implied}`.replace(/\s+/g, ' ').trim(), arabicConcepts: ar, impliedConcepts: implied, arabic: Boolean(ar) };
}
