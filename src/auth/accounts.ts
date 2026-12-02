// Server-only: website accounts for buyers and sellers (Postgres, db/schema.ts).
// Mobile (or e-mail) + password sign-in; the mobile is required, the e-mail optional (December 2026). Sessions are random tokens in an HttpOnly cookie, stored hashed in Postgres so signing out
// or disabling an account takes effect at once. Every request or offer is tied to the signed-in account.
import {and,eq,lt,ne} from 'drizzle-orm';
import {getDb} from '@/db';
import {users,sessions,loginAttempts,submissions,type User} from '@/db/schema';
import {b64,hashPassword,verifyPassword,DUMMY_HASH} from './password';
import {brokerFields,egyptianMobile,InputError} from '../hubspot/sellerResponse';
import {clientIp} from '../clientIp';
import {env} from '../env';

const COOKIE='bm_user',SESSION_MS=30*24*60*60_000;
// 5 failures lock a mobile/e-mail; an IP gets 30, because mobile networks share one IP between many people.
const LOCK_MS=15*60_000,lockAfter=(key:string)=>key.startsWith('ip:')?30:5;
const text=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
const sha256=async(s:string)=>b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));

// What the browser may see about the signed-in account (never the hash or HubSpot IDs).
export type PublicUser={name:string;email:string;phone:string;broker:boolean;company:string};
export const publicUser=(u:User):PublicUser=>({name:u.name,email:u.email??'',phone:'0'+u.phone,broker:u.isBroker,company:u.company});

export function validEmail(v:unknown){
 const email=text(v,200).toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))throw new InputError('email');
 return email;
}
// Optional e-mail: empty means none.
export function optionalEmail(v:unknown){return text(v,200)?validEmail(v):null;}
export function validPassword(v:unknown){
 const password=typeof v==='string'?v:'';
 if(password.length<8||password.length>200)throw new InputError('password');
 return password;
}
// Name, mobile and broker details: shared by sign-up and the "My account" profile form.
export function validProfile(input:Record<string,unknown>){
 const name=text(input.name,100),phone=egyptianMobile(text(input.phone,25));
 if(name.length<2)throw new InputError('name');
 if(!phone)throw new InputError('phone');
 const {broker,company}=brokerFields(input);
 return {name,phone,isBroker:broker,company};
}

// ---- sessions ----
const cookieFor=(token:string,secure:boolean)=>`${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS/1000}${secure?'; Secure':''}`;
export const clearCookie=`${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
const tokenOf=(request:Request)=>request.headers.get('cookie')?.split(/;\s*/).find(c=>c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length+1)||'';

async function startSession(userId:number,request:Request){
 const token=b64(crypto.getRandomValues(new Uint8Array(32))),now=Date.now(),db=getDb();
 await db.insert(sessions).values({tokenHash:await sha256(token),userId,expiresAt:now+SESSION_MS,createdAt:now});
 await db.update(users).set({lastLoginAt:now}).where(eq(users.id,userId));
 await db.delete(sessions).where(lt(sessions.expiresAt,now)); // housekeeping
 return cookieFor(token,new URL(request.url).protocol==='https:');
}

export async function currentUser(request:Request):Promise<User|null>{
 // No database (local demo): there are no accounts, so an old sign-in cookie just means "not signed in".
 const token=tokenOf(request);if(!token||!env.DATABASE_URL)return null;
 const db=getDb();
 const row=await db.select({user:users,expiresAt:sessions.expiresAt}).from(sessions).innerJoin(users,eq(users.id,sessions.userId)).where(eq(sessions.tokenHash,await sha256(token))).then(r=>r[0]);
 if(!row||row.expiresAt<Date.now()||row.user.disabled)return null;
 return row.user;
}

export async function endSession(request:Request){
 const token=tokenOf(request);
 if(token)await getDb().delete(sessions).where(eq(sessions.tokenHash,await sha256(token)));
}
export async function endAllSessions(userId:number){await getDb().delete(sessions).where(eq(sessions.userId,userId));}

// ---- brute-force brake: failed sign-ins per e-mail and per IP in 15 minutes ----
async function locked(keys:string[]){
 const db=getDb(),now=Date.now();
 for(const key of keys){const a=await db.select().from(loginAttempts).where(eq(loginAttempts.key,key)).then(r=>r[0]);if(a&&a.count>=lockAfter(key)&&now-a.windowStart<LOCK_MS)return true;}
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

export class AuthError extends Error{} // 'exists' (e-mail) | 'exists-phone' | 'invalid' | 'locked' | 'disabled'

export async function signUp(input:Record<string,unknown>,request:Request){
 const email=optionalEmail(input.email),password=validPassword(input.password),profile=validProfile(input);
 const db=getDb();
 // One account per mobile number (it is how people sign in), and per e-mail when one is given.
 if(await db.select({id:users.id}).from(users).where(eq(users.phone,profile.phone)).then(r=>r[0]))throw new AuthError('exists-phone');
 if(email&&await db.select({id:users.id}).from(users).where(eq(users.email,email)).then(r=>r[0]))throw new AuthError('exists');
 const user=await db.insert(users).values({email,passwordHash:await hashPassword(password),...profile,createdAt:Date.now()}).returning().then(r=>r[0]);
 return {user,cookie:await startSession(user.id,request)};
}

export async function signIn(input:Record<string,unknown>,request:Request){
 // "login" is a mobile number or an e-mail ("email" is still accepted from older pages).
 const login=text(input.login??input.email,200).toLowerCase(),password=typeof input.password==='string'?input.password:'';
 const mobile=login.includes('@')?null:egyptianMobile(login);
 const keys=[`ip:${clientIp(request)}`,mobile?`mobile:${mobile}`:`email:${login}`];
 if(await locked(keys))throw new AuthError('locked');
 // Accounts made before December 2026 may share a mobile: try each (oldest first).
 const candidates=await getDb().select().from(users).where(mobile?eq(users.phone,mobile):eq(users.email,login)).orderBy(users.id).limit(5);
 let user:User|undefined;
 for(const c of candidates)if(await verifyPassword(password,c.passwordHash)){user=c;break;}
 if(!candidates.length)await verifyPassword(password,DUMMY_HASH); // same time whether or not the account exists
 if(!user){await noteFailure(keys);throw new AuthError('invalid');}
 if(user.disabled)throw new AuthError('disabled');
 await getDb().delete(loginAttempts).where(eq(loginAttempts.key,keys[1]));
 return {user,cookie:await startSession(user.id,request)};
}

export async function updateProfile(user:User,input:Record<string,unknown>){
 const profile=validProfile(input),db=getDb();
 const email=input.email===undefined?user.email:optionalEmail(input.email);
 if(profile.phone!==user.phone&&await db.select({id:users.id}).from(users).where(and(eq(users.phone,profile.phone),ne(users.id,user.id))).then(r=>r[0]))throw new AuthError('exists-phone');
 if(email&&email!==user.email&&await db.select({id:users.id}).from(users).where(and(eq(users.email,email),ne(users.id,user.id))).then(r=>r[0]))throw new AuthError('exists');
 return db.update(users).set({...profile,email}).where(eq(users.id,user.id)).returning().then(r=>r[0]);
}

export async function changePassword(user:User,input:Record<string,unknown>,request:Request){
 if(!(await verifyPassword(typeof input.current==='string'?input.current:'',user.passwordHash)))throw new AuthError('invalid');
 await getDb().update(users).set({passwordHash:await hashPassword(validPassword(input.password))}).where(eq(users.id,user.id));
 await endAllSessions(user.id); // signs out other devices
 return startSession(user.id,request);
}

// ---- submissions ----
export type SubmissionKind='buyer_request'|'offer'|'keep_looking';
export async function recordSubmission(user:User,s:{kind:SubmissionKind;ref:string;contactId?:string|null;dealId?:string|null;summary:Record<string,unknown>}){
 const db=getDb();
 await db.insert(submissions).values({userId:user.id,kind:s.kind,ref:s.ref,hubspotContactId:s.contactId??null,hubspotDealId:s.dealId??null,summaryJson:JSON.stringify(s.summary),createdAt:Date.now()});
 // The account's own HubSpot contact: the buyer contact of their request, or the seller contact of their offer.
 if(s.contactId&&user.hubspotContactId!==s.contactId)await db.update(users).set({hubspotContactId:s.contactId}).where(eq(users.id,user.id));
}

// ---- guests: buyer requests, offers and "keep looking" no longer need an account ----
// Without a session, name, mobile and broker details come from the form (validated like the account's). Brakes: a
// hidden "website" field people never see (bots fill it), and at most 5 guest submissions per IP per hour.
const GUEST_LIMIT=5,GUEST_MS=60*60_000;
async function guestAllowed(request:Request){
 const db=getDb(),key=`guest:${clientIp(request)}`,now=Date.now();
 const a=await db.select().from(loginAttempts).where(eq(loginAttempts.key,key)).then(r=>r[0]);
 if(a&&now-a.windowStart<GUEST_MS&&a.count>=GUEST_LIMIT)return false;
 if(!a)await db.insert(loginAttempts).values({key,count:1,windowStart:now});
 else await db.update(loginAttempts).set(now-a.windowStart>GUEST_MS?{count:1,windowStart:now}:{count:a.count+1}).where(eq(loginAttempts.key,key));
 return true;
}
export type Submitter={user:User|null;name:string;phone:string;broker:boolean;company:string;email?:string};
// Wraps a public submission: the signed-in account when there is one, otherwise a guest. The handler gets the parsed
// body and who is sending (account details always win over the form).
export function submitterRoute(handler:(request:Request,body:Record<string,unknown>,who:Submitter)=>Promise<Response>){
 return async(request:Request)=>{
  if(!sameOrigin(request))return Response.json({status:'forbidden'},{status:403,headers:noStore});
  const body=await request.json().catch(()=>({})) as Record<string,unknown>;
  try{
   const user=await currentUser(request);
   let who:Submitter;
   if(user)who={user,name:user.name,phone:'0'+user.phone,broker:user.isBroker,company:user.company,email:user.email??undefined};
   else{
    if(typeof body.website==='string'&&body.website.trim())return Response.json({status:'invalid',field:'body'},{status:400,headers:noStore}); // bot trap
    who={user:null,name:typeof body.name==='string'?body.name:'',phone:typeof body.phone==='string'?body.phone:'',broker:body.broker===true,company:typeof body.company==='string'?body.company:''};
   }
   const res=await handler(request,body,who);res.headers.set('cache-control','no-store');return res;
  }catch(error){
   if(error instanceof InputError)return Response.json({status:'invalid',field:error.message},{status:400,headers:noStore});
   console.error('submission:',error instanceof Error?error.message:error);return Response.json({status:'error'},{status:502,headers:noStore});
  }
 };
}
// Call after validation, just before sending a guest submission to HubSpot.
// false = this IP already sent 5 guest submissions in the last hour (answer 429 'limited').
export const guestBrake=(request:Request,who:Submitter)=>who.user?Promise.resolve(true):guestAllowed(request);

// ---- route wrapper ----
const noStore={'cache-control':'no-store'};
export const sameOrigin=(request:Request)=>{const origin=request.headers.get('origin');return !origin||new URL(origin).host===new URL(request.url).host;};
// Wraps a signed-in user's API handler: cross-site writes rejected, 401 without a session, never cached.
export function userRoute<A extends unknown[]>(handler:(request:Request,user:User,...rest:A)=>Promise<Response>){
 return async(request:Request,...rest:A)=>{
  if(request.method!=='GET'&&!sameOrigin(request))return Response.json({status:'forbidden'},{status:403,headers:noStore});
  const user=await currentUser(request);
  if(!user)return Response.json({status:'signin'},{status:401,headers:noStore});
  try{const res=await handler(request,user,...rest);res.headers.set('cache-control','no-store');return res;}
  catch(error){
   if(error instanceof InputError)return Response.json({status:'invalid',field:error.message},{status:400,headers:noStore});
   if(error instanceof AuthError)return Response.json({status:error.message},{status:error.message==='locked'?429:400,headers:noStore});
   console.error('account:',error instanceof Error?error.message:error);return Response.json({status:'error'},{status:502,headers:noStore});
  }
 };
}
