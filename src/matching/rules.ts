// Close-match rules between a buyer request and a seller's property (admin "Matches"). Budget is ignored on purpose:
// buyers' budgets are often rough. A pair qualifies when the type is the same or in the same category, the place is
// the same, nearby or in the same governorate, and the size is inside the buyer's range or within about 30% of it.
// Pure functions, no I/O, so the scoring is easy to read, test and tune.
import {governorates,TYPE_GROUPS} from '../data';

export type MatchBuyer={contactId:string;ref:string;type:string;locations:string[];sizeMin:number;sizeMax:number};
export type MatchSeller={dealId:string;contactId:string;kind:'offer'|'keep_looking';type:string;locations:string[];size:number;linkedBuyerId?:string};
export type MatchScore={score:number;reasons:string[]};

// Areas a buyer would usually also consider (beyond "same governorate"). Edit freely.
export const NEARBY:string[][]=[
 ['zayed','october','gamalon','hadayekoctober'],
 ['newcairo','capital','madinaty','shorouk','badr','nasrcity','heliopolis'],
 ['dokki','mohandessin','zamalek','haram'],
 ['sahlhasheesh','somabay','makadi'],
];
export const MIN_SCORE=60;

// Test submissions are left out of matching so they never create call tasks. A buyer or seller counts as a test when
// their name contains the word "test", "تجربة"/"تجربه" or "اختبار" on its own (any case): "TEST Ahmed" and "Test1" do,
// "Testa" does not.
const TEST_NAME=/(^|[^\p{L}])(test|تجربة|تجربه|اختبار)(?=[^\p{L}]|$)/iu;
export const isTestName=(name:string|null|undefined)=>!!name&&TEST_NAME.test(name);
const SIZE_TOLERANCE=0.3;

const groupOf=(type:string)=>TYPE_GROUPS.find(([,types])=>(types as readonly string[]).includes(type))?.[0];
const govOf=(loc:string)=>loc.startsWith('gov_')?loc.slice(4):governorates[loc];
const near=(a:string,b:string)=>NEARBY.some(g=>g.includes(a)&&g.includes(b));

function typeScore(b:string,s:string){
 if(b===s)return {pts:40,why:'same property type'};
 if(groupOf(b)&&groupOf(b)===groupOf(s))return {pts:22,why:'similar property type'};
 return null;
}
function placeScore(wanted:string[],offered:string[]){
 let pts=0,why='';
 for(const o of offered)for(const w of wanted){
  const [p,r]=w===o||(o==='gamalon'&&w==='october')?[35,'same area']
   :w.startsWith('gov_')&&govOf(o)===w.slice(4)?[32,'inside the governorate the buyer asked for']
   :near(w,o)?[26,'nearby area']
   :govOf(w)&&govOf(w)===govOf(o)?[18,'same governorate']:[0,''];
  if(p>pts){pts=p;why=r;}
 }
 return pts?{pts,why}:null;
}
function sizeScore(min:number,max:number,size:number){
 if(!size)return {pts:8,why:'seller size not given'};
 if(!min&&!max)return {pts:10,why:'buyer size not given'};
 const lo=min||max,hi=max||min;
 if(size>=lo&&size<=hi)return {pts:25,why:'size inside the buyer’s range'};
 const off=size<lo?(lo-size)/lo:(size-hi)/hi;
 if(off<=SIZE_TOLERANCE)return {pts:Math.round(18-off*20),why:`size within ${Math.max(1,Math.round(off*100))}% of the buyer’s range`};
 return null;
}

export function scorePair(b:MatchBuyer,s:MatchSeller):MatchScore|null{
 if(!b.contactId||b.contactId===s.contactId)return null; // the same person
 if(s.linkedBuyerId&&s.linkedBuyerId===b.contactId)return null; // this offer was already made to this buyer
 const t=typeScore(b.type,s.type);if(!t)return null;
 const p=placeScore(b.locations,s.locations);if(!p)return null;
 const z=sizeScore(b.sizeMin,b.sizeMax,s.size);if(!z)return null;
 const score=t.pts+p.pts+z.pts;
 return score>=MIN_SCORE?{score,reasons:[t.why,p.why,z.why]}:null;
}

/** Every qualifying pair, best first. */
export function findCandidates(buyers:MatchBuyer[],sellers:MatchSeller[]){
 const out:{buyer:MatchBuyer;seller:MatchSeller;score:number;reasons:string[]}[]=[];
 for(const b of buyers)for(const s of sellers){const m=scorePair(b,s);if(m)out.push({buyer:b,seller:s,...m});}
 return out.sort((a,b)=>b.score-a.score);
}
