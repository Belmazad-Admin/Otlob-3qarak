// Server-only: finds close buyer ↔ seller matches and turns each new one into a high-priority call task for the team
// (admin "Matches" tab + a HubSpot call task linked to both contacts and the seller's deal). Runs from the daily cron
// (/api/cron/matches), the hourly Azure job, and the "Find matches now" button. Budget is ignored on purpose.
import {inArray,sql} from 'drizzle-orm';
import {getDb} from '@/db';
import {matches,submissions} from '@/db/schema';
import {hubspot} from '../hubspot/client';
import {getWishlist} from '../hubspot/feed';
import {createTeamCallTasks} from '../hubspot/sellerResponse';
import {listOffers} from '../admin/sellers';
import {contactUrl,locationKeys} from '../admin/buyers';
import {label} from '../content';
import {propertyTypes} from '../data';
import {findCandidates,isTestName,type MatchBuyer,type MatchSeller} from './rules';
import {aiCheck} from './aiCheck';

const LOCK_ID=727_002;
const MAX_NEW_PER_RUN=25; // keeps the first run (and any backlog) from flooding the team with tasks
const OPEN_BUYER_STATUSES=['pending','approved'];

export type MatchSnapshot={
 buyer:{name:string;phone:string;ref:string;type:string;locations:string[];sizeMin:number;sizeMax:number;url:string};
 seller:{name:string;phone:string;kind:'offer'|'keep_looking';type:string;locations:string[];size:number;price:number;stage:string;dealUrl:string;url:string};
};
export type RunResult={buyers:number;sellers:number;candidates:number;created:number;skippedByAi:number;skippedTests:number;tasks:number;busy?:boolean};

// "Land · Giza · Sheikh Zayed / Giza · 6th of October" (the deal's property text) → type and location keys.
const typeByLabel=new Map<string,string>(propertyTypes.map(k=>[label(k,'en'),k]));
const placeByLabel=new Map<string,string>(locationKeys.map(k=>[label(k,'en'),k]));
function parseProperty(text:string){
 for(const [name,key] of typeByLabel)if(text.startsWith(name+' · ')){
  const locations=text.slice(name.length+3).split(' / ').map(s=>placeByLabel.get(s.trim())).filter((k):k is string=>!!k);
  return {type:key,locations};
 }
 return null;
}

async function contacts(ids:string[]){
 const out=new Map<string,{name:string;phone:string}>();
 const unique=[...new Set(ids.filter(Boolean))];
 for(let i=0;i<unique.length;i+=100){
  const r=await hubspot<{results:{id:string;properties:{firstname?:string|null;lastname?:string|null;phone?:string|null}}[]}>('/crm/v3/objects/contacts/batch/read',{method:'POST',body:{inputs:unique.slice(i,i+100).map(id=>({id})),properties:['firstname','lastname','phone']}});
  for(const c of r.results)out.set(c.id,{name:[c.properties.firstname,c.properties.lastname].filter(Boolean).join(' ')||'—',phone:c.properties.phone||''});
 }
 return out;
}

async function load(){
 const [w,offers]=await Promise.all([getWishlist({fresh:true}),listOffers()]);
 const open=w.entries.filter(e=>OPEN_BUYER_STATUSES.includes(e.status));
 const buyers:MatchBuyer[]=open.map(e=>({contactId:e.contact.id,ref:e.demand.id,type:e.demand.type,locations:e.demand.locations,sizeMin:e.demand.sizeMin||0,sizeMax:e.demand.sizeMax||0}));
 const byRef=new Map(w.entries.map(e=>[e.demand.id,e.demand]));
 const people=await contacts(buyers.map(b=>b.contactId));
 const realBuyers=buyers.filter(b=>!isTestName(people.get(b.contactId)?.name)),testBuyers=buyers.length-realBuyers.length;
 if(!offers.ready)return {buyers:realBuyers,sellers:[] as MatchSeller[],skippedTests:testBuyers,people,offerInfo:new Map<string,{name:string;phone:string;price:number;stage:string;url:string;sellerUrl:string}>()};
 const closed=new Set(offers.stages.filter(s=>s.closed).map(s=>s.id));
 const live=offers.offers.filter(o=>!o.stageId||!closed.has(o.stageId));
 // Website submissions keep the exact keys the seller chose; prefer them over reading the deal's text.
 const subs=live.length?await getDb().select({dealId:submissions.hubspotDealId,summary:submissions.summaryJson}).from(submissions).where(inArray(submissions.hubspotDealId,live.map(o=>o.id))):[];
 const summaryByDeal=new Map(subs.map(s=>{let v:Record<string,unknown>={};try{v=JSON.parse(s.summary);}catch{}return [s.dealId??'',v];}));
 let testSellers=0;
 const sellers:MatchSeller[]=[],offerInfo=new Map<string,{name:string;phone:string;price:number;stage:string;url:string;sellerUrl:string}>();
 for(const o of live){
  const sum=summaryByDeal.get(o.id),request=o.request?byRef.get(o.request.ref):undefined;
  let type='',locations:string[]=[];
  if(sum&&typeof sum.type==='string'&&typeof sum.location==='string'){type=sum.type;locations=[sum.location];}
  else if(request){type=request.type;locations=request.locations;}
  else{const p=parseProperty(o.property);if(p){type=p.type;locations=p.locations;}}
  if(!type||!locations.length||!o.seller.id)continue;
  if(isTestName(o.seller.name)){testSellers++;continue;}
  sellers.push({dealId:o.id,contactId:o.seller.id,kind:o.kind as 'offer'|'keep_looking',type,locations,size:o.area,linkedBuyerId:o.buyer?.id});
  offerInfo.set(o.id,{name:o.seller.name,phone:o.seller.phone,price:o.price,stage:o.stage??'',url:o.hubspotUrl,sellerUrl:o.seller.url});
 }
 return {buyers:realBuyers,sellers,skippedTests:testBuyers+testSellers,people,offerInfo};
}

const esc=(s:string)=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]!);
const where=(keys:string[])=>keys.map(k=>label(k,'en')).join(' / ');

export async function runMatching():Promise<RunResult>{
 const db=getDb();
 const lock=await db.execute(sql`select pg_try_advisory_lock(${LOCK_ID}) as ok`) as unknown as {ok:boolean}[];
 if(!lock[0]?.ok)return {buyers:0,sellers:0,candidates:0,created:0,skippedByAi:0,skippedTests:0,tasks:0,busy:true};
 try{
  const {buyers,sellers,skippedTests,people,offerInfo}=await load();
  const candidates=findCandidates(buyers,sellers);
  const seen=candidates.length?await db.select({b:matches.buyerContactId,s:matches.sellerDealId}).from(matches).where(inArray(matches.sellerDealId,[...new Set(candidates.map(c=>c.seller.dealId))])):[];
  const known=new Set(seen.map(r=>`${r.b}|${r.s}`));
  const fresh=candidates.filter(c=>!known.has(`${c.buyer.contactId}|${c.seller.dealId}`)).slice(0,MAX_NEW_PER_RUN);
  let created=0,skippedByAi=0,tasks=0;
  for(const c of fresh){
   const verdict=await aiCheck(c.buyer,c.seller);
   const now=Date.now(),b=people.get(c.buyer.contactId)??{name:'—',phone:''},s=offerInfo.get(c.seller.dealId)!;
   const snapshot:MatchSnapshot={
    buyer:{name:b.name,phone:b.phone,ref:c.buyer.ref,type:c.buyer.type,locations:c.buyer.locations,sizeMin:c.buyer.sizeMin,sizeMax:c.buyer.sizeMax,url:contactUrl(c.buyer.contactId)},
    seller:{name:s.name,phone:s.phone,kind:c.seller.kind,type:c.seller.type,locations:c.seller.locations,size:c.seller.size,price:s.price,stage:s.stage,dealUrl:s.url,url:s.sellerUrl}};
   const rejected=verdict&&!verdict.fit&&verdict.confidence!=='low';
   const row={buyerContactId:c.buyer.contactId,buyerRef:c.buyer.ref,sellerDealId:c.seller.dealId,sellerContactId:c.seller.contactId,score:c.score,reasons:c.reasons.join(' · '),
    aiReason:verdict?.reason??null,aiConfidence:verdict?.confidence??null,snapshotJson:JSON.stringify(snapshot),status:rejected?'ai_rejected':'new',createdAt:now,updatedAt:now};
   const inserted=await db.insert(matches).values(row).onConflictDoNothing().returning({id:matches.id});
   if(!inserted.length)continue;
   if(rejected){skippedByAi++;continue;}
   created++;
   try{
    await createTeamCallTasks(`[Website] [Match] Call buyer ${b.name} and seller ${s.name} – ${label(c.buyer.type,'en')} · ${where(c.seller.locations)}`.slice(0,250),
     `<p><strong>Possible match found by the belmazad matcher. Call both.</strong></p>`+
     `<p><strong>Buyer</strong> ${esc(b.name)} ${esc(b.phone)} · request ${esc(c.buyer.ref)}: ${esc(label(c.buyer.type,'en'))} in ${esc(where(c.buyer.locations))}${c.buyer.sizeMin||c.buyer.sizeMax?`, ${c.buyer.sizeMin||c.buyer.sizeMax}–${c.buyer.sizeMax||c.buyer.sizeMin} m²`:''}</p>`+
     `<p><strong>Seller</strong> ${esc(s.name)} ${esc(s.phone)} · ${c.seller.kind==='keep_looking'?'keep looking':'offer'}: ${esc(label(c.seller.type,'en'))} in ${esc(where(c.seller.locations))}${c.seller.size?`, ${c.seller.size} m²`:''}</p>`+
     `<p>Why: ${esc(c.reasons.join(' · '))}${verdict?.reason?`<br>AI check (${verdict.confidence}): ${esc(verdict.reason)}`:''}</p><p>Budget was not compared. Track it in the belmazad admin → Matches.</p>`,
     [c.buyer.contactId,c.seller.contactId],[{to:{id:c.seller.dealId},types:[{associationCategory:'HUBSPOT_DEFINED',associationTypeId:216}]}]);
    await db.update(matches).set({hubspotTask:true}).where(inArray(matches.id,[inserted[0].id]));
    tasks++;
   }catch(error){console.error('match task:',error instanceof Error?error.message:error);}
  }
  return {buyers:buyers.length,sellers:sellers.length,candidates:candidates.length,created,skippedByAi,skippedTests,tasks};
 }finally{await db.execute(sql`select pg_advisory_unlock(${LOCK_ID})`);}
}
