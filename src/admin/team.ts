// Server-only: supervisor's Team tab — admin accounts and what each one did.
import {asc,eq,and,ne,count} from 'drizzle-orm';
import {getDb} from '@/db';
import {admins} from '@/db/schema';
import {hashPassword,temporaryPassword} from '@/src/auth/password';
import {AdminAuthError,endAllSessions,validEmail,validName,type AdminUser} from './auth';
import {activitySummary} from './activity';

export class TeamError extends Error{} // not-found | self | last-supervisor | role

const WEEK=7*24*60*60_000;
export async function listTeam(){
 const db=getDb();
 const [rows,week]=await Promise.all([db.select().from(admins).orderBy(asc(admins.name)),activitySummary(Date.now()-WEEK)]);
 return rows.map(a=>({id:a.id,name:a.name,email:a.email,role:a.role,disabled:a.disabled,mustChangePassword:a.mustChangePassword,createdBy:a.createdBy,createdAt:a.createdAt,lastLoginAt:a.lastLoginAt,
  week:week.get(a.id)??{total:0,byArea:{},last:0}}));
}

// New admin with a temporary password (shown once to the supervisor; the admin must change it at first sign-in).
export async function createAdmin(input:Record<string,unknown>,by:AdminUser){
 const name=validName(input.name),email=validEmail(input.email),role=input.role==='supervisor'?'supervisor':'admin';
 const db=getDb();
 if(await db.select({id:admins.id}).from(admins).where(eq(admins.email,email)).then(r=>r[0]))throw new AdminAuthError('exists');
 const password=temporaryPassword();
 const admin=await db.insert(admins).values({email,name,role,passwordHash:await hashPassword(password),mustChangePassword:true,createdBy:by.name,createdAt:Date.now()}).returning().then(r=>r[0]);
 return {admin,password};
}

async function get(id:number){const a=await getDb().select().from(admins).where(eq(admins.id,id)).then(r=>r[0]);if(!a)throw new TeamError('not-found');return a;}
async function otherActiveSupervisors(id:number){
 return getDb().select({n:count()}).from(admins).where(and(eq(admins.role,'supervisor'),eq(admins.disabled,false),ne(admins.id,id))).then(r=>r[0]?.n??0);
}

export async function resetAdmin(id:number,by:AdminUser){
 const a=await get(id);if(a.id===by.id)throw new TeamError('self'); // use "Change password" for your own
 const password=temporaryPassword();
 await getDb().update(admins).set({passwordHash:await hashPassword(password),mustChangePassword:true}).where(eq(admins.id,id));
 await endAllSessions(id);
 return {admin:a,password};
}

export async function setAdminDisabled(id:number,disabled:boolean,by:AdminUser){
 const a=await get(id);if(a.id===by.id)throw new TeamError('self');
 if(disabled&&a.role==='supervisor'&&!(await otherActiveSupervisors(id)))throw new TeamError('last-supervisor');
 await getDb().update(admins).set({disabled}).where(eq(admins.id,id));
 if(disabled)await endAllSessions(id);
 return a;
}

export async function setAdminRole(id:number,role:unknown,by:AdminUser){
 if(role!=='admin'&&role!=='supervisor')throw new TeamError('role');
 const a=await get(id);if(a.id===by.id)throw new TeamError('self');
 if(role==='admin'&&a.role==='supervisor'&&!(await otherActiveSupervisors(id)))throw new TeamError('last-supervisor');
 await getDb().update(admins).set({role}).where(eq(admins.id,id));
 return a;
}
