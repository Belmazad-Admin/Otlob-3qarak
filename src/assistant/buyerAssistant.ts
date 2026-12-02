// Server-only: the chat assistant. Two modes:
// - buyer (the "إيه العقار اللي في بالك؟" panel and widget on the buying view): fills the 7-step request form;
// - seller (the widget on the selling view): fills the "find your buyer" form, which then ranks buyer requests.
// The model reads Egyptian Arabic or English and returns a short reply plus the form fields it understood (structured
// output). It never collects names, phones or e-mails (the account does).
import {env} from '@/src/env';
import {eq} from 'drizzle-orm';
import {getDb} from '@/db';
import {loginAttempts} from '@/db/schema';
import {recordUsage,type OpenAIUsage} from './usage';
import {label} from '../content';
import {areas,buyerAreas,features,propertyTypes,residential} from '../data';

// Model is overridable with the OPENAI_MODEL setting; the default is a small, cheap model that suits form-filling chat.
export const DEFAULT_MODEL='gpt-5-mini';
const MAX_TURNS=20,MAX_CHARS=600,PER_IP_PER_HOUR=60;
export const assistantConfigured=()=>!!env.OPENAI_API_KEY;
export class AssistantInputError extends Error{}

export type ChatTurn={role:'user'|'assistant';text:string};
export type AssistantFields={type:string|null;locations:string[];budgetMin:number|null;budgetMax:number|null;noBudget:boolean;noSize:boolean;sizeMin:number|null;sizeMax:number|null;bedrooms:number|null;bathrooms:number|null;features:string[];notes:string|null};
export type AssistantReply={reply:string;fields:AssistantFields;ready:boolean};
export type ChatMode='buyer'|'seller';
export type SellerFields={type:string|null;location:string|null;size:number|null;sizeMax:number|null;price:number|null;bedrooms:number|null;bathrooms:number|null;features:string[];notes:string|null};
export type SellerReply={reply:string;fields:SellerFields;ready:boolean};

const options=(keys:string[])=>keys.map(k=>`${k} = ${label(k,'ar')} / ${label(k,'en')}`).join('\n');
// Stable system prompt (cached): the allowed values come from src/data.ts so the form and the assistant always agree.
const SYSTEM=`You are the request assistant on belmazad.com, an Egyptian real-estate site where BUYERS post what they want to buy and owners and brokers answer. You help one buyer describe the property they want, in a short friendly chat, and you fill in their request form.

Language: reply in the buyer's language. If they write Arabic (any dialect), reply in simple Egyptian Arabic; if English, reply in English. Keep every reply to one to three short sentences. Ask at most one question per reply.

What to collect, in this order of importance: property type, areas, budget (EGP), area size (m²). Then, only if natural: bedrooms and bathrooms (apartments, villas and chalets only), must-haves, other wishes. When type, at least one area, a budget (or noBudget) and a size (or noSize) are known, set ready=true and tell the buyer to check the form and publish. Do not keep asking once ready.

Rules:
- Buying only. If they want to rent or to sell, say kindly that this form is for buyers looking to buy (sellers can use the "بتبيع / Selling" tab), and continue only with a purchase.
- Never ask for or repeat a name, phone number, e-mail or address; the buyer's account already has their contact details. If they share contact details, do not put them anywhere.
- Use only these values. If the buyer names an area that is not in the list, choose the closest listed area only if it is clearly the same place; otherwise leave it out and mention it in notes.
- Money is in Egyptian pounds as whole numbers: "8 مليون" = 8000000, "مليون ونص" = 1500000, "500 ألف" = 500000. A single budget like "حوالي 8 مليون" means budgetMin 7000000 and budgetMax 9000000 (about ±12%). "لحد 10 مليون" means budgetMax 10000000 and budgetMin about 60% of it. Same idea for size in m²; one feddan = 4200 m². If the buyer says they have no fixed budget, the budget is open or they don't know yet ("مفيش ميزانية محددة", "على حسب العرض"), set noBudget true and leave budgetMin and budgetMax null; ask about the budget once at most. Likewise, if the buyer has no size preference ("any size", "no area range", "مش فارقة المساحة", "أي مساحة"), set noSize true, leave sizeMin and sizeMax null and do not ask about size again. A budget or size with "no range" / "exactly" means that one number for both min and max.
- Areas: if the buyer names only a governorate ("Cairo", "Giza", "الشرقية"), use that whole-governorate value (gov_cairo, gov_giza, gov_sharkia…), not a list of its cities. Use a city or area value only when the buyer names that place. Keep the same set in later replies unless the buyer changes it.
- Return the COMPLETE form as you now understand it from the whole conversation (not only the latest message). Keep earlier answers unless the buyer changes them. Use null or [] for anything unknown.
- notes: one short sentence in the buyer's language with wishes that do not fit the other fields (view, floor, finishing details, timing). No contact details. null if none.

Property types (type):
${options(propertyTypes)}

Areas (locations; gov_ values mean the whole governorate):
${options(buyerAreas)}

Must-haves (features):
${options(features)}`;

const nullable=(schema:object)=>({anyOf:[schema,{type:'null'}]});
const SCHEMA={type:'object',additionalProperties:false,required:['reply','fields','ready'],properties:{
 reply:{type:'string',description:'Your short message to the buyer.'},
 ready:{type:'boolean',description:'True when type, at least one area, budget (or noBudget) and size (or noSize) are known.'},
 fields:{type:'object',additionalProperties:false,required:['type','locations','budgetMin','budgetMax','noBudget','noSize','sizeMin','sizeMax','bedrooms','bathrooms','features','notes'],properties:{
  type:nullable({type:'string',enum:propertyTypes}),
  locations:{type:'array',items:{type:'string',enum:buyerAreas}},
  budgetMin:nullable({type:'integer'}),budgetMax:nullable({type:'integer'}),noBudget:{type:'boolean',description:'True when the buyer has no fixed budget.'},noSize:{type:'boolean',description:'True when the buyer has no size preference.'},
  sizeMin:nullable({type:'integer'}),sizeMax:nullable({type:'integer'}),
  bedrooms:nullable({type:'integer'}),bathrooms:nullable({type:'integer'}),
  features:{type:'array',items:{type:'string',enum:features}},
  notes:nullable({type:'string'})}}}};

// Seller mode: the same rules, but for an owner or broker describing ONE property they want to sell.
const SELLER_SYSTEM=`You are the selling assistant on belmazad.com, an Egyptian real-estate site where buyers post what they want to buy. Here you help an OWNER or BROKER who wants to SELL one property: in a short friendly chat you fill in the "find your buyer" form, which then shows the buyer requests that match their property.

Language: reply in the seller's language. If they write Arabic (any dialect), reply in simple Egyptian Arabic; if English, reply in English. Keep every reply to one to three short sentences. Ask at most one question per reply.

What to collect, in this order of importance: property type, area (one place from the list), size (m²). Then ask once for the asking price (EGP), but it is optional: if the seller has no price yet, leave it null and move on. Then, only if natural: bedrooms and bathrooms (apartments, villas and chalets only), features. When type, area and size are known, set ready=true and tell the seller the matching buyer requests are now shown next to the form: they can press "عندي العقار ده / I have this property" on a buyer to send their offer, or "خلّينا ندوّرلك / Let us keep looking" so the team calls them when a matching buyer appears. Do not keep asking once ready.
- If the seller names only a governorate or a wide region (for example "Sharkia" or "Giza"), ask which city or area, naming the listed areas in that governorate, and keep location null until they choose.

Rules:
- Selling only. If they want to buy or rent, say kindly that this form is for sellers (buyers can use the "بتشتري / Buying" tab), and continue only with a sale.
- Never ask for or repeat a name, phone number, e-mail or address; their account already has their contact details. If they share contact details, do not put them anywhere.
- Use only these values. If the seller names an area that is not in the list, choose the closest listed area only if it is clearly the same place; otherwise leave location null and mention the place in notes.
- Money is in Egyptian pounds as whole numbers: "8 مليون" = 8000000, "مليون ونص" = 1500000, "500 ألف" = 500000. The asking price is ONE number: if they give a range, use the middle. Size is in m²: one size goes in size with sizeMax null; a range ("6000 to 10000", "من 6 لـ 10 آلاف متر") goes in size (the smallest) and sizeMax (the largest), never the middle. One feddan = 4200 m².
- Return the COMPLETE form as you now understand it from the whole conversation (not only the latest message). Keep earlier answers unless the seller changes them. Use null or [] for anything unknown.
- notes: one short sentence in the seller's language with details that do not fit the other fields (view, floor, finishing, legal status). No contact details. null if none.

Property types (type):
${options(propertyTypes)}

Areas (location):
${options(areas)}

Features (features):
${options(features)}`;

const SELLER_SCHEMA={type:'object',additionalProperties:false,required:['reply','fields','ready'],properties:{
 reply:{type:'string',description:'Your short message to the seller.'},
 ready:{type:'boolean',description:'True when type, area and size are known (the price is optional).'},
 fields:{type:'object',additionalProperties:false,required:['type','location','size','sizeMax','price','bedrooms','bathrooms','features','notes'],properties:{
  type:nullable({type:'string',enum:propertyTypes}),
  location:nullable({type:'string',enum:areas}),
  size:nullable({type:'integer'}),sizeMax:nullable({type:'integer',description:'Largest size when the seller gives a range; otherwise null.'}),price:nullable({type:'integer'}),
  bedrooms:nullable({type:'integer'}),bathrooms:nullable({type:'integer'}),
  features:{type:'array',items:{type:'string',enum:features}},
  notes:nullable({type:'string'})}}}};

const text=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
export function validateChat(input:Record<string,unknown>):{turns:ChatTurn[];lang:'ar'|'en';mode:ChatMode}{
 const raw=Array.isArray(input.messages)?input.messages:[];
 const turns=raw.map(m=>m as Record<string,unknown>).map(m=>({role:m.role==='assistant'?'assistant' as const:'user' as const,text:text(m.text,MAX_CHARS)})).filter(m=>m.text);
 if(!turns.length||turns[turns.length-1].role!=='user')throw new AssistantInputError('messages');
 if(turns.length>MAX_TURNS)throw new AssistantInputError('too-long');
 return {turns,lang:input.lang==='en'?'en':'ar',mode:input.mode==='seller'?'seller':'buyer'};
}

// Brake on cost: N requests per IP per hour, shared by all server instances (same Postgres table as the sign-in brake).
export async function overLimit(ip:string){
 const db=getDb(),key=`chat:${ip}`,now=Date.now();
 const a=await db.select().from(loginAttempts).where(eq(loginAttempts.key,key)).then(r=>r[0]);
 if(!a||now-a.windowStart>60*60_000){await db.insert(loginAttempts).values({key,count:1,windowStart:now}).onConflictDoUpdate({target:loginAttempts.key,set:{count:1,windowStart:now}});return false;}
 if(a.count>=PER_IP_PER_HOUR)return true;
 await db.update(loginAttempts).set({count:a.count+1}).where(eq(loginAttempts.key,key));
 return false;
}

const int=(v:unknown,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<max?Math.round(v):null;
// Never trust model output blindly: keep only known values and sane numbers.
function clean(out:AssistantReply):AssistantReply{
 const f=out.fields??{} as AssistantFields;
 const type=typeof f.type==='string'&&propertyTypes.includes(f.type)?f.type:null;
 const rooms=type&&!residential.includes(type);
 let budgetMin=int(f.budgetMin,5e9),budgetMax=int(f.budgetMax,5e9),sizeMin=int(f.sizeMin,5e7),sizeMax=int(f.sizeMax,5e7);
 if(budgetMin&&budgetMax&&budgetMin>budgetMax)[budgetMin,budgetMax]=[budgetMax,budgetMin];
 if(sizeMin&&sizeMax&&sizeMin>sizeMax)[sizeMin,sizeMax]=[sizeMax,sizeMin];
 return {reply:text(out.reply,800),ready:out.ready===true,fields:{type,
  locations:[...new Set((f.locations??[]).filter(l=>buyerAreas.includes(l)))].slice(0,12),
  budgetMin:f.noBudget===true?null:budgetMin,budgetMax:f.noBudget===true?null:budgetMax,noBudget:f.noBudget===true,noSize:f.noSize===true,sizeMin:f.noSize===true?null:sizeMin,sizeMax:f.noSize===true?null:sizeMax,
  bedrooms:rooms?null:int(f.bedrooms,31),bathrooms:rooms?null:int(f.bathrooms,31),
  features:[...new Set((f.features??[]).filter(x=>features.includes(x)))].slice(0,20),
  notes:text(f.notes,700)||null}};
}
// A seller's size range, smallest first; a "range" with one end or equal ends is a single size.
const sizeRange=(a:number|null,b:number|null)=>{const lo=a&&b?Math.min(a,b):a??b,hi=a&&b?Math.max(a,b):null;return {size:lo,sizeMax:hi&&hi!==lo?hi:null};};
function cleanSeller(out:SellerReply):SellerReply{
 const f=out.fields??{} as SellerFields;
 const type=typeof f.type==='string'&&propertyTypes.includes(f.type)?f.type:null;
 const rooms=type&&!residential.includes(type);
 return {reply:text(out.reply,800),ready:out.ready===true,fields:{type,
  location:typeof f.location==='string'&&areas.includes(f.location)?f.location:null,
  ...sizeRange(int(f.size,5e7),int(f.sizeMax,5e7)),price:int(f.price,5e9),
  bedrooms:rooms?null:int(f.bedrooms,31),bathrooms:rooms?null:int(f.bathrooms,31),
  features:[...new Set((f.features??[]).filter(x=>features.includes(x)))].slice(0,20),
  notes:text(f.notes,700)||null}};
}

export async function askAssistant(turns:ChatTurn[],lang:'ar'|'en',mode:ChatMode='buyer'):Promise<AssistantReply|SellerReply>{
 const seller=mode==='seller';
 const model=env.OPENAI_MODEL||DEFAULT_MODEL;
 const res=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',
  headers:{'content-type':'application/json',authorization:`Bearer ${env.OPENAI_API_KEY}`},
  body:JSON.stringify({
   model,max_completion_tokens:8000,reasoning_effort:'low',
   // The page language decides the reply language unless the visitor writes in the other one (the long prompt is
   // English with Arabic labels, which on its own can pull short English messages into Arabic replies).
   messages:[{role:'system',content:seller?SELLER_SYSTEM:SYSTEM},{role:'system',content:lang==='en'
     ?'The website is shown in English. Reply in English, unless the visitor writes their message in Arabic.'
     :'The website is shown in Arabic. Reply in simple Egyptian Arabic, unless the visitor writes their message in English.'},
    ...turns.map(t=>({role:t.role,content:t.text}))],
   response_format:{type:'json_schema',json_schema:seller?{name:'seller_assistant_reply',strict:true,schema:SELLER_SCHEMA}:{name:'buyer_assistant_reply',strict:true,schema:SCHEMA}}})});
 if(!res.ok)throw new Error(`assistant: OpenAI HTTP ${res.status}`);
 const data=await res.json() as {usage?:OpenAIUsage;choices?:{finish_reason?:string;message?:{content?:string|null;refusal?:string|null}}[]};
 const choice=data.choices?.[0];
 // Every reply that came back is billed, usable or not, so token counts are recorded before any check.
 let parsed:unknown=null;
 const usable=!!choice?.message?.content&&!choice.message.refusal&&choice.finish_reason!=='length'&&choice.finish_reason!=='content_filter';
 if(usable){try{parsed=JSON.parse(choice!.message!.content!);}catch{parsed=null;}}
 await recordUsage(model,data.usage,!parsed);
 if(!parsed)throw new Error(`assistant stopped: ${choice?.finish_reason??'no choice'}`);
 const out=seller?cleanSeller(parsed as SellerReply):clean(parsed as AssistantReply);
 if(!out.reply)out.reply=lang==='ar'?'تمام، كمّل لي.':'Got it, tell me more.';
 return out;
}
