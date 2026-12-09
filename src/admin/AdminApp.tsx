'use client';
// Team admin: Buyers (wishlist approvals) and Sellers (offers). All data comes from /api/admin/* (HubSpot-backed).
import {useCallback,useEffect,useMemo,useState} from 'react';
import {Check,X,MessageSquare,ExternalLink,LogOut,RefreshCw,Search,MapPin,Phone,LockKeyhole,Eye,RotateCcw,Save,Send,Users,Home,UserRound,KeyRound,Ban,Mail,Sparkles,ArrowLeft,Handshake,PhoneCall,ShieldCheck,UserPlus,UserCog,History} from 'lucide-react';
import {label,requestTitle,requestPlaces} from '../content';
import PropertyIcon from '../PropertyIcon';
import BrandLogo from '../BrandLogo';
import {propertyTypes,catOf,type Demand} from '../data';
import './admin.css';
import ThemeToggle from '../ThemeToggle';
import PasswordInput from '../PasswordInput';
import {scrollBehavior} from '../motion';

type Status='pending'|'approved'|'changes_requested'|'rejected';
type AccountRef={id:number;email:string}|null; // the website account behind a HubSpot contact, if any
type Buyer={contactId:string;ref:string;hubspotUrl:string;name:string;phone:string;email:string;broker:{company:string}|null;fromWebsite:boolean;account:AccountRef;createdAt?:string|null;status:Status;warning:string|null;comment:string;reviewedBy:string;reviewedAt:string;
 original:{type:string;locations:string;budget:string;note:string;userType:string};publicPost:Demand;publicNote:string;automatic:Demand;edited:boolean};
type Stage={id:string;label:string;closed:boolean};
type Offer={id:string;hubspotUrl:string;kind:'offer'|'keep_looking';createdAt?:string|null;stageId?:string|null;stage?:string|null;seller:{id:string;url:string;name:string;phone:string;account:AccountRef};buyer:{id:string;url:string;name:string}|null;
 request:{ref:string;summary:string}|null;property:string;area:number;price:number;details:string;notes:string;brokerCompany:string};
const BrokerBadge=({company}:{company:string})=><span className="badge broker">Broker{company?` · ${company}`:''}</span>;
type Fields={type:string;locations:string[];sizeMin:number|null;sizeMax:number|null;budgetMin:number|null;budgetMax:number|null;features:string[]};

const STATUS:Record<Status,string>={pending:'Pending',approved:'Approved',changes_requested:'Changes requested',rejected:'Rejected'};
const en=(k:string)=>label(k,'en');
const date=(iso?:string|null)=>iso?new Date(iso).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
const egp=(n:number)=>n?`${(n/1e6).toLocaleString('en-US',{maximumFractionDigits:2})}M EGP`:'—';
const fieldsOf=(d:Demand):Fields=>({type:d.type,locations:d.locations,sizeMin:d.sizeMin||null,sizeMax:d.sizeMax||null,budgetMin:d.approx||d.min?d.min||null:null,budgetMax:d.max||null,features:d.features});
async function api<T>(url:string,init?:RequestInit):Promise<T>{
 const res=await fetch(url,{...init,headers:{'content-type':'application/json',...init?.headers},cache:'no-store'});
 const data=await res.json().catch(()=>({}));
 if(!res.ok)throw Object.assign(new Error((data as {error?:string}).error||String(res.status)),{status:res.status});
 return data as T;
}

type Me={id:number;name:string;email:string;role:'admin'|'supervisor';mustChangePassword:boolean};
type SessionInfo={configured:boolean;setup?:boolean;setupKey?:boolean;registration?:boolean;user:Me|null};
const TABS=['matches','buyers','sellers','accounts','ai','team','password'] as const;
type Tab=typeof TABS[number];
// Per-tab browser memory for this visit (survives a refresh, not a new tab): e.g. the buyer request being reviewed.
function useSessionState<T>(key:string,initial:T){
 const [v,setV]=useState<T>(()=>{if(typeof window==='undefined')return initial;try{const raw=sessionStorage.getItem(key);return raw==null?initial:JSON.parse(raw) as T;}catch{return initial;}});
 useEffect(()=>{try{sessionStorage.setItem(key,JSON.stringify(v));}catch{}},[key,v]);
 return [v,setV] as const;
}

export default function AdminApp(){
 const [me,setMe]=useState<SessionInfo|null>(null);
 // Matches (pairs to call) come first: they are the team's highest-priority work.
 const [tab,setTab]=useState<Tab>('matches');
 // The open tab lives in the address (#buyers, #team…), so a refresh or a shared link reopens it.
 useEffect(()=>{const h=window.location.hash.slice(1);if((TABS as readonly string[]).includes(h))setTab(h as Tab);},[]);
 useEffect(()=>{const url=tab==='matches'?window.location.pathname+window.location.search:`#${tab}`;if(`${window.location.pathname}${window.location.search}${window.location.hash}`!==url&&!(tab==='matches'&&!window.location.hash))window.history.replaceState(null,'',url);},[tab]);
 const [newMatches,setNewMatches]=useState(0);const [pendingAdmins,setPendingAdmins]=useState(0);
 const [focusAccount,setFocusAccount]=useState<number|null>(null);
 const openAccount=useCallback((id:number)=>{setFocusAccount(id);setTab('accounts');},[]);
 const check=useCallback(()=>{api<SessionInfo>('/api/admin/session').then(setMe).catch(()=>setMe({configured:false,user:null}));},[]);
 useEffect(()=>{check();document.documentElement.dir='ltr';document.documentElement.lang='en';},[check]);
 const isSupervisor=me?.user?.role==='supervisor'&&!me.user.mustChangePassword;
 useEffect(()=>{if(isSupervisor)api<{team:{pending:boolean}[]}>('/api/admin/team').then(d=>setPendingAdmins(d.team.filter(m=>m.pending).length)).catch(()=>{});},[isSupervisor]);
 if(!me)return <div className="adm-center">Loading…</div>;
 if(!me.user)return me.setup?<Setup keyReady={!!me.setupKey} onDone={check}/>:<Login configured={me.configured} registration={!!me.registration} onDone={check}/>;
 if(me.user.mustChangePassword)return <div className="adm-center"><div className="adm-login-wrap"><LoginSide/><ChangePassword forced me={me.user} onDone={check} onAuthLost={check}/></div></div>;
 const supervisor=me.user.role==='supervisor';
 const tabs:[Tab,string,typeof Users][]=[['matches','Matches',Handshake],['buyers','Buyers',Users],['sellers','Sellers',Home],['accounts','Accounts',UserRound],['ai','AI chat',Sparkles],...(supervisor?[['team','Team',ShieldCheck]] as [Tab,string,typeof Users][]:[])];
 return <div className="adm">
  <header className="adm-top"><span className="adm-brand" role="img" aria-label="belmazad.com team admin"><BrandLogo lang="en"/> <small>team admin</small></span>
   <nav className="adm-tabs" aria-label="Sections">{tabs.map(([k,name,Icon])=><button key={k} aria-pressed={tab===k} className={`${k==='matches'?'adm-tab-matches':''}${tab===k?' on':''}`.trim()} onClick={()=>{if(k==='accounts')setFocusAccount(null);setTab(k);}}><Icon size={16}/>{name}{k==='matches'&&newMatches>0&&<span className="adm-tab-count" aria-label={`${newMatches} new`}>{newMatches}</span>}{k==='team'&&pendingAdmins>0&&<span className="adm-tab-count" aria-label={`${pendingAdmins} waiting for approval`}>{pendingAdmins}</span>}</button>)}</nav>
   <ThemeToggle label="Switch light and dark mode"/><span className="adm-user"><LockKeyhole size={14}/>{me.user.name}{supervisor&&<span className="badge supervisor">Supervisor</span>}<button className="adm-link" aria-pressed={tab==='password'} onClick={()=>setTab('password')}><KeyRound size={15}/>Password</button><button className="adm-link" onClick={()=>api('/api/admin/session',{method:'DELETE'}).then(check)}><LogOut size={15}/>Log out</button></span></header>
  {tab==='matches'?<Matches onAuthLost={check} onCount={setNewMatches}/>:tab==='buyers'?<Buyers onAuthLost={check} openAccount={openAccount}/>:tab==='sellers'?<Sellers onAuthLost={check} openAccount={openAccount}/>:tab==='accounts'?<Accounts key={focusAccount??'all'} focus={focusAccount} onAuthLost={check}/>:tab==='team'&&supervisor?<Team me={me.user} onAuthLost={check} onPending={setPendingAdmins}/>:tab==='password'?<main className="adm-main"><Heading title="Your password" text="Change the password you use to sign in to the team admin."/><ChangePassword me={me.user} onDone={()=>setTab('matches')} onAuthLost={check}/></main>:tab==='ai'?<AiUsage onAuthLost={check}/>:<Matches onAuthLost={check} onCount={setNewMatches}/>}
 </div>;
}

// Blue brand panel beside the form, like the wizard's blue panel on the public page.
const LoginSide=()=><div className="adm-login-side"><span className="adm-brand" role="img" aria-label="belmazad.com"><BrandLogo lang="en"/></span><h2>Buyer requests, seller offers and accounts, in one place.</h2><p lang="ar" dir="rtl">السوق في إيدك.</p></div>;
const statusOf=(err:unknown)=>(err as {status?:number}).status,codeOf=(err:unknown)=>(err as Error).message;

function Login({configured,registration,onDone}:{configured:boolean;registration:boolean;onDone:()=>void}){
 const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [mode,setMode]=useState<'signin'|'request'|'sent'>('signin');
 if(!configured)return <div className="adm-center"><div className="adm-login-wrap"><LoginSide/><div className="adm-login"><h1>Team admin</h1><p>The admin is not set up yet: it needs the database (<code>DATABASE_URL</code>) in the server settings.</p></div></div></div>;
 if(mode==='sent')return <div className="adm-center"><div className="adm-login-wrap"><LoginSide/><div className="adm-login" role="status"><h1>Request sent</h1><p>Your supervisor will check it and approve your account. Once approved, sign in here with your e-mail and the password you chose.</p><button className="adm-btn primary" onClick={()=>setMode('signin')}>Back to sign in</button></div></div></div>;
 if(mode==='request')return <div className="adm-center"><div className="adm-login-wrap"><LoginSide/><RequestAccess onSent={()=>setMode('sent')} onBack={()=>setMode('signin')}/></div></div>;
 return <div className="adm-center"><div className="adm-login-wrap"><LoginSide/><form className="adm-login" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);setBusy(true);setError('');
  try{await api('/api/admin/session',{method:'POST',body:JSON.stringify({email:f.get('email'),password:f.get('password')})});onDone();}
  catch(err){const s=statusOf(err),c=codeOf(err);setError(s===429?'Too many attempts. Wait 15 minutes and try again.':c==='disabled'?'This admin account is switched off. Ask your supervisor.':c==='pending'?'Your account is waiting for supervisor approval. Try again once they have approved it.':s===401?'Wrong e-mail or password.':'Could not sign in. Try again.');}
  finally{setBusy(false);}}}>
  <h1>Team admin</h1><p>Sign in with your own admin account. Everything you do is recorded under your name.</p>
  <label>E-mail<input name="email" type="email" autoComplete="username" required/></label>
  <label>Password<PasswordInput name="password" autoComplete="current-password" required showLabel="Show password" hideLabel="Hide password"/></label>
  {error&&<p className="adm-error" role="alert">{error}</p>}
  <button className="adm-btn primary" disabled={busy}>{busy?'Signing in…':'Sign in'}</button>
  {registration&&<p className="adm-login-alt">New to the team? <button type="button" className="adm-link" onClick={()=>{setError('');setMode('request');}}><UserPlus size={15}/>Request team access</button></p>}</form></div></div>;
}

// Anyone with the team code (set by a supervisor in Team) can ask for a normal admin account; it has no access until
// a supervisor approves it.
function RequestAccess({onSent,onBack}:{onSent:()=>void;onBack:()=>void}){
 const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 return <form className="adm-login" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);setError('');
  if(f.get('password')!==f.get('confirm')){setError('The two passwords are different.');return;}
  setBusy(true);
  try{await api('/api/admin/register',{method:'POST',body:JSON.stringify({code:f.get('code'),name:f.get('name'),email:f.get('email'),phone:f.get('phone'),password:f.get('password')})});onSent();}
  catch(err){const c=codeOf(err);setError(statusOf(err)===429?'Too many attempts. Wait 15 minutes and try again.':c==='code'?'Wrong team code. Ask your supervisor for it.':c==='closed'?'Team sign-up is closed right now. Ask your supervisor.':c==='exists'?'An account with this e-mail already exists. Sign in instead.':c==='email'?'Enter a valid e-mail.':c==='name'?'Enter your name.':c==='phone'?'Enter an Egyptian mobile number, like 01012345678.':c==='password'?'Use at least 10 characters for your password.':'Could not send the request. Try again.');}
  finally{setBusy(false);}}}>
  <h1>Request team access</h1><p>For belmazad team members. Your supervisor approves the account before you can sign in.</p>
  <label>Team code<PasswordInput name="code" autoComplete="off" required showLabel="Show code" hideLabel="Hide code"/></label>
  <label>Your name<input name="name" autoComplete="name" required minLength={2} maxLength={60}/></label>
  <label>Work e-mail<input name="email" type="email" autoComplete="email" required/></label>
  <label>Mobile<input name="phone" type="tel" inputMode="tel" autoComplete="tel" required placeholder="01012345678" dir="ltr"/></label>
  <label>Password (10+ characters)<PasswordInput name="password" autoComplete="new-password" required minLength={10} showLabel="Show password" hideLabel="Hide password"/></label>
  <label>Password again<PasswordInput name="confirm" autoComplete="new-password" required minLength={10} showLabel="Show password" hideLabel="Hide password"/></label>
  {error&&<p className="adm-error" role="alert">{error}</p>}
  <button className="adm-btn primary" disabled={busy}>{busy?'Sending…':'Send request'}</button>
  <button type="button" className="adm-link" onClick={onBack}><ArrowLeft size={15}/>Back to sign in</button></form>;
}

// One-time: no admin exists yet. The person with the setup key (ADMIN_PASSWORD) creates the first supervisor.
function Setup({keyReady,onDone}:{keyReady:boolean;onDone:()=>void}){
 const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 if(!keyReady)return <div className="adm-center"><div className="adm-login-wrap"><LoginSide/><div className="adm-login"><h1>Set up the team admin</h1><p>No admin accounts exist yet. Add an <code>ADMIN_PASSWORD</code> of at least 12 characters to the server settings; it is the one-time key for creating the first supervisor.</p></div></div></div>;
 return <div className="adm-center"><div className="adm-login-wrap"><LoginSide/><form className="adm-login" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);setError('');
  if(f.get('password')!==f.get('confirm')){setError('The two new passwords are different.');return;}
  setBusy(true);
  try{await api('/api/admin/session',{method:'POST',body:JSON.stringify({setup:true,key:f.get('key'),name:f.get('name'),email:f.get('email'),password:f.get('password')})});onDone();}
  catch(err){const c=codeOf(err),s=statusOf(err);setError(s===429?'Too many attempts. Wait 15 minutes and try again.':c==='invalid'?'Wrong setup key.':c==='setup-closed'?'Setup is already done. Sign in instead.':c==='email'?'Enter a valid e-mail.':c==='name'?'Enter your name.':c==='password'?'Use at least 10 characters for your password.':'Could not create the account. Try again.');if(c==='setup-closed')onDone();}
  finally{setBusy(false);}}}>
  <h1>Create the supervisor account</h1><p>First time only. Enter the current team password as the setup key, then choose your own e-mail and password. After this, the team password no longer opens the admin: everyone signs in with their own account, which you add in the Team tab.</p>
  <label>Setup key (current team password)<PasswordInput name="key" autoComplete="off" required showLabel="Show key" hideLabel="Hide key"/></label>
  <label>Your name<input name="name" autoComplete="name" required minLength={2}/></label>
  <label>Your e-mail<input name="email" type="email" autoComplete="username" required/></label>
  <label>New password (10+ characters)<PasswordInput name="password" autoComplete="new-password" required minLength={10} showLabel="Show password" hideLabel="Hide password"/></label>
  <label>New password again<PasswordInput name="confirm" autoComplete="new-password" required minLength={10} showLabel="Show password" hideLabel="Hide password"/></label>
  {error&&<p className="adm-error" role="alert">{error}</p>}
  <button className="adm-btn primary" disabled={busy}>{busy?'Creating…':'Create supervisor account'}</button></form></div></div>;
}

// Change your own password. "forced": first sign-in with a temporary password from a supervisor.
function ChangePassword({me,forced=false,onDone,onAuthLost}:{me:Me;forced?:boolean;onDone:()=>void;onAuthLost:()=>void}){
 const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [done,setDone]=useState(false);
 return <form className={forced?'adm-login':'adm-card adm-login adm-password'} onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);setError('');
  if(f.get('password')!==f.get('confirm')){setError('The two new passwords are different.');return;}
  setBusy(true);
  try{await api('/api/admin/session',{method:'PATCH',body:JSON.stringify({current:f.get('current'),password:f.get('password')})});form.reset();if(forced)onDone();else setDone(true);}
  catch(err){const c=codeOf(err);if(c==='unauthorized'){onAuthLost();return;}setError(c==='invalid'?'Your current password is wrong.':c==='same'?'Choose a password different from the current one.':c==='password'?'Use at least 10 characters.':'Could not change the password. Try again.');}
  finally{setBusy(false);}}}>
  {forced&&<><h1>Choose your password</h1><p>Hi {me.name}. You signed in with a temporary password; choose your own to continue.</p></>}
  {!forced&&<p>Signed in as <strong>{me.email}</strong>. Changing it signs you out on other devices.</p>}
  <label>{forced?'Temporary password':'Current password'}<PasswordInput name="current" autoComplete="current-password" required showLabel="Show password" hideLabel="Hide password"/></label>
  <label>New password (10+ characters)<PasswordInput name="password" autoComplete="new-password" required minLength={10} showLabel="Show password" hideLabel="Hide password"/></label>
  <label>New password again<PasswordInput name="confirm" autoComplete="new-password" required minLength={10} showLabel="Show password" hideLabel="Hide password"/></label>
  {error&&<p className="adm-error" role="alert">{error}</p>}
  {done&&<p className="adm-ok" role="status">Password changed.</p>}
  <button className="adm-btn primary" disabled={busy}>{busy?'Saving…':'Save new password'}</button>
  {forced&&<button type="button" className="adm-link" onClick={()=>api('/api/admin/session',{method:'DELETE'}).then(onAuthLost)}><LogOut size={15}/>Log out</button>}</form>;
}

// Page title for each tab: big display type, as on the public site.
const Heading=({title,text}:{title:string;text:string})=><div className="adm-heading"><h1>{title}</h1><p>{text}</p></div>;
// Phones: the list and the detail stack, so selecting an item scrolls down to it (below the sticky header) and
// "Back to list" returns to the top.
const showDetail=()=>{if(!window.matchMedia('(max-width:900px)').matches)return;setTimeout(()=>{const el=document.querySelector('.adm-detail,.adm-placeholder'),top=document.querySelector('.adm-top')?.getBoundingClientRect().height??0;if(el)window.scrollTo({top:el.getBoundingClientRect().top+window.scrollY-top-12,behavior:scrollBehavior()});},60);};
const BackToList=({onBack}:{onBack:()=>void})=><button className="adm-link adm-back" onClick={()=>{onBack();window.scrollTo({top:0,behavior:scrollBehavior()});}}><ArrowLeft size={15}/>Back to list</button>;

// Website submissions without an account (since December 2026 buyers and sellers may send as guests with name + mobile).
const AccountLink=({account,open,guest=false}:{account:AccountRef;open:(id:number)=>void;guest?:boolean})=>account?<div><dt>Website account</dt><dd><button className="adm-link" onClick={()=>open(account.id)}><UserRound size={13}/>{account.email}</button></dd></div>:guest?<div><dt>Website account</dt><dd><span className="badge">Guest (no account)</span></dd></div>:null;

function Buyers({onAuthLost,openAccount}:{onAuthLost:()=>void;openAccount:(id:number)=>void}){
 const [data,setData]=useState<{buyers:Buyer[];options:{locations:string[];features:string[]}}|null>(null);
 const [error,setError]=useState('');const [filter,setFilter]=useSessionState<Status|'all'>('adm-buyers-filter','pending');const [query,setQuery]=useSessionState('adm-buyers-query','');const [selected,setSelected]=useSessionState<string|null>('adm-buyers-selected',null);
 const load=useCallback(()=>{api<{buyers:Buyer[];options:{locations:string[];features:string[]}}>('/api/admin/buyers').then(d=>{setData(d);setError('');}).catch(e=>{if((e as {status?:number}).status===401)onAuthLost();else setError('Could not load requests from HubSpot.');});},[onAuthLost]);
 useEffect(()=>{load();},[load]);
 const counts=useMemo(()=>{const c:Record<string,number>={all:0};for(const b of data?.buyers??[]){c[b.status]=(c[b.status]??0)+1;c.all++;}return c;},[data]);
 const list=(data?.buyers??[]).filter(b=>(filter==='all'||b.status===filter)&&(!query||`${b.ref} ${b.name} ${b.phone} ${b.original.type} ${b.original.locations} ${en(b.publicPost.type)} ${b.publicPost.locations.map(en).join(' ')}`.toLowerCase().includes(query.toLowerCase())));
 const current=data?.buyers.find(b=>b.contactId===selected)??null;
 return <main className="adm-main">
  <Heading title="Buyer requests" text="Review what buyers sent. Only approved requests appear on the website, without names or numbers."/>
  <div className="adm-bar"><div className="adm-chips">{(['pending','approved','changes_requested','rejected','all'] as const).map(s=><button key={s} aria-pressed={filter===s} className={`chip ${s} ${filter===s?'on':''}`} onClick={()=>setFilter(s)}>{s==='all'?'All':STATUS[s]} <b>{counts[s]??0}</b></button>)}</div>
   <label className="adm-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name, phone, ref, area…" aria-label="Search requests"/></label>
   <button className="adm-btn" onClick={load}><RefreshCw size={15}/>Refresh</button></div>
  {error&&<p className="adm-error" role="alert">{error}</p>}
  <div className="adm-split">
   <ul className="adm-list" aria-label="Buyer requests">{!data?<li className="adm-empty">Loading requests…</li>:!list.length?<li className="adm-empty">No requests here.</li>:list.map(b=><li key={b.contactId}><button className={selected===b.contactId?'on':''} data-cat={catOf(b.publicPost.type)} onClick={()=>{setSelected(b.contactId);showDetail();}}>
    <span className="row1"><strong>{en(b.publicPost.type)} · {b.publicPost.locations.map(en).join(', ')}</strong><span className={`badge ${b.status}`}>{STATUS[b.status]}</span></span>
    <span className="row2">{b.name} · {b.ref} · {date(b.createdAt)}{b.fromWebsite&&(b.account?' · website':' · website guest')}</span>{b.broker&&<span><BrokerBadge company={b.broker.company}/></span>}{b.warning&&<span className="row3">⚠ {b.warning}</span>}</button></li>)}</ul>
   {current?<BuyerDetail key={current.contactId+current.status+current.reviewedAt} b={current} options={data!.options} onChanged={load} onAuthLost={onAuthLost} openAccount={openAccount} onBack={()=>setSelected(null)}/>:<div className="adm-card adm-placeholder"><Eye size={26}/><p>Select a request to review it.</p></div>}
  </div></main>;
}

function BuyerDetail({b,options,onChanged,onAuthLost,openAccount,onBack}:{b:Buyer;options:{locations:string[];features:string[]};onChanged:()=>void;onAuthLost:()=>void;openAccount:(id:number)=>void;onBack:()=>void}){
 const [f,setF]=useState<Fields>(fieldsOf(b.publicPost));const [dirty,setDirty]=useState(false);const [comment,setComment]=useState('');
 const [busy,setBusy]=useState('');const [msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);const [lang,setLang]=useState<'ar'|'en'>('ar');const [locQuery,setLocQuery]=useState('');
 const set=(p:Partial<Fields>)=>{setF(v=>({...v,...p}));setDirty(true);};
 const [note,setNote]=useState(b.publicNote);const [noteDirty,setNoteDirty]=useState(false);
 const preview:Demand={...b.publicPost,note:noteDirty?note.trim():b.publicPost.note,type:f.type,locations:f.locations,features:f.features,sizeMin:f.sizeMin??f.sizeMax??0,sizeMax:f.sizeMax??f.sizeMin??0,
  ...(f.budgetMin!=null||f.budgetMax!=null?{min:f.budgetMin??f.budgetMax??0,max:f.budgetMax??f.budgetMin??0,approx:true}:{})};
 async function act(action:'save'|'approve'|'reject'|'changes',reset=false){
  if((action==='reject'||action==='changes')&&comment.trim().length<3){setMsg({ok:false,text:action==='reject'?'Write the reason for rejecting.':'Write what the buyer should change.'});return;}
  if(!f.locations.length){setMsg({ok:false,text:'Choose at least one location.'});return;}
  setBusy(action);setMsg(null);
  try{await api(`/api/admin/buyers/${b.contactId}`,{method:'POST',body:JSON.stringify({action,comment,publicFields:reset?null:dirty?f:undefined,publicNote:noteDirty?note:undefined})});
   setMsg({ok:true,text:{save:'Saved.',approve:'Approved. The post appears on the website within a minute.',reject:'Rejected. The post is hidden.',changes:'Changes requested. The post is hidden and a call task was created for Khadija.'}[action]});setDirty(false);setNoteDirty(false);onChanged();}
  catch(e){if((e as {status?:number}).status===401)onAuthLost();else setMsg({ok:false,text:'Could not save to HubSpot. Try again.'});}
  finally{setBusy('');}
 }
 const toggle=(arr:string[],k:string)=>arr.includes(k)?arr.filter(x=>x!==k):[...arr,k];
 return <section className="adm-card adm-detail" data-cat={catOf(b.publicPost.type)} aria-label={`Request ${b.ref}`}>
  <BackToList onBack={onBack}/>
  <div className="adm-detail-head"><div><h2>{b.ref}</h2><span className={`badge ${b.status}`}>{STATUS[b.status]}</span>{b.edited&&<span className="badge edited">Edited by team</span>}{b.broker&&<> <BrokerBadge company={b.broker.company}/></>}</div>
   <a className="adm-btn" href={b.hubspotUrl} target="_blank" rel="noreferrer"><ExternalLink size={15}/>Open in HubSpot</a></div>
  {b.warning&&<p className="adm-warn">⚠ {b.warning}. It was excluded automatically; approving will publish it anyway.</p>}
  <h3><LockKeyhole size={15}/>Private (team only)</h3>
  <dl className="adm-private"><div><dt>Buyer</dt><dd>{b.name}</dd></div><div><dt>Mobile</dt><dd>{b.phone?<a href={`tel:${b.phone}`} dir="ltr"><Phone size={13}/>{b.phone}</a>:'—'}</dd></div>{b.email&&<div><dt>E-mail</dt><dd>{b.email}</dd></div>}<AccountLink account={b.account} open={openAccount} guest={b.fromWebsite}/>
   <div><dt>Submitted</dt><dd>{date(b.createdAt)}</dd></div><div><dt>HubSpot type</dt><dd>{b.original.type||'—'}</dd></div><div><dt>HubSpot locations</dt><dd>{b.original.locations||'—'}</dd></div><div><dt>HubSpot budget</dt><dd>{b.original.budget||'—'}</dd></div>{b.original.userType&&<div><dt>User type</dt><dd>{b.original.userType}</dd></div>}
   <div className="wide"><dt>Staff note</dt><dd className="note">{b.original.note||'—'}</dd></div>
   {b.reviewedAt&&<div className="wide"><dt>Last decision</dt><dd>{STATUS[b.status]} by {b.reviewedBy||'—'} · {date(b.reviewedAt)}{b.comment&&<><br/>“{b.comment}”</>}</dd></div>}</dl>

  <h3><Eye size={15}/>Public post (what visitors see)</h3>
  <div className="adm-editor">
   <label>Type<select value={f.type} onChange={e=>set({type:e.target.value})}>{propertyTypes.map(t=><option key={t} value={t}>{en(t)}</option>)}</select></label>
   <div className="adm-field"><span>Locations</span><div className="adm-tags">{f.locations.map(l=><button key={l} onClick={()=>set({locations:f.locations.filter(x=>x!==l)})} aria-label={`Remove ${en(l)}`}><MapPin size={12}/>{en(l)}<X size={12}/></button>)}</div>
    <input value={locQuery} onChange={e=>setLocQuery(e.target.value)} placeholder="Add a location…" aria-label="Add a location"/>
    {locQuery&&<div className="adm-suggest">{options.locations.filter(l=>!f.locations.includes(l)&&`${en(l)} ${label(l,'ar')}`.toLowerCase().includes(locQuery.toLowerCase())).slice(0,8).map(l=><button key={l} onClick={()=>{set({locations:[...f.locations,l]});setLocQuery('');}}>{en(l)}</button>)}</div>}</div>
   <div className="pair"><label>Area min (m²)<input type="number" min="0" value={f.sizeMin??''} onChange={e=>set({sizeMin:e.target.value===''?null:Number(e.target.value)})}/></label><label>Area max (m²)<input type="number" min="0" value={f.sizeMax??''} onChange={e=>set({sizeMax:e.target.value===''?null:Number(e.target.value)})}/></label></div>
   <div className="pair"><label>Budget min (EGP)<input type="number" min="0" step="100000" value={f.budgetMin??''} onChange={e=>set({budgetMin:e.target.value===''?null:Number(e.target.value)})}/></label><label>Budget max (EGP)<input type="number" min="0" step="100000" value={f.budgetMax??''} onChange={e=>set({budgetMax:e.target.value===''?null:Number(e.target.value)})}/></label></div>
   {b.publicPost.band&&<p className="adm-hint">HubSpot budget range: {en(b.publicPost.band)}. Leave the budget empty to show the range.</p>}
   <div className="adm-field"><span>Requirements</span><div className="adm-toggles">{options.features.map(k=><button key={k} aria-pressed={f.features.includes(k)} className={f.features.includes(k)?'on':''} onClick={()=>set({features:toggle(f.features,k)})}>{en(k)}</button>)}</div></div>
   <label className="adm-field-note">Description <small>(the buyer’s own words, shown on the post; phone numbers, e-mails and links are removed automatically)</small><textarea rows={4} maxLength={700} value={note} onChange={e=>{setNote(e.target.value);setNoteDirty(true);}} placeholder="No description"/></label>
   {b.edited&&<button className="adm-link" onClick={()=>act('save',true)} disabled={!!busy}><RotateCcw size={14}/>Reset to automatic values</button>}
  </div>
  <div className="adm-preview"><div className="adm-preview-head"><span>Preview</span><button className="adm-link" onClick={()=>setLang(lang==='ar'?'en':'ar')}>{lang==='ar'?'English':'العربية'}</button></div><PublicCard d={preview} lang={lang}/></div>

  <h3><MessageSquare size={15}/>Decision</h3>
  <label className="adm-comment">Comment <small>(required to reject or request changes; never shown publicly)</small><textarea rows={2} value={comment} onChange={e=>setComment(e.target.value)} maxLength={2000}/></label>
  {msg&&<p className={msg.ok?'adm-ok':'adm-error'} role={msg.ok?'status':'alert'}>{msg.text}</p>}
  <div className="adm-actions adm-sticky">
   <button className="adm-btn approve" disabled={!!busy} onClick={()=>act('approve')}><Check size={16}/>{busy==='approve'?'Approving…':'Approve and publish'}</button>
   <button className="adm-btn" disabled={!!busy} onClick={()=>act('changes')}><MessageSquare size={16}/>{busy==='changes'?'Sending…':'Request changes'}</button>
   <button className="adm-btn reject" disabled={!!busy} onClick={()=>act('reject')}><X size={16}/>{busy==='reject'?'Rejecting…':'Reject'}</button>
   {(dirty||noteDirty)&&<button className="adm-btn" disabled={!!busy} onClick={()=>act('save')}><Save size={16}/>{busy==='save'?'Saving…':'Save edits only'}</button>}
  </div></section>;
}

// Mirrors the public request card markup and styles, so the preview matches the website.
function PublicCard({d,lang}:{d:Demand;lang:'ar'|'en'}){
 const l=(k:string)=>label(k,lang),num=(n:number)=>new Intl.NumberFormat(lang==='ar'?'ar-EG':'en-EG').format(n),m=(n:number)=>num(n/1e6);
 const t=lang==='ar'?{wanted:'مطلوب للشراء',size:'المساحة',budget:'الميزانية',sqm:'م²',million:'مليون جنيه',ns:'غير محدد',around:'حوالي',upTo:'حتى',above:'أكثر من',open:'مفتوحة',range:'نطاق'}:{wanted:'Wanted to buy',size:'Area',budget:'Budget',sqm:'m²',million:'M EGP',ns:'Not specified',around:'Around',upTo:'Up to',above:'Above',open:'Open',range:'Range'};
 const size=!d.sizeMin?t.ns:d.sizeMin===d.sizeMax?num(d.sizeMin):`${num(d.sizeMin)}–${num(d.sizeMax)}`;
 const budget=d.approx?(d.min===d.max?`${t.around} ${m(d.min)}`:`${m(d.min)}–${m(d.max)}`):d.band==='band_open'?t.open:!d.max?`${t.above} ${m(d.min)}`:!d.min&&d.band?`${t.upTo} ${m(d.max)}`:d.min===d.max?m(d.min):`${m(d.min)}–${m(d.max)}`;
 return <article className="demand-card" dir={lang==='ar'?'rtl':'ltr'} lang={lang}><div className="post-head"><PropertyIcon type={d.type} size={48} className="post-icon"/><div><span className="wanted">{t.wanted}</span><h3>{requestTitle(d,lang)}</h3><p className="post-places">{requestPlaces(d.locations,lang)}</p><span className="post-when"><bdi>{d.id}</bdi></span></div></div>
  {d.note&&<p className="post-note full" dir="auto">{d.note}</p>}
  <div className="post-stats"><div><span>{t.size}</span>{d.sizeMin?<strong dir="ltr">{size} <small>{t.sqm}</small></strong>:<span className="value-missing">{t.ns}</span>}</div><div><span>{t.budget}</span>{d.band==='band_open'?<span className="value-missing">{t.open}</span>:<strong>{budget} <small>{t.million}</small></strong>}{d.approx&&d.band&&<small className="budget-band">{t.range}: {l(d.band)}</small>}</div></div>
  {!!d.features.length&&<div className="chips">{d.features.map(x=><span key={x}>{l(x)}</span>)}</div>}</article>;
}

function Sellers({onAuthLost,openAccount}:{onAuthLost:()=>void;openAccount:(id:number)=>void}){
 const [data,setData]=useState<{ready:boolean;stages:Stage[];offers:Offer[]}|null>(null);const [error,setError]=useState('');
 const [stage,setStage]=useSessionState<string>('adm-sellers-stage','all');const [kind,setKind]=useSessionState<'all'|'offer'|'keep_looking'>('adm-sellers-kind','all');const [selected,setSelected]=useSessionState<string|null>('adm-sellers-selected',null);
 const load=useCallback(()=>{api<{ready:boolean;stages:Stage[];offers:Offer[]}>('/api/admin/sellers').then(d=>{setData(d);setError('');}).catch(e=>{if((e as {status?:number}).status===401)onAuthLost();else setError('Could not load offers from HubSpot.');});},[onAuthLost]);
 useEffect(()=>{load();},[load]);
 if(data&&!data.ready)return <main className="adm-main"><div className="adm-card adm-placeholder"><p>The <strong>Website seller offers</strong> pipeline doesn’t exist in HubSpot yet. Once the HubSpot key has the extra permissions, run <code>node scripts/hubspot-setup.mjs</code>.</p></div></main>;
 const list=(data?.offers??[]).filter(o=>(stage==='all'||o.stageId===stage)&&(kind==='all'||o.kind===kind));
 const current=data?.offers.find(o=>o.id===selected)??null;
 return <main className="adm-main">
  <Heading title="Seller offers" text="Offers on buyer requests and “keep looking” requests, with their stage in HubSpot."/>
  <div className="adm-bar"><div className="adm-chips"><button className={`chip ${stage==='all'?'on':''}`} aria-pressed={stage==='all'} onClick={()=>setStage('all')}>All <b>{data?.offers.length??0}</b></button>{data?.stages.map(s=><button key={s.id} aria-pressed={stage===s.id} className={`chip ${stage===s.id?'on':''}`} onClick={()=>setStage(s.id)}>{s.label} <b>{data.offers.filter(o=>o.stageId===s.id).length}</b></button>)}</div>
   <select className="adm-select" value={kind} onChange={e=>setKind(e.target.value as typeof kind)} aria-label="Offer type"><option value="all">All types</option><option value="offer">Offers on requests</option><option value="keep_looking">Keep looking</option></select>
   <button className="adm-btn" onClick={load}><RefreshCw size={15}/>Refresh</button></div>
  {error&&<p className="adm-error" role="alert">{error}</p>}
  <div className="adm-split adm-split-table">
   <div className="adm-table-wrap"><table className="adm-table"><thead><tr><th>Submitted</th><th>Buyer request</th><th>Seller / property</th><th>Price</th><th>Status</th></tr></thead>
    <tbody>{!data?<tr><td colSpan={5} className="adm-empty">Loading offers…</td></tr>:!list.length?<tr><td colSpan={5} className="adm-empty">No offers here yet.</td></tr>:list.map(o=><tr key={o.id} className={selected===o.id?'on':''} onClick={()=>{setSelected(o.id);showDetail();}} tabIndex={0} onKeyDown={e=>{if(e.key==='Enter'){setSelected(o.id);showDetail();}}}>
     <td>{date(o.createdAt)}</td><td>{o.kind==='keep_looking'?<em>Keep looking (no request)</em>:<>{o.request?.ref}<br/><small>{o.request?.summary}</small></>}</td>
     <td>{o.seller.name}{o.brokerCompany&&<> <BrokerBadge company={o.brokerCompany}/></>}<br/><small>{o.property}{o.area?` · ${o.area.toLocaleString('en-US')} m²`:''}</small></td><td>{egp(o.price)}</td><td><span className="badge stage">{o.stage}</span></td></tr>)}</tbody></table></div>
   {current?<OfferDetail key={current.id+current.stageId+current.notes} o={current} stages={data!.stages} onChanged={load} onAuthLost={onAuthLost} openAccount={openAccount} onBack={()=>setSelected(null)}/>:<div className="adm-card adm-placeholder"><Eye size={26}/><p>Select an offer to follow up.</p></div>}
  </div></main>;
}

function OfferDetail({o,stages,onChanged,onAuthLost,openAccount,onBack}:{o:Offer;stages:Stage[];onChanged:()=>void;onAuthLost:()=>void;openAccount:(id:number)=>void;onBack:()=>void}){
 const [notes,setNotes]=useState(o.notes);const [task,setTask]=useState('');const [busy,setBusy]=useState('');const [msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 async function run(kind:string,fn:()=>Promise<unknown>,ok:string){setBusy(kind);setMsg(null);try{await fn();setMsg({ok:true,text:ok});onChanged();}catch(e){if((e as {status?:number}).status===401)onAuthLost();else setMsg({ok:false,text:'Could not save to HubSpot. Try again.'});}finally{setBusy('');}}
 return <section className="adm-card adm-detail" aria-label="Offer">
  <BackToList onBack={onBack}/>
  <div className="adm-detail-head"><div><h2>{o.kind==='keep_looking'?'Keep looking':`Offer on ${o.request?.ref}`}</h2><span className="badge stage">{o.stage}</span>{o.brokerCompany&&<> <BrokerBadge company={o.brokerCompany}/></>}</div><a className="adm-btn" href={o.hubspotUrl} target="_blank" rel="noreferrer"><ExternalLink size={15}/>Open deal in HubSpot</a></div>
  <dl className="adm-private">
   <div><dt>Seller</dt><dd>{o.seller.name}{o.seller.url&&<> · <a href={o.seller.url} target="_blank" rel="noreferrer">HubSpot contact <ExternalLink size={12}/></a></>}</dd></div>
   <div><dt>Mobile</dt><dd>{o.seller.phone?<a href={`tel:${o.seller.phone}`} dir="ltr"><Phone size={13}/>{o.seller.phone}</a>:'—'}</dd></div>
   <AccountLink account={o.seller.account} open={openAccount} guest/>
   {o.buyer&&<div><dt>Buyer</dt><dd>{o.buyer.name} · <a href={o.buyer.url} target="_blank" rel="noreferrer">HubSpot contact <ExternalLink size={12}/></a></dd></div>}
   {o.request&&<div><dt>Buyer request</dt><dd>{o.request.ref} · {o.request.summary}</dd></div>}
   <div><dt>Property</dt><dd>{o.property}{o.area?` · ${o.area.toLocaleString('en-US')} m²`:''}</dd></div><div><dt>Asking price</dt><dd>{o.price?`${o.price.toLocaleString('en-US')} EGP`:'—'}</dd></div>
   <div><dt>Submitted</dt><dd>{date(o.createdAt)}</dd></div>
   <div className="wide"><dt>Seller’s details</dt><dd className="note">{o.details||'—'}</dd></div></dl>
  <label className="adm-comment">Status<select value={o.stageId??''} disabled={!!busy} onChange={e=>run('stage',()=>api(`/api/admin/sellers/${o.id}`,{method:'PATCH',body:JSON.stringify({stageId:e.target.value})}),'Status updated.')}>{stages.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
  <label className="adm-comment">Team notes<textarea rows={3} value={notes} onChange={e=>setNotes(e.target.value)} maxLength={5000}/></label>
  <div className="adm-actions"><button className="adm-btn" disabled={!!busy||notes===o.notes} onClick={()=>run('notes',()=>api(`/api/admin/sellers/${o.id}`,{method:'PATCH',body:JSON.stringify({notes})}),'Notes saved.')}><Save size={16}/>{busy==='notes'?'Saving…':'Save notes'}</button></div>
  <label className="adm-comment">Follow-up task for Khadija<textarea rows={2} value={task} onChange={e=>setTask(e.target.value)} placeholder="Call the seller to arrange a viewing" maxLength={2000}/></label>
  <div className="adm-actions"><button className="adm-btn primary" disabled={!!busy||task.trim().length<3} onClick={()=>run('task',()=>api(`/api/admin/sellers/${o.id}`,{method:'POST',body:JSON.stringify({note:task})}).then(()=>setTask('')),'Follow-up task created in HubSpot.')}><Send size={16}/>{busy==='task'?'Creating…':'Create follow-up task'}</button></div>
  {msg&&<p className={msg.ok?'adm-ok':'adm-error'} role={msg.ok?'status':'alert'}>{msg.text}</p>}
 </section>;
}

// ---- Accounts: every buyer/seller website account, with all its requests and offers ----
type Account={id:number;name:string;email:string;phone:string;broker:boolean;company:string;disabled:boolean;createdAt:number;lastLoginAt:number|null;hubspotUrl:string;requests:number;offers:number};
type Tracked={id:number;kind:'buyer_request'|'offer'|'keep_looking';ref:string;createdAt:number;summary:Record<string,unknown>;status:string;stageLabel:string;contactUrl:string;dealUrl:string};
const KIND:Record<Tracked['kind'],string>={buyer_request:'Buyer request',offer:'Offer',keep_looking:'Keep looking'};
const REQUEST_STATUS:Record<string,string>={...STATUS,replaced:'Replaced by a newer request',unknown:'Status unavailable'};
const ms=(n:number|null)=>n?date(new Date(n).toISOString()):'—';
const plural=(n:number,word:string)=>`${n} ${word}${n===1?'':'s'}`;

function Accounts({focus,onAuthLost}:{focus:number|null;onAuthLost:()=>void}){
 const [accounts,setAccounts]=useState<Account[]|null>(null);const [error,setError]=useState('');
 const [filter,setFilter]=useSessionState<'all'|'brokers'|'requests'|'offers'|'disabled'>('adm-accounts-filter','all');const [query,setQuery]=useSessionState('adm-accounts-query','');const [selected,setSelected]=useSessionState<number|null>('adm-accounts-selected',focus);
 // "Open account" from a request or offer shows that account, with the filters cleared so it is also in the list.
 useEffect(()=>{if(focus!=null){setSelected(focus);setFilter('all');setQuery('');}},[focus,setSelected,setFilter,setQuery]);
 const load=useCallback(()=>{api<{accounts:Account[]}>('/api/admin/accounts').then(d=>{setAccounts(d.accounts);setError('');}).catch(e=>{if((e as {status?:number}).status===401)onAuthLost();else setError('Could not load accounts.');});},[onAuthLost]);
 useEffect(()=>{load();},[load]);
 const match:Record<typeof filter,(a:Account)=>boolean>={all:()=>true,brokers:a=>a.broker,requests:a=>a.requests>0,offers:a=>a.offers>0,disabled:a=>a.disabled};
 const q=query.toLowerCase();
 const list=(accounts??[]).filter(a=>match[filter](a)&&(!q||`${a.name} ${a.email} ${a.phone} ${a.company}`.toLowerCase().includes(q)));
 const current=accounts?.find(a=>a.id===selected)??null;
 return <main className="adm-main">
  <Heading title="Website accounts" text="Every buyer and seller account, and everything it sent."/>
  <div className="adm-bar"><div className="adm-chips">{([['all','All'],['brokers','Brokers'],['requests','With requests'],['offers','With offers'],['disabled','Disabled']] as const).map(([k,name])=><button key={k} aria-pressed={filter===k} className={`chip ${filter===k?'on':''}`} onClick={()=>setFilter(k)}>{name} <b>{(accounts??[]).filter(match[k]).length}</b></button>)}</div>
   <label className="adm-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name, e-mail, phone, company…" aria-label="Search accounts"/></label>
   <button className="adm-btn" onClick={load}><RefreshCw size={15}/>Refresh</button></div>
  {error&&<p className="adm-error" role="alert">{error}</p>}
  <div className="adm-split">
   <ul className="adm-list" aria-label="Accounts">{!accounts?<li className="adm-empty">Loading accounts…</li>:!list.length?<li className="adm-empty">No accounts here yet.</li>:list.map(a=><li key={a.id}><button className={selected===a.id?'on':''} onClick={()=>{setSelected(a.id);showDetail();}}>
    <span className="row1"><strong>{a.name}</strong>{a.disabled&&<span className="badge rejected">Disabled</span>}</span>
    <span className="row2">{a.email?<>{a.email} · </>:null}<bdi dir="ltr">{a.phone}</bdi></span>
    <span className="row2">{plural(a.requests,'request')} · {plural(a.offers,'offer')} · joined {ms(a.createdAt)}</span>{a.broker&&<span><BrokerBadge company={a.company}/></span>}</button></li>)}</ul>
   {current?<AccountDetail key={current.id+String(current.disabled)} a={current} onChanged={load} onAuthLost={onAuthLost} onBack={()=>setSelected(null)}/>:<div className="adm-card adm-placeholder"><Eye size={26}/><p>Select an account to see everything it sent.</p></div>}
  </div></main>;
}

function AccountDetail({a,onChanged,onAuthLost,onBack}:{a:Account;onChanged:()=>void;onAuthLost:()=>void;onBack:()=>void}){
 const [items,setItems]=useState<Tracked[]|null>(null);const [busy,setBusy]=useState('');const [msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);const [temp,setTemp]=useState('');
 useEffect(()=>{api<{items:Tracked[]}>(`/api/admin/accounts/${a.id}`).then(d=>setItems(d.items)).catch(e=>{if((e as {status?:number}).status===401)onAuthLost();else setMsg({ok:false,text:'Could not load this account’s activity.'});});},[a.id,onAuthLost]);
 async function act(action:'reset'|'disable'|'enable'){
  if(action==='reset'&&!confirm(`Reset the password for ${a.email||a.phone}? They will be signed out everywhere.`))return;
  if(action==='disable'&&!confirm(`Disable ${a.email||a.phone}? They will be signed out and cannot sign in until the account is enabled again.`))return;
  setBusy(action);setMsg(null);setTemp('');
  try{const r=await api<{password?:string}>(`/api/admin/accounts/${a.id}`,{method:'POST',body:JSON.stringify({action})});
   if(r.password){setTemp(r.password);setMsg({ok:true,text:'Password reset. Give this temporary password to the user (it is shown only once); they can change it in “My account”.'});}
   else{setMsg({ok:true,text:action==='disable'?'Account disabled.':'Account enabled.'});onChanged();}}
  catch(e){if((e as {status?:number}).status===401)onAuthLost();else setMsg({ok:false,text:'Could not update the account. Try again.'});}
  finally{setBusy('');}
 }
 const describe=(i:Tracked)=>{const s=i.summary as {type?:string;locations?:string[];location?:string;sizeMin?:number;sizeMax?:number;budgetMin?:number;budgetMax?:number;size?:number;price?:number;details?:string;notes?:string;requestId?:string};
  const area=(n?:number)=>n?`${n.toLocaleString('en-US')} m²`:'',price=(n?:number)=>n?`${n.toLocaleString('en-US')} EGP`:'';
  if(i.kind==='buyer_request')return {title:`${en(s.type??'other')} · ${(s.locations??[]).map(en).join(', ')}`,facts:[s.sizeMin?`${s.sizeMin.toLocaleString('en-US')}–${area(s.sizeMax)}`:'',s.budgetMax?`${egp(s.budgetMin??0)} – ${egp(s.budgetMax)}`:''],note:s.notes};
  if(i.kind==='offer')return {title:`Offer on ${s.requestId??i.ref}`,facts:[area(s.size),price(s.price)],note:s.details};
  return {title:`Keep looking · ${en(s.type??'other')} · ${en(s.location??'')}`,facts:[s.sizeMax&&s.size?`${s.size.toLocaleString('en-US')}–${area(s.sizeMax)}`:area(s.size),price(s.price)],note:s.details};};
 return <section className="adm-card adm-detail" aria-label={`Account ${a.email||a.phone}`}>
  <BackToList onBack={onBack}/>
  <div className="adm-detail-head"><div><h2>{a.name}</h2>{a.disabled&&<span className="badge rejected">Disabled</span>}{a.broker&&<> <BrokerBadge company={a.company}/></>}</div>
   {a.hubspotUrl&&<a className="adm-btn" href={a.hubspotUrl} target="_blank" rel="noreferrer"><ExternalLink size={15}/>Open in HubSpot</a>}</div>
  <h3><LockKeyhole size={15}/>Account (team only)</h3>
  <dl className="adm-private"><div><dt>E-mail</dt><dd>{a.email?<a href={`mailto:${a.email}`}><Mail size={13}/>{a.email}</a>:'—'}</dd></div><div><dt>Mobile</dt><dd><a href={`tel:${a.phone}`} dir="ltr"><Phone size={13}/>{a.phone}</a></dd></div>
   <div><dt>Joined</dt><dd>{ms(a.createdAt)}</dd></div><div><dt>Last sign-in</dt><dd>{ms(a.lastLoginAt)}</dd></div>
   <div><dt>Broker</dt><dd>{a.broker?`Yes · ${a.company}`:'No'}</dd></div><div><dt>Sent</dt><dd>{plural(a.requests,'buyer request')} · {plural(a.offers,'offer')}</dd></div></dl>
  <h3><Eye size={15}/>Everything this account sent</h3>
  {!items?<p className="adm-empty">Loading…</p>:!items.length?<p className="adm-empty">Nothing sent yet.</p>:<ol className="adm-timeline">{items.map(i=>{const d=describe(i);return <li key={i.id}>
   <div className="adm-timeline-head"><span className="badge">{KIND[i.kind]}</span><strong>{d.title}</strong><span className={`badge ${i.kind==='buyer_request'?i.status:'stage'}`}>{i.kind==='buyer_request'?REQUEST_STATUS[i.status]??i.status:i.stageLabel||'Status unavailable'}</span></div>
   <small>{ms(i.createdAt)}{i.kind==='buyer_request'&&i.ref?` · ${i.ref}`:''}{d.facts.filter(Boolean).map(f=>` · ${f}`).join('')}</small>
   {d.note&&<p className="note">{d.note}</p>}
   <span className="adm-timeline-links">{i.contactUrl&&<a href={i.contactUrl} target="_blank" rel="noreferrer">HubSpot contact <ExternalLink size={12}/></a>}{i.dealUrl&&<a href={i.dealUrl} target="_blank" rel="noreferrer">HubSpot deal <ExternalLink size={12}/></a>}</span></li>;})}</ol>}
  <h3><KeyRound size={15}/>Access</h3>
  {temp&&<p className="adm-temp" dir="ltr">Temporary password: <code>{temp}</code></p>}
  {msg&&<p className={msg.ok?'adm-ok':'adm-error'} role={msg.ok?'status':'alert'}>{msg.text}</p>}
  <div className="adm-actions"><button className="adm-btn" disabled={!!busy} onClick={()=>act('reset')}><KeyRound size={16}/>{busy==='reset'?'Resetting…':'Reset password'}</button>
   {a.disabled?<button className="adm-btn approve" disabled={!!busy} onClick={()=>act('enable')}><Check size={16}/>{busy==='enable'?'Enabling…':'Enable account'}</button>:<button className="adm-btn reject" disabled={!!busy} onClick={()=>act('disable')}><Ban size={16}/>{busy==='disable'?'Disabling…':'Disable account'}</button>}</div>
 </section>;
}

// ---- AI chat: buyer-chat token totals and estimated OpenAI spend per day (no message text is stored) ----
type UsageDay={day:string;requests:number;failed:number;refused:number;inputTokens:number;cachedTokens:number;outputTokens:number;reasoningTokens:number;costUsd:number};
type UsageReport={today:string;budgetUsd:number;model:string;todayCostUsd:number;days:UsageDay[]};
const usd=(n:number)=>{const d=n>0&&n<0.1?4:2;return `$${n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d})}`;};
const count=(n:number)=>n.toLocaleString('en-US');

function AiUsage({onAuthLost}:{onAuthLost:()=>void}){
 const [data,setData]=useState<UsageReport|null>(null);const [error,setError]=useState('');
 const load=useCallback(()=>{api<UsageReport>('/api/admin/assistant-usage').then(d=>{setData(d);setError('');}).catch(e=>{if((e as {status?:number}).status===401)onAuthLost();else setError('Could not load chat usage.');});},[onAuthLost]);
 useEffect(()=>{load();},[load]);
 const now=data?.days.find(d=>d.day===data.today);
 const total=(data?.days??[]).reduce((s,d)=>s+d.costUsd,0);
 const share=data&&data.budgetUsd>0?Math.min(100,Math.round(data.todayCostUsd/data.budgetUsd*100)):100;
 const capped=!!data&&data.todayCostUsd>=data.budgetUsd;
 return <main className="adm-main">
  <Heading title="AI chat usage" text="Buyer-chat replies, tokens and estimated OpenAI spend per day. No message text is stored."/>
  <div className="adm-bar"><div className="adm-chips"><span className="chip">Model <b>{data?.model??'…'}</b></span><span className="chip">Daily cap <b>{data?(data.budgetUsd>0?usd(data.budgetUsd):'chat off'):'…'}</b></span><span className="chip">Last 30 days <b>{data?usd(total):'…'}</b></span></div>
   <button className="adm-btn" onClick={load}><RefreshCw size={15}/>Refresh</button></div>
  {error&&<p className="adm-error" role="alert">{error}</p>}
  <section className="adm-card adm-detail adm-usage" aria-label="Today">
   <div className="adm-detail-head"><div><h2>Today ({data?.today??'…'} UTC)</h2>{capped&&<span className="badge rejected">Cap reached · chat paused until 00:00 UTC</span>}</div></div>
   {data&&<><p><strong>{usd(data.todayCostUsd)}</strong> of {data.budgetUsd>0?usd(data.budgetUsd):'$0 (chat turned off)'} · {share}% of the daily cap</p>
    <div className={`adm-meter${capped?' full':''}`} role="meter" aria-label="Share of today’s cap used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share}><span style={{width:`${share}%`}}/></div>
    <dl className="adm-private"><div><dt>Chat replies</dt><dd>{count(now?.requests??0)}{now?.failed?` (${now.failed} unusable)`:''}</dd></div><div><dt>Turned away by the cap</dt><dd>{count(now?.refused??0)}</dd></div>
     <div><dt>Input tokens</dt><dd>{count(now?.inputTokens??0)} <small>({count(now?.cachedTokens??0)} cached)</small></dd></div><div><dt>Output tokens</dt><dd>{count(now?.outputTokens??0)} <small>({count(now?.reasoningTokens??0)} reasoning)</small></dd></div></dl></>}
   <p className="adm-hint">Estimated from the token counts OpenAI returns with each reply and list prices; OpenAI’s own Usage page is the bill. Change the cap with the <code>OPENAI_DAILY_BUDGET_USD</code> setting (0 turns the chat off).</p>
  </section>
  <div className="adm-table-wrap"><table className="adm-table"><thead><tr><th>Day (UTC)</th><th>Replies</th><th>Unusable</th><th>Turned away</th><th>Input tokens</th><th>Output tokens</th><th>Est. cost</th></tr></thead>
   <tbody>{!data?<tr><td colSpan={7} className="adm-empty">Loading…</td></tr>:!data.days.length?<tr><td colSpan={7} className="adm-empty">No chat use recorded yet.</td></tr>:data.days.map(d=><tr key={d.day}><td>{d.day}</td><td>{count(d.requests)}</td><td>{count(d.failed)}</td><td>{count(d.refused)}</td><td>{count(d.inputTokens)}</td><td>{count(d.outputTokens)}</td><td>{usd(d.costUsd)}</td></tr>)}</tbody></table></div>
 </main>;
}

// ---- Matches: close buyer ↔ seller pairs found by the matcher (src/matching). Call both, then move the status on. ----
type MatchStatus='new'|'called_buyer'|'called_seller'|'done'|'not_fit';
type MatchRow={id:number;status:MatchStatus;score:number;reasons:string[];aiReason:string|null;aiConfidence:string|null;notes:string;handledBy:string;hubspotTask:boolean;createdAt:number;updatedAt:number;
 snapshot:{buyer:{name:string;phone:string;ref:string;type:string;locations:string[];sizeMin:number;sizeMax:number;url:string};seller:{name:string;phone:string;kind:'offer'|'keep_looking';type:string;locations:string[];size:number;price:number;stage:string;dealUrl:string;url:string}}|null};
type RunResult={buyers:number;sellers:number;candidates:number;created:number;skippedByAi:number;skippedTests?:number;tasks:number;busy?:boolean};
const MATCH_STATUS:Record<MatchStatus,string>={new:'New',called_buyer:'Called buyer',called_seller:'Called seller',done:'Done',not_fit:'Not a fit'};
const sizeRange=(a:number,b:number)=>!a&&!b?'size not given':a===b||!b?`${a.toLocaleString('en-US')} m²`:`${(a||b).toLocaleString('en-US')}–${b.toLocaleString('en-US')} m²`;

function Matches({onAuthLost,onCount}:{onAuthLost:()=>void;onCount:(n:number)=>void}){
 const [rows,setRows]=useState<MatchRow[]|null>(null);const [error,setError]=useState('');const [filter,setFilter]=useState<MatchStatus|'open'|'all'>('open');
 const [running,setRunning]=useState(false);const [ran,setRan]=useState<RunResult|null>(null);
 const take=useCallback((m:MatchRow[])=>{setRows(m);onCount(m.filter(r=>r.status==='new').length);},[onCount]);
 const load=useCallback(()=>{api<{matches:MatchRow[]}>('/api/admin/matches').then(d=>{take(d.matches);setError('');}).catch(e=>{if((e as {status?:number}).status===401)onAuthLost();else setError('Could not load matches.');});},[onAuthLost,take]);
 useEffect(()=>{load();},[load]);
 async function run(){setRunning(true);setError('');setRan(null);
  try{const d=await api<{result:RunResult;matches:MatchRow[]}>('/api/admin/matches',{method:'POST'});take(d.matches);setRan(d.result);}
  catch(e){if((e as {status?:number}).status===401)onAuthLost();else setError('The matcher could not finish. Try again in a minute.');}
  finally{setRunning(false);}}
 const open=(r:MatchRow)=>r.status!=='done'&&r.status!=='not_fit';
 const counts={open:(rows??[]).filter(open).length,all:rows?.length??0,...Object.fromEntries(Object.keys(MATCH_STATUS).map(k=>[k,(rows??[]).filter(r=>r.status===k).length]))} as Record<string,number>;
 const list=(rows??[]).filter(r=>filter==='all'||(filter==='open'?open(r):r.status===filter));
 return <main className="adm-main">
  <Heading title="Matches to call" text="Buyers and sellers whose request and property look close: same or similar type, same or nearby area, size within about 30%. Budget is not compared. Call both, then update the status. New matches are looked for every day."/>
  <div className="adm-bar"><div className="adm-chips">{([['open','Open'],['new','New'],['called_buyer','Called buyer'],['called_seller','Called seller'],['done','Done'],['not_fit','Not a fit'],['all','All']] as const).map(([k,name])=><button key={k} aria-pressed={filter===k} className={`chip ${filter===k?'on':''}`} onClick={()=>setFilter(k)}>{name} <b>{counts[k]??0}</b></button>)}</div>
   <button className="adm-btn primary" onClick={run} disabled={running}><Handshake size={16}/>{running?'Looking for matches…':'Find matches now'}</button>
   <button className="adm-btn" onClick={load}><RefreshCw size={15}/>Refresh</button></div>
  {ran&&<p className="adm-ok" role="status">{ran.busy?'The matcher is already running; refresh in a minute.':`${ran.created} new match${ran.created===1?'':'es'} · checked ${ran.buyers} buyer requests and ${ran.sellers} seller offers${ran.skippedByAi?` · ${ran.skippedByAi} set aside by the AI check`:''}${ran.skippedTests?` · ${ran.skippedTests} test submission${ran.skippedTests===1?'':'s'} skipped`:''}${ran.created?` · ${ran.tasks} HubSpot task${ran.tasks===1?'':'s'}`:''}.`}</p>}
  {error&&<p className="adm-error" role="alert">{error}</p>}
  {!rows?<p className="adm-empty">Loading matches…</p>:!list.length?<div className="adm-card adm-placeholder"><Handshake size={26}/><p>{rows.length?'Nothing here.':'No matches yet. Click “Find matches now”, or wait for the daily run.'}</p></div>:
   <ul className="adm-matches">{list.map(r=><MatchCard key={r.id+r.status+r.updatedAt} r={r} onChanged={load} onAuthLost={onAuthLost}/>)}</ul>}
 </main>;
}

function MatchCard({r,onChanged,onAuthLost}:{r:MatchRow;onChanged:()=>void;onAuthLost:()=>void}){
 const [notes,setNotes]=useState(r.notes);const [busy,setBusy]=useState('');const [msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 const b=r.snapshot?.buyer,s=r.snapshot?.seller;
 async function save(patch:{status?:MatchStatus;notes?:string},what:string){setBusy(what);setMsg(null);
  try{await api(`/api/admin/matches/${r.id}`,{method:'PATCH',body:JSON.stringify(patch)});setMsg({ok:true,text:'Saved.'});onChanged();}
  catch(e){if((e as {status?:number}).status===401)onAuthLost();else setMsg({ok:false,text:'Could not save. Try again.'});}
  finally{setBusy('');}}
 const person=(role:string,p:{name:string;phone:string;url:string}|undefined,what:string,extra:string,link?:{url:string;label:string})=><div className="adm-match-side">
  <span className="adm-match-role">{role}</span><strong>{p?.name??'—'}</strong>
  {p?.phone?<a href={`tel:${p.phone}`} dir="ltr" className="adm-match-phone"><PhoneCall size={15}/>{p.phone}</a>:<span className="adm-hint">No phone</span>}
  <span className="adm-match-what">{what}</span><span className="adm-hint">{extra}</span>
  <span className="adm-timeline-links">{p?.url&&<a href={p.url} target="_blank" rel="noreferrer">HubSpot contact <ExternalLink size={12}/></a>}{link&&<a href={link.url} target="_blank" rel="noreferrer">{link.label} <ExternalLink size={12}/></a>}</span></div>;
 return <li className={`adm-card adm-match status-${r.status}`}>
  <div className="adm-match-head"><span className={`badge ${r.status==='new'?'pending':r.status==='done'?'approved':r.status==='not_fit'?'rejected':'stage'}`}>{MATCH_STATUS[r.status]}</span>
   <span className="adm-match-score" title="Match score out of 100">{r.score}<small>/100</small></span>{r.aiConfidence&&<span className="badge">AI: {r.aiConfidence}</span>}
   <span className="adm-hint">Found {ms(r.createdAt)}{r.hubspotTask?' · HubSpot task created':''}{r.handledBy?` · last update by ${r.handledBy}`:''}</span></div>
  <div className="adm-match-pair">
   {person('Buyer',b,b?`${en(b.type)} · ${b.locations.map(en).join(', ')}`:'—',b?`${sizeRange(b.sizeMin,b.sizeMax)} · request ${b.ref}`:'')}
   <div className="adm-match-link" aria-hidden="true"><Handshake size={22}/></div>
   {person(s?.kind==='keep_looking'?'Seller (keep looking)':'Seller (offer)',s,s?`${en(s.type)} · ${s.locations.map(en).join(', ')}`:'—',s?`${s.size?`${s.size.toLocaleString('en-US')} m²`:'size not given'}${s.price?` · asking ${egp(s.price)}`:''}${s.stage?` · ${s.stage}`:''}`:'',s?.dealUrl?{url:s.dealUrl,label:'HubSpot deal'}:undefined)}
  </div>
  <div className="adm-match-why"><div className="adm-tags">{r.reasons.map(x=><span key={x} className="badge">{x}</span>)}</div>{r.aiReason&&<p><Sparkles size={14}/> {r.aiReason}</p>}</div>
  <div className="adm-actions">{(['called_buyer','called_seller','done','not_fit'] as const).map(k=><button key={k} className={`adm-btn${k==='done'?' approve':k==='not_fit'?' reject':''}`} disabled={!!busy||r.status===k} onClick={()=>save({status:k},k)}>{busy===k?'Saving…':MATCH_STATUS[k]}</button>)}
   {r.status!=='new'&&<button className="adm-link" disabled={!!busy} onClick={()=>save({status:'new'},'new')}><RotateCcw size={14}/>Back to new</button>}</div>
  <label className="adm-comment">Team notes<textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} maxLength={5000} placeholder="e.g. buyer wants to visit Saturday; seller flexible on price"/></label>
  <div className="adm-actions"><button className="adm-btn" disabled={!!busy||notes===r.notes} onClick={()=>save({notes},'notes')}><Save size={16}/>{busy==='notes'?'Saving…':'Save notes'}</button>{msg&&<span className={msg.ok?'adm-ok':'adm-error'} role={msg.ok?'status':'alert'}>{msg.text}</span>}</div>
 </li>;
}

// ---- Team (supervisors only): admin accounts, what each one did, and their access ----
type TeamMember={id:number;name:string;email:string;phone:string;role:'admin'|'supervisor';pending:boolean;disabled:boolean;mustChangePassword:boolean;createdBy:string;createdAt:number;lastLoginAt:number|null;week:{total:number;byArea:Record<string,number>;last:number}};
type Activity={id:number;adminId:number|null;adminName:string;area:string;action:string;target:string;detail:string;createdAt:number};
const AREA:Record<string,string>={matches:'Matches',buyers:'Buyers',sellers:'Sellers',accounts:'Accounts',team:'Team',session:'Sign-in'};
const PERIODS=[['today','Today'],['week','Last 7 days'],['month','Last 30 days'],['all','All time']] as const;
type Period=typeof PERIODS[number][0];
const periodStart=(p:Period)=>{const d=new Date();if(p==='today'){d.setHours(0,0,0,0);return d.getTime();}return p==='week'?Date.now()-7*864e5:p==='month'?Date.now()-30*864e5:0;};
// One readable line per logged action; free text (comments, notes) is shown under it.
function describeActivity(a:Activity):{text:string;note:string}{
 const t=a.target,d=a.detail;
 const lines:Record<string,()=>{text:string;note?:string}>={
  'buyers:approve':()=>({text:`Approved buyer request ${t}`,note:d==='public post edited'?'':d}),
  'buyers:reject':()=>({text:`Rejected buyer request ${t}`,note:d}),
  'buyers:changes':()=>({text:`Asked for changes on buyer request ${t}`,note:d}),
  'buyers:save':()=>({text:`Edited the public post of ${t}`}),
  'matches:status':()=>({text:`Moved ${t} to “${MATCH_STATUS[d as MatchStatus]??d}”`}),
  'matches:notes':()=>({text:`Saved notes on ${t}`,note:d}),
  'matches:run_matcher':()=>({text:'Ran “Find matches now”'}),
  'sellers:stage':()=>({text:`Moved ${t} to “${d||'another stage'}”`}),
  'sellers:notes':()=>({text:`Saved notes on ${t}`,note:d}),
  'sellers:follow_up':()=>({text:`Created a follow-up call task for ${t}`,note:d}),
  'accounts:reset_password':()=>({text:`Reset the password of website account ${t}`}),
  'accounts:disable':()=>({text:`Disabled website account ${t}`}),
  'accounts:enable':()=>({text:`Enabled website account ${t}`}),
  'team:add_admin':()=>({text:`Added ${d==='supervisor'?'supervisor':'admin'} ${t}`}),
  'team:reset_password':()=>({text:`Reset the admin password of ${t}`}),
  'team:disable':()=>({text:`Switched off admin ${t}`}),
  'team:enable':()=>({text:`Switched on admin ${t}`}),
  'team:role':()=>({text:`Made ${t} ${d==='supervisor'?'a supervisor':'an admin'}`}),
  'team:request_access':()=>({text:`Requested team access as ${t}`}),
  'team:approve':()=>({text:`Approved the team-access request of ${t}`}),
  'team:reject':()=>({text:`Rejected the team-access request of ${t}`}),
  'team:team_code':()=>({text:'Set a new team code (sign-up open)'}),
  'team:close_signup':()=>({text:'Turned team sign-up off'}),
  'session:sign_in':()=>({text:'Signed in'}),'session:sign_out':()=>({text:'Signed out'}),
  'session:setup':()=>({text:'Created the first supervisor account'}),'session:change_password':()=>({text:'Changed their own password'}),
 };
 const r=lines[`${a.area}:${a.action}`]?.()??{text:`${a.action.replace(/_/g,' ')} ${t}`.trim(),note:d};
 return {text:r.text,note:r.note??''};
}

function Team({me,onAuthLost,onPending}:{me:Me;onAuthLost:()=>void;onPending:(n:number)=>void}){
 const [team,setTeam]=useState<TeamMember[]|null>(null);const [error,setError]=useState('');
 const [selected,setSelected]=useState<number|'all'|'add'|'code'>('all');const [period,setPeriod]=useState<Period>('week');const [query,setQuery]=useState('');
 const load=useCallback(()=>{api<{team:TeamMember[]}>('/api/admin/team').then(d=>{setTeam(d.team);onPending(d.team.filter(m=>m.pending).length);setError('');}).catch(e=>{if(statusOf(e)===401)onAuthLost();else setError('Could not load the team.');});},[onAuthLost,onPending]);
 useEffect(()=>{load();},[load]);
 const q=query.toLowerCase();
 // Team-access requests waiting for approval come first.
 const list=(team??[]).filter(m=>!q||`${m.name} ${m.email} ${m.phone}`.toLowerCase().includes(q)).sort((a,b)=>Number(b.pending)-Number(a.pending));
 const current=typeof selected==='number'?team?.find(m=>m.id===selected)??null:null;
 const active=(team??[]).filter(m=>!m.disabled&&!m.pending),waiting=(team??[]).filter(m=>m.pending).length;
 return <main className="adm-main">
  <Heading title="Team" text="Your admins, what each one did, and who can sign in. Only supervisors see this tab."/>
  <div className="adm-bar"><div className="adm-chips"><span className="chip">Active admins <b>{team?active.length:'…'}</b></span><span className="chip">Actions in the last 7 days <b>{team?team.reduce((s,m)=>s+m.week.total,0):'…'}</b></span>{waiting>0&&<span className="chip on">Waiting for approval <b>{waiting}</b></span>}</div>
   <label className="adm-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name or e-mail…" aria-label="Search admins"/></label>
   <button className="adm-btn" onClick={load}><RefreshCw size={15}/>Refresh</button>
   <button className="adm-btn" aria-pressed={selected==='code'} onClick={()=>{setSelected('code');showDetail();}}><KeyRound size={15}/>Team code</button>
   <button className="adm-btn primary" onClick={()=>{setSelected('add');showDetail();}}><UserPlus size={15}/>Add admin</button></div>
  {error&&<p className="adm-error" role="alert">{error}</p>}
  <div className="adm-split">
   <ul className="adm-list" aria-label="Admins">
    <li><button className={selected==='all'?'on':''} onClick={()=>{setSelected('all');showDetail();}}><span className="row1"><strong>Everyone</strong><History size={15}/></span><span className="row2">All admins’ activity in one timeline</span></button></li>
    {!team?<li className="adm-empty">Loading…</li>:list.map(m=><li key={m.id}><button className={selected===m.id?'on':''} onClick={()=>{setSelected(m.id);showDetail();}}>
     <span className="row1"><strong>{m.name}{m.id===me.id?' (you)':''}</strong>{m.pending?<span className="badge pending">Waiting for approval</span>:m.disabled?<span className="badge rejected">Switched off</span>:m.role==='supervisor'?<span className="badge supervisor">Supervisor</span>:null}</span>
     <span className="row2">{m.email}</span>
     <span className="row2">{m.pending?<>Requested {ms(m.createdAt)} · <bdi dir="ltr">{m.phone}</bdi></>:<>{plural(m.week.total,'action')} this week · last sign-in {ms(m.lastLoginAt)}</>}</span>{m.mustChangePassword&&<span><span className="badge pending">Temporary password</span></span>}</button></li>)}</ul>
   {selected==='code'?<TeamCode onAuthLost={onAuthLost} onBack={()=>setSelected('all')}/>
    :current?.pending?<PendingRequest key={current.id} m={current} onDone={()=>{setSelected('all');load();}} onAuthLost={onAuthLost} onBack={()=>setSelected('all')}/>
    :selected==='add'?<AddAdmin onCreated={load} onAdded={id=>setSelected(id)} onAuthLost={onAuthLost} onBack={()=>setSelected('all')}/>
    :<section className="adm-card adm-detail" aria-label={current?`Admin ${current.email}`:'All activity'}>
     <BackToList onBack={()=>setSelected('all')}/>
     {current?<MemberHead key={`${current.id}-${current.role}-${current.disabled}`} m={current} me={me} onChanged={load} onAuthLost={onAuthLost}/>:<div className="adm-detail-head"><div><h2>Everyone’s activity</h2></div></div>}
     <div className="adm-chips adm-periods" role="group" aria-label="Period">{PERIODS.map(([k,name])=><button key={k} aria-pressed={period===k} className={`chip ${period===k?'on':''}`} onClick={()=>setPeriod(k)}>{name}</button>)}</div>
     <ActivityList key={`${current?.id??'all'}-${period}`} adminId={current?.id??null} from={periodStart(period)} showNames={!current} onAuthLost={onAuthLost}/>
    </section>}
  </div></main>;
}

function MemberHead({m,me,onChanged,onAuthLost}:{m:TeamMember;me:Me;onChanged:()=>void;onAuthLost:()=>void}){
 const [busy,setBusy]=useState('');const [msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);const [temp,setTemp]=useState('');
 const self=m.id===me.id;
 async function act(body:{action:string;role?:string},confirmText:string){
  if(!confirm(confirmText))return;
  setBusy(body.action);setMsg(null);setTemp('');
  try{const r=await api<{password?:string}>(`/api/admin/team/${m.id}`,{method:'POST',body:JSON.stringify(body)});
   if(r.password){setTemp(r.password);setMsg({ok:true,text:`Give this temporary password to ${m.name} privately (it is shown only once). They must choose their own at their next sign-in.`});}
   else{setMsg({ok:true,text:'Saved.'});onChanged();}}
  catch(e){if(statusOf(e)===401)onAuthLost();else{const c=codeOf(e);setMsg({ok:false,text:c==='last-supervisor'?'There must always be at least one active supervisor.':c==='self'?'You can’t change your own access here.':'Could not save. Try again.'});}}
  finally{setBusy('');}
 }
 const by=Object.entries(m.week.byArea).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`${AREA[k]??k} ${n}`).join(' · ');
 return <>
  <div className="adm-detail-head"><div><h2>{m.name}{self?' (you)':''}</h2>{m.role==='supervisor'?<span className="badge supervisor">Supervisor</span>:<span className="badge">Admin</span>}{m.disabled&&<> <span className="badge rejected">Switched off</span></>}</div></div>
  <dl className="adm-private"><div><dt>E-mail</dt><dd><a href={`mailto:${m.email}`}><Mail size={13}/>{m.email}</a></dd></div><div><dt>Last sign-in</dt><dd>{ms(m.lastLoginAt)}</dd></div>
   <div><dt>This week</dt><dd>{m.week.total?`${plural(m.week.total,'action')} · ${by}`:'No actions'}</dd></div><div><dt>Last action</dt><dd>{ms(m.week.last||null)}</dd></div>
   <div><dt>Added</dt><dd>{ms(m.createdAt)}{m.createdBy&&m.createdBy!=='setup'?` by ${m.createdBy}`:''}</dd></div><div><dt>Password</dt><dd>{m.mustChangePassword?'Temporary – not changed yet':'Their own'}</dd></div></dl>
  {temp&&<p className="adm-temp" dir="ltr">Temporary password: <code>{temp}</code></p>}
  {msg&&<p className={msg.ok?'adm-ok':'adm-error'} role={msg.ok?'status':'alert'}>{msg.text}</p>}
  {!self&&<div className="adm-actions">
   <button className="adm-btn" disabled={!!busy} onClick={()=>act({action:'reset'},`Reset the admin password for ${m.email}? They will be signed out and must use the new temporary password.`)}><KeyRound size={16}/>{busy==='reset'?'Resetting…':'Reset password'}</button>
   <button className="adm-btn" disabled={!!busy} onClick={()=>act({action:'role',role:m.role==='supervisor'?'admin':'supervisor'},m.role==='supervisor'?`Make ${m.name} a regular admin? They will lose the Team tab.`:`Make ${m.name} a supervisor? They will see the Team tab and can manage every admin.`)}><UserCog size={16}/>{busy==='role'?'Saving…':m.role==='supervisor'?'Make regular admin':'Make supervisor'}</button>
   {m.disabled?<button className="adm-btn approve" disabled={!!busy} onClick={()=>act({action:'enable'},`Switch ${m.email} back on? They can sign in again.`)}><Check size={16}/>{busy==='enable'?'Saving…':'Switch on'}</button>
    :<button className="adm-btn reject" disabled={!!busy} onClick={()=>act({action:'disable'},`Switch off ${m.email}? They are signed out at once and can't sign in until switched on again. Their past activity stays.`)}><Ban size={16}/>{busy==='disable'?'Saving…':'Switch off'}</button>}</div>}
  <h3><History size={15}/>Activity</h3>
 </>;
}

function ActivityList({adminId,from,showNames,onAuthLost}:{adminId:number|null;from:number;showNames:boolean;onAuthLost:()=>void}){
 const [rows,setRows]=useState<Activity[]|null>(null);const [error,setError]=useState('');const [hideSessions,setHideSessions]=useState(true);
 useEffect(()=>{const qs=new URLSearchParams({limit:'500',...(adminId!=null?{admin:String(adminId)}:{}),...(from?{from:String(from)}:{})});
  api<{activity:Activity[]}>(`/api/admin/activity?${qs}`).then(d=>setRows(d.activity)).catch(e=>{if(statusOf(e)===401)onAuthLost();else setError('Could not load activity.');});},[adminId,from,onAuthLost]);
 const shown=(rows??[]).filter(r=>!hideSessions||r.area!=='session');
 return <>
  <label className="adm-check"><input type="checkbox" checked={!hideSessions} onChange={e=>setHideSessions(!e.target.checked)}/>Show sign-ins and sign-outs</label>
  {error&&<p className="adm-error" role="alert">{error}</p>}
  {!rows?<p className="adm-empty">Loading…</p>:!shown.length?<p className="adm-empty">No activity in this period.</p>:<ol className="adm-timeline">{shown.map(r=>{const d=describeActivity(r);return <li key={r.id}>
   <div className="adm-timeline-head"><span className="badge">{AREA[r.area]??r.area}</span><strong>{showNames?`${r.adminName}: `:''}{d.text}</strong></div>
   <small>{ms(r.createdAt)}</small>{d.note&&<p className="note">{d.note}</p>}</li>;})}</ol>}
  {rows&&rows.length>=500&&<p className="adm-hint">Showing the latest 500 actions. Pick a shorter period to see everything in it.</p>}
 </>;
}

function AddAdmin({onCreated,onAdded,onAuthLost,onBack}:{onCreated:()=>void;onAdded:(id:number)=>void;onAuthLost:()=>void;onBack:()=>void}){
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [created,setCreated]=useState<{id:number;email:string;password:string}|null>(null);
 return <section className="adm-card adm-detail" aria-label="Add admin"><BackToList onBack={onBack}/>
  <div className="adm-detail-head"><div><h2>Add an admin</h2></div></div>
  {created?<><p className="adm-ok" role="status">Account created for {created.email}.</p>
   <p className="adm-temp" dir="ltr">Temporary password: <code>{created.password}</code></p>
   <p className="adm-hint">Give it to them privately; it is shown only once. They sign in at /admin with their e-mail and this password, then must choose their own.</p>
   <div className="adm-actions"><button className="adm-btn primary" onClick={()=>onAdded(created.id)}>Open their page</button><button className="adm-btn" onClick={()=>setCreated(null)}><UserPlus size={15}/>Add another</button></div></>
  :<form className="adm-editor adm-add-admin" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);setBusy(true);setError('');
    try{const r=await api<{id:number;password:string}>('/api/admin/team',{method:'POST',body:JSON.stringify({name:f.get('name'),email:f.get('email'),role:f.get('role')})});setCreated({id:r.id,email:String(f.get('email')),password:r.password});onCreated();}
    catch(err){if(statusOf(err)===401){onAuthLost();return;}const c=codeOf(err);setError(c==='exists'?'An admin with this e-mail already exists.':c==='email'?'Enter a valid e-mail.':c==='name'?'Enter their name.':'Could not add the admin. Try again.');}
    finally{setBusy(false);}}}>
   <label>Name<input name="name" required minLength={2} maxLength={60} autoComplete="off"/></label>
   <label>E-mail<input name="email" type="email" required autoComplete="off"/></label>
   <label>Role<select name="role" defaultValue="admin"><option value="admin">Admin – all tabs except Team</option><option value="supervisor">Supervisor – everything, including Team</option></select></label>
   <p className="adm-hint">A temporary password is created for them. Nothing is e-mailed.</p>
   {error&&<p className="adm-error" role="alert">{error}</p>}
   <div className="adm-actions"><button className="adm-btn primary" disabled={busy}><UserPlus size={15}/>{busy?'Adding…':'Add admin'}</button></div></form>}
 </section>;
}

// A team-access request: check who it is (call them), then approve as a normal admin or reject (deletes it).
function PendingRequest({m,onDone,onAuthLost,onBack}:{m:TeamMember;onDone:()=>void;onAuthLost:()=>void;onBack:()=>void}){
 const [busy,setBusy]=useState('');const [msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 async function act(action:'approve'|'reject'){
  if(!confirm(action==='approve'?`Approve ${m.name} (${m.email}) as a normal admin? They can sign in straight away and see all tabs except Team.`:`Reject and delete the request from ${m.name} (${m.email})?`))return;
  setBusy(action);setMsg(null);
  try{await api(`/api/admin/team/${m.id}`,{method:'POST',body:JSON.stringify({action})});setMsg({ok:true,text:action==='approve'?'Approved. They can sign in now.':'Request rejected.'});setTimeout(onDone,900);}
  catch(e){if(statusOf(e)===401)onAuthLost();else setMsg({ok:false,text:'Could not save. Try again.'});}
  finally{setBusy('');}
 }
 return <section className="adm-card adm-detail" aria-label={`Team-access request from ${m.email}`}><BackToList onBack={onBack}/>
  <div className="adm-detail-head"><div><h2>{m.name}</h2><span className="badge pending">Waiting for approval</span></div></div>
  <p className="adm-hint">Someone used the team code to ask for an admin account. Make sure it is really this person (for example, call the mobile below) before approving.</p>
  <dl className="adm-private"><div><dt>E-mail</dt><dd><a href={`mailto:${m.email}`}><Mail size={13}/>{m.email}</a></dd></div><div><dt>Mobile</dt><dd><a href={`tel:${m.phone}`} dir="ltr"><Phone size={13}/>{m.phone}</a></dd></div>
   <div><dt>Requested</dt><dd>{ms(m.createdAt)}</dd></div><div><dt>Role if approved</dt><dd>Admin (not supervisor)</dd></div></dl>
  {msg&&<p className={msg.ok?'adm-ok':'adm-error'} role={msg.ok?'status':'alert'}>{msg.text}</p>}
  <div className="adm-actions"><button className="adm-btn approve" disabled={!!busy} onClick={()=>act('approve')}><Check size={16}/>{busy==='approve'?'Approving…':'Approve'}</button>
   <button className="adm-btn reject" disabled={!!busy} onClick={()=>act('reject')}><X size={16}/>{busy==='reject'?'Rejecting…':'Reject'}</button></div>
 </section>;
}

// The team code people need for "Request team access". Only a hash is stored, so it can't be shown again.
function TeamCode({onAuthLost,onBack}:{onAuthLost:()=>void;onBack:()=>void}){
 const [info,setInfo]=useState<{set:boolean;updatedBy:string;updatedAt:number}|null>(null);const [busy,setBusy]=useState('');const [msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 useEffect(()=>{api<{set:boolean;updatedBy:string;updatedAt:number}>('/api/admin/team/code').then(setInfo).catch(e=>{if(statusOf(e)===401)onAuthLost();else setMsg({ok:false,text:'Could not load the team code status.'});});},[onAuthLost]);
 async function save(code:string|null){
  if(code===null&&!confirm('Turn team sign-up off? Nobody can request access until you set a new code. Requests already waiting stay.'))return;
  setBusy(code===null?'off':'set');setMsg(null);
  try{setInfo(await api('/api/admin/team/code',{method:'PUT',body:JSON.stringify({code})}));setMsg({ok:true,text:code===null?'Team sign-up is off.':'New team code saved. Share it privately with your team; the old code no longer works.'});}
  catch(e){if(statusOf(e)===401)onAuthLost();else setMsg({ok:false,text:codeOf(e)==='code'?'Use at least 6 characters.':'Could not save. Try again.'});}
  finally{setBusy('');}
 }
 return <section className="adm-card adm-detail" aria-label="Team code"><BackToList onBack={onBack}/>
  <div className="adm-detail-head"><div><h2>Team code</h2>{info&&(info.set?<span className="badge approved">Sign-up open</span>:<span className="badge">Sign-up off</span>)}</div></div>
  <p>Team members need this code to use <strong>Request team access</strong> on the admin sign-in page. Every request still waits for your approval, and is always a normal admin.</p>
  <p className="adm-hint">{!info?'Loading…':info.set?`Current code set ${ms(info.updatedAt)}${info.updatedBy?` by ${info.updatedBy}`:''}. For safety it can’t be shown again: if you forgot it, set a new one.`:'No code is set, so nobody can request access.'}</p>
  <form className="adm-editor adm-add-admin" onSubmit={e=>{e.preventDefault();const f=e.currentTarget;save(String(new FormData(f).get('code')??'')).then(()=>f.reset());}}>
   <label>{info?.set?'New team code':'Team code'} (6+ characters)<input name="code" required minLength={6} maxLength={100} autoComplete="off" spellCheck={false}/></label>
   {msg&&<p className={msg.ok?'adm-ok':'adm-error'} role={msg.ok?'status':'alert'}>{msg.text}</p>}
   <div className="adm-actions"><button className="adm-btn primary" disabled={!!busy}><KeyRound size={15}/>{busy==='set'?'Saving…':info?.set?'Change code':'Set code and open sign-up'}</button>
    {info?.set&&<button type="button" className="adm-btn reject" disabled={!!busy} onClick={()=>save(null)}><Ban size={15}/>{busy==='off'?'Saving…':'Turn sign-up off'}</button>}</div></form>
 </section>;
}
