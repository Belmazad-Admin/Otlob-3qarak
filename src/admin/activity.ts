// Server-only: the admin activity log (Postgres `admin_activity`) for the supervisor's Team tab.
// Actions only (approvals, status changes, notes, resets…), never page views. Writing never blocks the action itself.
import {and,desc,eq,gte,lt,sql} from 'drizzle-orm';
import {getDb} from '@/db';
import {adminActivity} from '@/db/schema';
import type {AdminUser} from './auth';

export type Area='session'|'buyers'|'sellers'|'matches'|'accounts'|'team';

export async function logActivity(user:Pick<AdminUser,'id'|'name'>,area:Area,action:string,target='',detail=''){
 try{await getDb().insert(adminActivity).values({adminId:user.id,adminName:user.name,area,action,target:target.slice(0,200),detail:detail.replace(/\s+/g,' ').trim().slice(0,300),createdAt:Date.now()});}
 catch(error){console.error('admin activity:',error instanceof Error?error.message:error);}
}

export type ActivityRow={id:number;adminId:number|null;adminName:string;area:string;action:string;target:string;detail:string;createdAt:number};

// Newest first; optional admin and time window (ms since epoch). Max 500 rows per call.
export async function listActivity(f:{adminId?:number|null;from?:number|null;to?:number|null;limit?:number}):Promise<ActivityRow[]>{
 const where=[f.adminId!=null?eq(adminActivity.adminId,f.adminId):undefined,f.from?gte(adminActivity.createdAt,f.from):undefined,f.to?lt(adminActivity.createdAt,f.to):undefined].filter(Boolean);
 return getDb().select().from(adminActivity).where(where.length?and(...where):undefined).orderBy(desc(adminActivity.createdAt)).limit(Math.min(f.limit??200,500));
}

// Per-admin action counts since `from`, by area, plus their latest action time (sign-ins/outs not counted as work).
export async function activitySummary(from:number){
 const rows=await getDb().select({adminId:adminActivity.adminId,area:adminActivity.area,n:sql<number>`count(*)::int`,last:sql<number>`max(${adminActivity.createdAt})::bigint`})
  .from(adminActivity).where(and(gte(adminActivity.createdAt,from),sql`${adminActivity.area}<>'session'`)).groupBy(adminActivity.adminId,adminActivity.area);
 const out=new Map<number,{total:number;byArea:Record<string,number>;last:number}>();
 for(const r of rows){if(r.adminId==null)continue;const s=out.get(r.adminId)??{total:0,byArea:{},last:0};s.total+=r.n;s.byArea[r.area]=(s.byArea[r.area]??0)+r.n;s.last=Math.max(s.last,Number(r.last));out.set(r.adminId,s);}
 return out;
}
