// Server-only: a second opinion on a rule-based match. The model sees only what the buyer wants and what the seller
// offers (no names, phones or notes from staff), judges whether it is worth a call, and writes a one-line reason for
// the team. Uses the same OpenAI key, token logging and daily spend cap as the buyer chat (src/assistant/usage.ts).
import {env} from '@/src/env';
import {label} from '../content';
import {DEFAULT_MODEL,assistantConfigured} from '../assistant/buyerAssistant';
import {overBudget,recordUsage,type OpenAIUsage} from '../assistant/usage';
import type {MatchBuyer,MatchSeller} from './rules';

export type AiVerdict={fit:boolean;confidence:'high'|'medium'|'low';reason:string};

const SYSTEM=`You review possible matches on belmazad.com, an Egyptian real-estate site that connects buyers' requests with sellers' properties. For one buyer request and one seller property, decide whether the sales team should call both. Budget is deliberately ignored (buyers' budgets are rough). Judge property type, location (same or nearby area in Egypt) and size. A close match is good enough; it does not need to be exact. Reply in English. reason: one short sentence the team can read before calling, e.g. "Same land type, Sheikh Zayed and October are next to each other, size 12% above the buyer's range."`;
const SCHEMA={type:'object',additionalProperties:false,required:['fit','confidence','reason'],properties:{
 fit:{type:'boolean'},confidence:{type:'string',enum:['high','medium','low']},reason:{type:'string'}}};

const place=(keys:string[])=>keys.map(k=>label(k,'en')).join(' / ')||'not given';
const size=(min:number,max:number)=>!min&&!max?'not given':min===max||!max?`${min} m²`:`${min}–${max} m²`;

/** null when the AI is off (no key) or today's spend cap is reached; the rule match then stands on its own. */
export async function aiCheck(buyer:MatchBuyer,seller:MatchSeller):Promise<AiVerdict|null>{
 if(!assistantConfigured())return null;
 try{if(await overBudget())return null;}catch{return null;}
 const model=env.OPENAI_MODEL||DEFAULT_MODEL;
 const user=`Buyer wants: ${label(buyer.type,'en')} in ${place(buyer.locations)}, size ${size(buyer.sizeMin,buyer.sizeMax)}.\nSeller offers: ${label(seller.type,'en')} in ${place(seller.locations)}, size ${seller.size?`${seller.size} m²`:'not given'}.`;
 try{
  const res=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',
   headers:{'content-type':'application/json',authorization:`Bearer ${env.OPENAI_API_KEY}`},
   body:JSON.stringify({model,max_completion_tokens:2000,reasoning_effort:'low',
    messages:[{role:'system',content:SYSTEM},{role:'user',content:user}],
    response_format:{type:'json_schema',json_schema:{name:'match_check',strict:true,schema:SCHEMA}}})});
  if(!res.ok)return null;
  const data=await res.json() as {usage?:OpenAIUsage;choices?:{finish_reason?:string;message?:{content?:string|null}}[]};
  const content=data.choices?.[0]?.message?.content;
  let out:AiVerdict|null=null;
  try{out=content?JSON.parse(content) as AiVerdict:null;}catch{out=null;}
  await recordUsage(model,data.usage,!out);
  if(!out||typeof out.fit!=='boolean')return null;
  return {fit:out.fit,confidence:['high','medium','low'].includes(out.confidence)?out.confidence:'medium',reason:String(out.reason||'').trim().slice(0,300)};
 }catch(error){console.error('match ai check:',error instanceof Error?error.message:error);return null;}
}
