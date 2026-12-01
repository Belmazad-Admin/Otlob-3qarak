// Server-only: team login for /admin with personal accounts (Postgres `admins`, db/schema.ts).
// Each admin signs in with their own e-mail and password; role "supervisor" also gets the Team tab.
// The very first supervisor is created once with the ADMIN_PASSWORD setup key; after that the key does nothing.
// Sessions are random tokens in an HttpOnly cookie, stored hashed, so signing out or disabling an admin works at once.
// Production plan: put an access layer with 2FA in front of /admin as well (see HANDOFF.md).
import {count,eq,lt} from 'drizzle-orm';
import {getDb} from '@/db';
import {admins,adminSessions,adminSettings,loginAttempts,type Admin} from '@/db/schema';
import {env} from '@/src/env';
import {b64,hashPassword,verifyPassword,DUMMY_HASH} from '@/src/auth/password';
import {clientIp} from '@/src/clientIp';
import {egyptianMobile} from '@/src/hubspot/sellerResponse';

const COOKIE='bm_admin',SESSION_MS=12*60*60_000,LOCK_MS=15*60_000;
const sha256=async(s:string)=>b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const text=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';

// What the admin page may know about the signed-in admin (never the hash).
export type AdminUser={id:number;name:string;email:string;role:'admin'|'supervisor';mustChangePassword:boolean};
const publicAdmin=(a:Admin):AdminUser=>({id:a.id,name:a.name,email:a.email,role:a.role,mustChangePassword:a.mustChangePassword});

export class AdminAuthError extends Error{} // invalid | locked | disabled | pending | setup-closed | email | password | name | phone | exists | code | closed

export const databaseReady=()=>!!env.DATABASE_URL;
export const setupKeyReady=()=>!!env.ADMIN_PASSWORD&&env.ADMIN_PASSWORD.length>=12;
export async function setupNeeded(){return (await getDb().select({n:count()}).from(admins).then(r=>r[0]?.n??0))===0;}

export function validEmail(v:unknown){const email=text(v,200).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))throw new AdminAuthError('email');return email;}
export function validPassword(v:unknown){const p=typeof v==='string'?v:'';if(p.length<10||p.length>200)throw new AdminAuthError('password');return p;}
export function validName(v:unknown){const n=text(v,60);if(n.length<2)throw new AdminAuthError('name');return n;}

// ---- brute-force brake (shared Postgres counters), 15 minutes: sign-in 5 failures per e-mail and 20 per IP;
// team-access requests 5 wrong team codes and 5 sign-ups per IP ----
const limit=(key:string)=>key.startsWith('adm-ip:')?20:5;
async function locked(keys:string[]){
 const db=getDb(),now=Date.now();
 for(const key of keys){const a=await db.select().from(loginAttempts).where(eq(loginAttempts.key,key)).then(r=>r[0]);if(a&&a.count>=limit(key)&&now-a.windowStart<LOCK_MS)return true;}
 return false;
}
async function noteFailure(keys:string[]){
 const db=getDb(),now=Date.now();
 for(const key of keys){
  const a=await db.select().from(loginAttempts).where(eq(loginAttempts.key,key)).then(r=>r[0]);
  if(!a)await db.insert(loginAttempts).values({key,count:1,windowStart:now});
  else await db.update(loginAttempts).set(now-a.windowStart>LOCK_MS?{count:1,windowStart:now}:{count:a.count+1}).where(eq(loginAttempts.key,key));
 }
}

// ---- sessions ----
const cookieFor=(token:string,request:Request)=>`${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS/1000}${new URL(request.url).protocol==='https:'?'; Secure':''}`;
export const logoutCookie=`${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;
const tokenOf=(request:Request)=>request.headers.get('cookie')?.split(/;\s*/).find(c=>c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length+1)||'';

async function startSession(adminId:number,request:Request){
 const token=b64(crypto.getRandomValues(new Uint8Array(32))),now=Date.now(),db=getDb();
 await db.insert(adminSessions).values({tokenHash:await sha256(token),adminId,expiresAt:now+SESSION_MS,createdAt:now});
 await db.update(admins).set({lastLoginAt:now}).where(eq(admins.id,adminId));
 await db.delete(adminSessions).where(lt(adminSessions.expiresAt,now)); // housekeeping
 return cookieFor(token,request);
}
export async function endSession(request:Request){const token=tokenOf(request);if(token)await getDb().delete(adminSessions).where(eq(adminSessions.tokenHash,await sha256(token)));}
export async function endAllSessions(adminId:number){await getDb().delete(adminSessions).where(eq(adminSessions.adminId,adminId));}

export async function session(request:Request):Promise<AdminUser|null>{
 if(!databaseReady())return null;
 const token=tokenOf(request);if(!token)return null;
 const row=await getDb().select({admin:admins,expiresAt:adminSessions.expiresAt}).from(adminSessions).innerJoin(admins,eq(admins.id,adminSessions.adminId)).where(eq(adminSessions.tokenHash,await sha256(token))).then(r=>r[0]);
 if(!row||row.expiresAt<Date.now()||row.admin.disabled||row.admin.pending)return null;
 return publicAdmin(row.admin);
}

export async function login(input:Record<string,unknown>,request:Request){
 const email=text(input.email,200).toLowerCase(),password=typeof input.password==='string'?input.password:'';
 const keys=[`adm-ip:${clientIp(request)}`,`adm-email:${email}`];
 if(await locked(keys))throw new AdminAuthError('locked');
 const admin=await getDb().select().from(admins).where(eq(admins.email,email)).then(r=>r[0]);
 const ok=await verifyPassword(password,admin?.passwordHash??DUMMY_HASH);
 if(!admin||!ok){await noteFailure(keys);throw new AdminAuthError('invalid');}
 if(admin.disabled)throw new AdminAuthError('disabled');
 if(admin.pending)throw new AdminAuthError('pending');
 await getDb().delete(loginAttempts).where(eq(loginAttempts.key,keys[1]));
 return {user:publicAdmin(admin),cookie:await startSession(admin.id,request)};
}

// ---- team-access sign-up: anyone with the team code can ask; the account stays pending (no access) until a
// supervisor approves it in the Team tab. Always a normal admin. No code set = sign-up closed. ----
export const TEAM_CODE='team_code';
export async function teamCodeHash(){return getDb().select().from(adminSettings).where(eq(adminSettings.key,TEAM_CODE)).then(r=>r[0]??null);}
export async function registrationOpen(){return !!(await teamCodeHash());}

export async function registerAdmin(input:Record<string,unknown>,request:Request){
 const ip=clientIp(request),codeKey=`adm-code:${ip}`,regKey=`adm-reg:${ip}`;
 if(await locked([codeKey,regKey]))throw new AdminAuthError('locked');
 const stored=await teamCodeHash();if(!stored)throw new AdminAuthError('closed');
 if(!(await verifyPassword(typeof input.code==='string'?input.code.trim():'',stored.value))){await noteFailure([codeKey]);throw new AdminAuthError('code');}
 const name=validName(input.name),email=validEmail(input.email),password=validPassword(input.password);
 const phone=egyptianMobile(text(input.phone,25));if(!phone)throw new AdminAuthError('phone');
 const db=getDb();
 if(await db.select({id:admins.id}).from(admins).where(eq(admins.email,email)).then(r=>r[0]))throw new AdminAuthError('exists');
 await noteFailure([regKey]); // counts sign-ups too: at most 5 per IP in 15 minutes
 return db.insert(admins).values({email,name,phone:'0'+phone,passwordHash:await hashPassword(password),role:'admin',pending:true,createdBy:'sign-up',createdAt:Date.now()}).returning().then(r=>r[0]);
}

// One-time: create the first supervisor with the ADMIN_PASSWORD setup key. Closed as soon as any admin exists.
export async function setupFirstSupervisor(input:Record<string,unknown>,request:Request){
 const keys=[`adm-ip:${clientIp(request)}`];
 if(await locked(keys))throw new AdminAuthError('locked');
 if(!setupKeyReady()||!(await setupNeeded()))throw new AdminAuthError('setup-closed');
 const key=typeof input.key==='string'?input.key:'';
 // Compare hashes so the check takes the same time whatever was typed.
 if(await sha256(key)!==await sha256(env.ADMIN_PASSWORD!)){await noteFailure(keys);throw new AdminAuthError('invalid');}
 const name=validName(input.name),email=validEmail(input.email),password=validPassword(input.password);
 const admin=await getDb().insert(admins).values({email,name,passwordHash:await hashPassword(password),role:'supervisor',createdBy:'setup',createdAt:Date.now()}).returning().then(r=>r[0]);
 return {user:publicAdmin(admin),cookie:await startSession(admin.id,request)};
}

export async function changeOwnPassword(user:AdminUser,input:Record<string,unknown>,request:Request){
 const admin=await getDb().select().from(admins).where(eq(admins.id,user.id)).then(r=>r[0]);
 if(!admin||!(await verifyPassword(typeof input.current==='string'?input.current:'',admin.passwordHash)))throw new AdminAuthError('invalid');
 const password=validPassword(input.password);
 if(password===input.current)throw new AdminAuthError('same');
 await getDb().update(admins).set({passwordHash:await hashPassword(password),mustChangePassword:false}).where(eq(admins.id,admin.id));
 await endAllSessions(admin.id); // signs out other devices
 return startSession(admin.id,request);
}

// Wraps an admin API handler: 401 without a valid session; cross-site writes rejected; an admin still on a temporary
// password must change it first; `supervisor` limits the route to supervisors.
export function adminRoute<A extends unknown[]>(handler:(request:Request,user:AdminUser,...rest:A)=>Promise<Response>,opts:{supervisor?:boolean}={}){
 return async(request:Request,...rest:A)=>{
  const noStore={'cache-control':'no-store'};
  if(request.method!=='GET'){const origin=request.headers.get('origin');if(origin&&new URL(origin).host!==new URL(request.url).host)return Response.json({error:'forbidden'},{status:403,headers:noStore});}
  try{
   const user=await session(request);
   if(!user)return Response.json({error:'unauthorized'},{status:401,headers:noStore});
   if(user.mustChangePassword)return Response.json({error:'change-password'},{status:403,headers:noStore});
   if(opts.supervisor&&user.role!=='supervisor')return Response.json({error:'supervisor-only'},{status:403,headers:noStore});
   const res=await handler(request,user,...rest);res.headers.set('cache-control','no-store');return res;
  }
  catch(error){
   if(error instanceof AdminAuthError)return Response.json({error:error.message},{status:400,headers:noStore});
   console.error('admin:',error instanceof Error?error.message:error);return Response.json({error:'server'},{status:502,headers:noStore});
  }
 };
}
