// Server-only: data and actions for the admin "Matches" tab (close buyer ↔ seller pairs to call; see src/matching).
import {desc,eq,ne} from 'drizzle-orm';
import {getDb} from '@/db';
import {matches} from '@/db/schema';
import type {MatchSnapshot} from '../matching/run';

export const MATCH_STATUSES=['new','called_buyer','called_seller','done','not_fit'] as const;
export type MatchStatus=typeof MATCH_STATUSES[number];
export class MatchError extends Error{}

export async function listMatches(){
 const rows=await getDb().select().from(matches).where(ne(matches.status,'ai_rejected')).orderBy(desc(matches.createdAt)).limit(500);
 return rows.map(r=>{
  let snapshot:MatchSnapshot|null=null;try{snapshot=JSON.parse(r.snapshotJson) as MatchSnapshot;}catch{}
  return {id:r.id,status:r.status as MatchStatus,score:r.score,reasons:r.reasons?r.reasons.split(' · '):[],aiReason:r.aiReason,aiConfidence:r.aiConfidence,
   notes:r.notes,handledBy:r.handledBy,hubspotTask:r.hubspotTask,createdAt:r.createdAt,updatedAt:r.updatedAt,snapshot};
 });
}

export async function updateMatch(id:number,input:{status?:unknown;notes?:unknown},reviewer:string){
 const set:Partial<typeof matches.$inferInsert>={updatedAt:Date.now(),handledBy:reviewer.slice(0,100)};
 if(input.status!==undefined){if(!MATCH_STATUSES.includes(input.status as MatchStatus))throw new MatchError('status');set.status=input.status as MatchStatus;}
 if(input.notes!==undefined){if(typeof input.notes!=='string')throw new MatchError('notes');set.notes=input.notes.slice(0,5000);}
 if(input.status===undefined&&input.notes===undefined)throw new MatchError('empty');
 const r=await getDb().update(matches).set(set).where(eq(matches.id,id)).returning({id:matches.id});
 if(!r.length)throw new MatchError('not-found');
}
