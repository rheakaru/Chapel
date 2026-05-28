// ─── Keyword Extraction Rules ────────────────────────────────────────────────
// Governs how keywords are extracted, filtered, and normalized.

// RULE 1: Contractions to remove entirely
export const CONTRACTIONS = new Set([
  "it's","i'm","didn't","don't","that's","he's","wasn't","there's","you're","i've",
  "can't","she's","they're","doesn't","isn't","couldn't","i'd","i'll","they'd",
  "else's","we're","you'd","you'll","he'd","she'd","would've","could've","should've",
  "won't","wouldn't","shan't","mustn't","haven't","hadn't","weren't","aren't","needn't",
  // Informal unformatted
  "doesnt","cant","didnt","dont","thats","hes","wasnt","theres","youre","ive",
  "shes","theyre","isnt","couldnt","wont","shouldnt","wouldnt","hasnt","hadnt",
  "werent","arent",
]);

// RULE 2: Filler & conversational words
export const FILLER_WORDS = new Set([
  // Hedges & qualifiers
  'actually','exactly','basically','obviously','literally','honestly','genuinely',
  'mostly','somehow','simply','truly','completely','definitely','probably','especially',
  'fully','particularly','generally','incredibly','absolutely','extremely','previously',
  'approximately','approx',
  // Vague evaluatives
  'cool','pretty','interesting','funny','nice','cute','sweet','weird','fine','okay',
  'amazing','great','good','bad','perfect','super','fantastic','entertaining','awesome',
  'bold','vivid','vividly',
  // Generic action/state words
  'liked','feels','seems','makes','comes','looks','says','works','gets','having',
  'seeing','trying','doing','looking','making','building','asked','looked','wanted',
  'seemed','expected','started','tried','missed','wrote','writes','taught','told',
  'showed','found','left','felt','came','went','made','said','got','knew','took',
  'kept','gave','put','set','let',
  // Filler nouns/pronouns
  'stuff','thing','things','others','everyone','someone','nobody','ourselves','myself',
  'himself','herself','themselves','him','her','them','itself',
  // Vague structural words
  'main','part','parts','second','central','middle','inner','similar','complete',
  'specific','general','key','rest','context','concept','section','phase','era',
  'moment','moments','beginning','ending','act','form','forms','line','lines',
  'word','words','bit','bits','lot','lots','kind','sort','type','way','ways',
  'time','place',
  // Informal filler
  'anyway','although','together','instead','towards','down','stop','stay','top',
  'hold','live','wait','watch','fight','pass','ago','until','later','used','figure',
  'figures','sense','reason','care','mind','self','guess','given','thought','think',
  'mean',
]);

// RULE 6: Standalone color words to exclude
export const COLOR_WORDS = new Set([
  'blue','red','green','yellow','brown','black','white','orange','purple','pink','grey','gray',
]);

// RULE 7: Review sentiment adjectives to exclude
export const SENTIMENT_WORDS = new Set([
  'sad','beautiful','exciting','boring','powerful','moving','haunting','vivid','dense',
  'quiet','wild','dark','light','rich','clean','raw','sharp',
]);

// RULE 3: Metadata/tracking slug patterns
export function isMetadataSlug(kw) {
  if (kw.startsWith('nyt')) return true;
  if (/^\d{4}-\d{2}-\d{2}$/.test(kw)) return true;
  if (/^\d{4}-\d{2}/.test(kw)) return true;
  if (kw.includes('staff picks')) return true;
  if (kw.includes('large type')) return true;
  if (kw.includes('reading level')) return true;
  if (kw === 'juvenile works') return true;
  if (kw.includes('fictional works by one author')) return true;
  if (/\d{4}-\d{2}-\d{2}/.test(kw)) return true;
  return false;
}

// RULE 4: Canonical keyword merges
const MERGE_MAP_RAW = {
  'mother': ['mothers','motherhood','mothers and daughters','mothers and sons','mothers and daughters fiction','mothers and sons fiction'],
  'father': ['fathers','fatherhood','dad','dads'],
  'sister': ['sisters','brothers and sisters','sisters fiction'],
  'sibling': ['siblings'],
  'family': ['families','family saga','family problems'],
  'children': ["children's","children's fiction",'kids','kid',"children's books",'juvenile fiction'],
  'girl': ['girls','girlhood'],
  'woman': ['women',"women's fiction",'fiction women'],
  'friendship': ['friends','friend'],
  'relationship': ['relationships','interpersonal relations','man-woman relationships','man-woman relationships fiction','intergenerational relations fiction','triangles interpersonal relations'],
  'coming-of-age': ['coming of age','childhood and youth','adulthood'],
  'romance': ['romantic','contemporary romance','fiction romance contemporary','fiction romance general','fiction romance historical regency','love stories','lovers','dating social customs','dating social customs fiction'],
  'fantasy': ['fantasy fiction','fiction fantasy general','high fantasy'],
  'science fiction': ['fiction science fiction','interplanetary voyages'],
  'mystery': ['mystery and detective stories','fiction mysteries detective stories'],
  'historical fiction': ['fiction historical general'],
  'literary fiction': ['fiction literary'],
  'young adult': ['young adult fiction','ya fiction'],
  'nonfiction': ['non-fiction'],
  'humor': ['humour','humorous stories','dark humor','absurdist humor','fiction humorous'],
  'graphic novel': ['graphic novels','comics','cartoons and comics'],
  'greek mythology': ['greek gods'],
  'death': ['grief'],
  'identity': ['self-perception','self-actualization psychology','self realization'],
  'violence': ['murder','domestic abuse'],
  'magic': ['magic fiction','witches','witches and warlocks','fairies','fairy tales'],
  'orphan': ['orphans','orphans--fiction','abandoned children'],
  'india': ['india fiction','india in fiction','political activists india fiction'],
  'colonialism': ['british influences'],
  'immigration': ['internal migration'],
  'dystopian': ['dystopia'],
  'gothic': ['gothic fiction'],
  // Series merges
  'percy jackson': ['percy','jackson','rick riordan','riordan'],
  'artemis fowl': ['artemis','fowl','eoin colfer'],
  'harry potter': ['harry','potter'],
  'lemony snicket': ['lemony','snicket'],
  'bridgerton': ['julia quinn'],
};

// Build reverse lookup: variant → canonical
const mergeReverse = {};
for (const [canonical, variants] of Object.entries(MERGE_MAP_RAW)) {
  for (const v of variants) {
    mergeReverse[v.toLowerCase()] = canonical;
  }
}

export function canonicalizeKeyword(kw) {
  return mergeReverse[kw] || kw;
}

// RULE 5: Minimum count threshold
export const MIN_COUNT = 2;

// ─── Master filter function ─────────────────────────────────────────────────

// Combined stop words (original list + new rules)
export const STOP_WORDS = new Set([
  'the','a','an','and','but','or','in','on','at','to','for','of','is','it','was','with',
  'that','this','from','by','as','be','not','are','were','has','had','have','been','will',
  'would','could','should','can','do','does','did','just','about','also','very','really',
  'quite','much','some','any','all','each','every','both','few','more','most','other','no',
  'only','into','over','after','before','then','than','so','if','because','while','when',
  'where','how','what','which','who','why','up','out','its','their','there','here','through',
  'my','me','i','you','your','he','she','we','they','them','his','her','our','us','am',
  'been','being','get','got','like','know','think','make','go','see','come','take','want',
  'look','use','find','give','tell','say','one','two','way','many','well','back',
  'even','new','still','now','old','first','last','long','little','own','big',
  'high','different','small','large','next','early','young','important','public',
  'same','able','right','left','need','keep',
  'again','never','always','sometimes','often','once','sure','upon','since','around',
  'without','however','yet','already','perhaps','maybe','rather','almost','enough',
  'ever','done','book','books','read','reading','write','writing','written',
  'whose','whole','whether','else','able',
]);

export function shouldExclude(kw) {
  if (!kw || kw.length < 3) return true;
  if (STOP_WORDS.has(kw)) return true;
  if (CONTRACTIONS.has(kw)) return true;
  if (FILLER_WORDS.has(kw)) return true;
  if (COLOR_WORDS.has(kw)) return true;
  if (SENTIMENT_WORDS.has(kw)) return true;
  if (isMetadataSlug(kw)) return true;
  return false;
}

export function processKeyword(raw) {
  const kw = raw.toLowerCase().trim().replace(/[^a-z0-9\s'-]/g, '');
  if (shouldExclude(kw)) return null;
  return canonicalizeKeyword(kw);
}
