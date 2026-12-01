'use client';
import {useState,useEffect,useRef,useCallback} from 'react';
import {ArrowLeft,ArrowRight,Check,Plus,Search,MapPin,ChevronDown,CheckCircle2,Send,LockKeyhole,Globe2,Copy,X,Menu as MenuIcon,UserRound,Sparkles,UsersRound,Building2} from 'lucide-react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {content,sellerCopy,label,requestTitle,requestPlaces,type Lang} from './content';
import {requests,propertyTypes,areas,features,residential,initialRequest,validateStep,WIZARD_FIELD,defaultSeller,matchRequests,TYPE_GROUPS,catOf,type TypeGroup,type Demand,type PropertyRequest,type SellerProperty} from './data';
import PropertyIcon from './PropertyIcon';
import BrandLogo,{brandName} from './BrandLogo';
import {submitRequest,SignInRequired,GuestLimited} from './api';
import ThemeToggle from './ThemeToggle';
import AuthDialog,{type AuthReason} from './account/AuthDialog';
import {useAccount,type AccountUser} from './account/useAccount';
import BuyerChat,{ChatWidget,useBuyerChat} from './assistant/BuyerChat';
import type {AssistantFields,SellerFields} from './assistant/buyerAssistant';
import {scrollBehavior} from './motion';
type Feed={status:'loading'|'demo'|'live'|'error';requests:Demand[];updatedAt?:string;at:number};
const FEED_REFRESH_MS=60_000;
// Newest first; requests without a date (this browser's demo posts) stay on top.
// Photos for the category tiles under the hero (free Unsplash stock, credits in HANDOFF.md).
const TILE_PHOTOS:Record<string,string>={groupHome:'/photos/apartments.webp',groupBusiness:'/photos/tile-commercial-cairo.webp',groupLand:'/photos/tile-land-desert.webp'};
const byNewest=(a:Demand,b:Demand)=>(b.createdAt?Date.parse(b.createdAt):Infinity)-(a.createdAt?Date.parse(a.createdAt):Infinity);
const FEED_PAGE=3; // cards shown at first; "show more" adds twice this many
// Search matching: lower case, no Arabic diacritics or tatweel, and أ/إ/آ→ا, ة→ه, ى→ي so spelling variants still match.
const normalize=(s:string)=>s.toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي');
const searchText=(d:Demand)=>normalize([d.id,...[d.type,...d.locations,...d.features,d.note].filter(Boolean).flatMap(k=>[label(k,'ar'),label(k,'en')])].join(' '));
// Live buyer requests come from HubSpot via /api/wishlist; sample data is used only when HubSpot is not configured.
async function fetchFeed():Promise<(f:Feed)=>Feed>{
 const at=Date.now();
 try{const res=await fetch('/api/wishlist',{cache:'no-store'});const data=await res.json() as {source:string;requests:Demand[];updatedAt?:string};
  if(data.source==='unconfigured')return ()=>({status:'demo',requests:[],at});
  if(!res.ok)throw new Error(data.source);
  return ()=>({status:'live',requests:data.requests,updatedAt:data.updatedAt,at});}
 catch{return f=>f.status==='live'?{...f,at}:{status:'error',requests:[],at};}
}
 function Field({title,children}:{title:string;children:React.ReactNode}){return <label className="field"><span>{title}</span>{children}</label>}
export type Audience='buyer'|'seller';
export default function Marketplace({initialAudience='buyer'}:{initialAudience?:Audience}){
 // One page, two views: "بتشتري" (buyer) and "بتبيع" (seller). The seller view overrides wording only.
 const [lang,setLang]=useState<Lang>('ar'),[audience,setAudience]=useState<Audience>(initialAudience);
 const t={...content[lang],...(audience==='seller'?sellerCopy[lang]:{})} as typeof content.ar;
 const primaryTarget=audience==='seller'?'matching':'request';const l=(s:string)=>label(s,lang);const Arrow=lang==='ar'?ArrowLeft:ArrowRight;
 const [filter,setFilter]=useState('all'),[query,setQuery]=useState(''),[limit,setLimit]=useState(FEED_PAGE),[detail,setDetail]=useState<Demand|null>(null),[respond,setRespond]=useState(false),[response,setResponse]=useState<'idle'|'sending'|'done'|'duplicate'|'error'>('idle');
 const [localPosts,setLocalPosts]=useState<Demand[]>([]);
 const [feed,setFeed]=useState<Feed>({status:'loading',requests:[],at:0});
 const [step,setStep]=useState(1),[r,setR]=useState<PropertyRequest>({...initialRequest}),[areaQuery,setAreaQuery]=useState(''),[error,setError]=useState(''),[errorField,setErrorField]=useState(''),[busy,setBusy]=useState(false),[success,setSuccess]=useState(''),[copied,setCopied]=useState(false);
 const [seller,setSeller]=useState<SellerProperty>({...defaultSeller}),[aiState,setAiState]=useState<'idle'|'loading'|'done'>('idle'),[results,setResults]=useState<ReturnType<typeof matchRequests>>([]),[aiError,setAiError]=useState(false);
 const [successLive,setSuccessLive]=useState(false);
 const [keep,setKeep]=useState<'idle'|'form'|'sending'|'done'|'duplicate'|'error'>('idle');
 // Accounts: offers, "keep looking" and publishing a buyer request need a signed-in buyer/seller account.
 const account=useAccount(),me=account.user;
 const [auth,setAuth]=useState<{reason:AuthReason;then?:(u:AccountUser)=>void}|null>(null);
 // Guests may publish, send offers and "keep looking" with just a name and mobile (signing in stays optional).
 const [guestBroker,setGuestBroker]=useState(false),[trap,setTrap]=useState(''),[formMsg,setFormMsg]=useState('');
 const heading=useRef<HTMLHeadingElement>(null);
 const [menu,setMenu]=useState(false),headerRef=useRef<HTMLElement>(null),menuButton=useRef<HTMLButtonElement>(null);
 // The header floats transparent over the hero photo and turns solid once the page scrolls.
 const [scrolled,setScrolled]=useState(false);
 useEffect(()=>{const onScroll=()=>setScrolled(window.scrollY>40);onScroll();window.addEventListener('scroll',onScroll,{passive:true});return()=>window.removeEventListener('scroll',onScroll);},[]);
 const [finderType,setFinderType]=useState(''),[finderArea,setFinderArea]=useState('');
 const [offerPrefill,setOfferPrefill]=useState<{size:number;price:number}|null>(null);
 // The phone menu closes with Escape (focus returns to its button) or a tap outside the header.
 useEffect(()=>{if(!menu)return;const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'){setMenu(false);menuButton.current?.focus();}};const onDown=(e:PointerEvent)=>{if(!headerRef.current?.contains(e.target as Node))setMenu(false);};document.addEventListener('keydown',onKey);document.addEventListener('pointerdown',onDown);return()=>{document.removeEventListener('keydown',onKey);document.removeEventListener('pointerdown',onDown);};},[menu]);
 useEffect(()=>{document.documentElement.dir=lang==='ar'?'rtl':'ltr';document.documentElement.lang=lang;document.title=audience==='seller'?(lang==='ar'?'لاقي مشتري عقارك | belmazad.com':'Find your buyer | belmazad.com'):(lang==='ar'?'اطلب عقارك | belmazad.com':'Request a property | belmazad.com');},[lang,audience]);
 const switchAudience=(a:Audience)=>{setAudience(a);const url=new URL(window.location.href);if(a==='seller')url.searchParams.set('for','sellers');else url.searchParams.delete('for');url.hash='';window.history.replaceState(null,'',url);window.scrollTo({top:0});};
 const loadFeed=useCallback(()=>{fetchFeed().then(setFeed);},[]);
 useEffect(()=>{loadFeed();const timer=setInterval(loadFeed,FEED_REFRESH_MS);const onVisible=()=>{if(document.visibilityState==='visible')loadFeed();};document.addEventListener('visibilitychange',onVisible);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};},[loadFeed]);
 const pool=feed.status==='demo'?requests:feed.requests;
 // Hero: the four newest real requests that state a size or a budget (requests with no figures still appear in the feed).
 const groupCounts=pool.reduce<Record<string,number>>((m,d)=>{const g=catOf(d.type);m[g]=(m[g]||0)+1;return m;},{});
 const latest=[...pool].sort(byNewest).filter(d=>d.sizeMin||d.band!=='band_open').slice(0,4);
 const num=(n:number)=>new Intl.NumberFormat(lang==='ar'?'ar-EG':'en-EG').format(n);
 const money=(n:number)=>num(n/1000000);
 // "3 طلبات", "11 طلب", "1 request", "81 requests": Arabic and English plural rules for the feed counter.
 const requestCount=(n:number)=>lang==='ar'?(n===1?'طلب واحد':n===2?'طلبين':`${num(n)} ${n%100>=3&&n%100<=10?'طلبات':'طلب'}`):`${num(n)} ${n===1?'request':'requests'}`;
 const ago=(iso:string)=>{const s=Math.max(0,(feed.at-Date.parse(iso))/1000),rtf=new Intl.RelativeTimeFormat(lang==='ar'?'ar-EG':'en',{numeric:'auto'});for(const [unit,size] of [['year',31536000],['month',2592000],['day',86400],['hour',3600],['minute',60]] as const)if(s>=size)return rtf.format(-Math.floor(s/size),unit);return rtf.format(0,'minute');};
 const sizeText=(d:Demand)=>!d.sizeMin?t.notSpecified:d.sizeMin===d.sizeMax?num(d.sizeMin):`${num(d.sizeMin)}–${num(d.sizeMax)}`;
 const budgetText=(d:Demand)=>d.approx?(d.min===d.max?`${t.around} ${money(d.min)}`:`${money(d.min)}–${money(d.max)}`):d.band==='band_open'?t.openBudget:!d.max?`${t.above} ${money(d.min)}`:!d.min&&d.band?`${t.upTo} ${money(d.max)}`:`${money(d.min)}–${money(d.max)}`;
 // One separator between areas: a comma (an area label itself may read "governorate · district").
 const places=(d:Demand)=>requestPlaces(d.locations,lang),title=(d:Demand)=>requestTitle(d,lang);
 const openDetail=(d:Demand)=>{setDetail(d);setRespond(false);setResponse('idle');setOfferPrefill(null);};
 // "I have this property" on a match result: open the offer form directly, pre-filled from the matching form.
 const offerFromMatch=(d:Demand)=>{setDetail(d);setRespond(true);setResponse('idle');setFormMsg('');setOfferPrefill({size:seller.size,price:seller.price});};
 // Editing the form clears the step's error message and highlight.
 const update=(patch:Partial<PropertyRequest>)=>{setR(v=>({...v,...patch}));setError('');setErrorField('');};
 // Props for a wizard input: its id, and the error highlight + message link when it is the field to fix.
 const inv=(id:string)=>({id,'aria-invalid':errorField===id||undefined,'aria-describedby':errorField===id?'wizard-error':undefined});
 const updateSeller=(patch:Partial<SellerProperty>)=>{setSeller(v=>({...v,...patch}));setAiState('idle');setKeep('idle');};
 const scroll=(id:string)=>document.getElementById(id)?.scrollIntoView({behavior:scrollBehavior(),block:'start'});
 // Phones: the bottom action bar only scrolls to the wizard (or the seller matching tool), so it steps aside while that
 // section is on screen; the wizard's own sticky Back/Next bar then sits at the very bottom.
 const [targetInView,setTargetInView]=useState(false);
 useEffect(()=>{
  const el=document.getElementById(primaryTarget);
  if(!el||typeof IntersectionObserver==='undefined')return;
  const io=new IntersectionObserver(([e])=>setTargetInView(e.isIntersecting),{threshold:.12});
  io.observe(el);
  // Watching stops when the section changes or disappears; the bar comes back until the next section reports in.
  return()=>{io.disconnect();setTargetInView(false);};
 },[primaryTarget,success]);
 // Menu links close the menu and scroll themselves, because the link is removed with the menu during the click.
 const menuGo=(e:React.MouseEvent,id:string)=>{e.preventDefault();setMenu(false);history.replaceState(null,'',`#${id}`);scroll(id);};
 // Hero finder: buyers land in the request form already filled in (at the first step still missing); sellers land in the matching tool.
 const startFinder=()=>{
  if(audience==='buyer'){
   update({...(finderType?{type:finderType,...(!residential.includes(finderType)?{bedrooms:0,bathrooms:0,floor:''}:{})}:{}),...(finderArea?{locations:[finderArea]}:{})});
   scroll('request');changeStep(!finderType?1:!finderArea?2:3);
  }else{updateSeller({...(finderType?{type:finderType,bedrooms:0,bathrooms:0}:{}),...(finderArea?{location:finderArea}:{})});scroll('matching');}
 };
 const showCategory=(g:TypeGroup)=>{setFilter(g);setQuery('');setLimit(FEED_PAGE);scroll('requests');};
 // focus=false when the chat assistant moves the wizard, so typing in the chat isn't interrupted.
 const changeStep=(s:number,focus=true)=>{setStep(s);setError('');setErrorField('');if(focus)setTimeout(()=>heading.current?.focus(),40);};
 // Chat assistant → wizard: apply what it understood, then show the first step still missing
 // (or the notes/consent step once the essentials are known; publishing still needs consent and sign-in).
 const applyAssistant=(f:AssistantFields,ready:boolean)=>{
  const patch:Partial<PropertyRequest>={};
  if(f.type)Object.assign(patch,{type:f.type},!residential.includes(f.type)?{bedrooms:0,bathrooms:0,floor:''}:{});
  if(f.locations.length)patch.locations=f.locations;
  if(f.budgetMin||f.budgetMax){const max=f.budgetMax??Math.max(f.budgetMin!,r.budgetMax),min=f.budgetMin??Math.min(Math.round(max*.6),r.budgetMin);Object.assign(patch,{budgetMin:Math.min(min,max),budgetMax:max});}
  if(f.sizeMin||f.sizeMax){const min=f.sizeMin??f.sizeMax!,max=f.sizeMax??min;Object.assign(patch,{sizeMin:Math.min(min,max),sizeMax:Math.max(min,max)});}
  if(f.bedrooms!=null)patch.bedrooms=f.bedrooms;
  if(f.bathrooms!=null)patch.bathrooms=f.bathrooms;
  if(f.features.length)patch.features=f.features;
  if(f.notes)patch.notes=f.notes;
  setR(v=>({...v,...patch}));
  // Judge by what the buyer actually said: the form's default budget and size don't count as answers.
  const target=ready?6:!f.type?1:!f.locations.length?2:!f.budgetMax&&!f.budgetMin?3:!f.sizeMin&&!f.sizeMax?4:5;
  if(target!==step)changeStep(target,false);
 };
 // One chat conversation, shown in the blue wizard panel and in the floating corner widget.
 // Ranks buyer requests for the seller's property (the form's current values, or what the selling assistant just filled in).
 // The asking price is optional (0 = not decided yet): the matching does not depend on it.
 const runAI=(p:SellerProperty=seller)=>{if(!p.location||p.size<=0||p.price<0){setAiError(true);return;}setAiError(false);setAiState('loading');setTimeout(()=>{setResults(matchRequests(p,[...localPosts,...pool]));setAiState('done');},1200);};
 // Seller mode: the selling assistant returns the whole form as it understands it, so it replaces the form (the demo
 // values such as "Sheikh Zayed, 65 million" disappear; anything not said yet stays empty). Once type, area and size
 // are known the matching runs straight away, so the seller sees the closest buyer requests.
 const applySellerAssistant=(f:SellerFields,ready:boolean)=>{
  const type=f.type??seller.type,rooms=residential.includes(type);
  const next:SellerProperty={type,location:f.location??'',size:f.size??0,price:f.price??0,
   bedrooms:rooms?f.bedrooms??0:0,bathrooms:rooms?f.bathrooms??0:0,features:f.features,notes:f.notes??''};
  updateSeller(next);
  if(ready)runAI(next);
 };
 const chat=useBuyerChat(lang,audience==='seller'?'seller':'buyer',(f,ready)=>'location' in f?applySellerAssistant(f,ready):applyAssistant(f,ready));
 // A failed step names the exact field, highlights it and moves the cursor there (first input of a group).
 const next=async()=>{const e=validateStep(step,r,!me);if(e){const id=WIZARD_FIELD[e]??'';setError(t[e as 'error']??t.error);setErrorField(id);
  setTimeout(()=>{const el=id?document.getElementById(id):null;(el?.matches('input,select,textarea,button')?el:el?.querySelector<HTMLElement>('input,button'))?.focus();},40);return;}if(step<7){changeStep(step+1);return;}publish();};
 // The wizard's answers stay in state while the buyer signs in; publishing continues right after.
 const publish=async()=>{setBusy(true);setError('');try{const result=await submitRequest(r,trap);setSuccessLive(!result.demo);
  // Demo mode shows the request in this browser's feed; live requests are public only after the team approves them.
  if(result.demo)setLocalPosts(v=>[{...publicDemand,id:result.reference,posted:t.newRequest},...v]);setSuccess(result.reference);}
  catch(err){if(err instanceof SignInRequired){account.setUser(null);setAuth({reason:'request',then:()=>publish()});}else setError(err instanceof GuestLimited?t.guestLimited:t.submitError);}finally{setBusy(false);}};
 // Feed search: both languages and the BM reference; every word must match; common Arabic spelling variants are ignored.
 const terms=normalize(query).split(/\s+/).filter(Boolean);
 const searched=[...localPosts,...pool].filter(d=>!terms.length||terms.every(w=>searchText(d).includes(w)));
 // Type chips come from the requests that match the search, most common first, with counts.
 const typeCounts=Object.entries(searched.reduce<Record<string,number>>((m,d)=>{m[d.type]=(m[d.type]||0)+1;return m;},{})).sort((a,b)=>b[1]-a[1]);
 const filtered=searched.filter(d=>filter==='all'||d.type===filter||catOf(d.type)===filter).sort(byNewest);
 const publicDemand:Demand={id:t.newRequest,type:r.type,locations:r.locations,min:r.budgetMin,max:r.budgetMax,sizeMin:r.sizeMin,sizeMax:r.sizeMax,features:r.features,matches:0,posted:t.newRequest,note:r.notes,bedrooms:r.bedrooms,bathrooms:r.bathrooms};
 const summary=(d:Demand)=>`${t.demand}: ${title(d)} — ${places(d)}. ${num(d.sizeMin)}–${num(d.sizeMax)} ${t.sqm}. ${money(d.min)}–${money(d.max)} ${t.million}. ${d.features.map(l).join('، ')}`;
 const share=async()=>{try{await navigator.clipboard.writeText(summary(publicDemand));setCopied(true);}catch{setCopied(false);}};
 // One request card, used in the feed, the wizard's review step and the request details.
 // Buyers stay anonymous: no name or contact, only what the buyer wants, its age and the public BM reference.
 const demandCard=(d:Demand,preview=false)=>{const when=d.createdAt?ago(d.createdAt):l(d.posted);return <article className="demand-card" key={d.id} data-cat={catOf(d.type)}><div className="post-head"><PropertyIcon type={d.type} size={48} className="post-icon"/><div><span className="wanted">{t.demand}</span><h3>{title(d)}</h3><p className="post-places"><MapPin size={15} aria-hidden="true"/><span>{places(d)}</span></p><span className="post-when">{when}{d.id!==when&&<> <span className="meta-dot">·</span> <bdi>{d.id}</bdi></>}</span></div></div>{d.note&&<p className="post-note">{l(d.note)}</p>}<div className="post-stats"><div><span>{t.size}</span>{d.sizeMin?<strong dir="ltr">{sizeText(d)} <small>{t.sqm}</small></strong>:<span className="value-missing">{t.notSpecified}</span>}</div><div><span>{t.budget}</span>{d.band==='band_open'?<span className="value-missing">{t.openBudget}</span>:<strong>{budgetText(d)} <small>{t.million}</small></strong>}{d.approx&&d.band&&<small className="budget-band">{t.range}: {l(d.band)}</small>}</div></div>{!!d.features.length&&<div className="chips">{d.features.map(f=><span key={f}>{l(f)}</span>)}</div>}{!preview&&<div className="post-bottom"><button className="text-button" onClick={()=>openDetail(d)}>{t.view}<Arrow size={17}/></button></div>}</article>};

 // Header: the account's first name (links to "My account"), or "Sign in" once we know the visitor is signed out.
 const accountLink=(className:string)=>me?<a href="/account" className={className}><UserRound size={16}/><span>{me.name.split(/\s+/)[0]}</span></a>:me===null?<button type="button" className={className} onClick={()=>setAuth({reason:'account'})}><UserRound size={16}/><span>{t.signIn}</span></button>:null;
 // Who the offer or request is sent as: name, mobile and broker details come from the signed-in account.
 const sendingAs=me&&<p className="sending-as"><UserRound size={16}/><span>{t.sendingAs} <strong>{me.name}</strong> · <bdi dir="ltr">{me.phone}</bdi>{me.broker&&<> · {t.brokerTag}{me.company&&` (${me.company})`}</>}</span><a href="/account" className="text-button">{t.editProfile}</a></p>;
 // Hidden field people never see; bots that fill it are turned away by the server.
 const trapField=<div className="trap-field" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={e=>setTrap(e.target.value)}/></label></div>;
 const signInLine=<p className="guest-signin">{t.haveAccount} <button type="button" className="text-button" onClick={()=>setAuth({reason:'account'})}>{t.signIn}</button></p>;
 // Guest contact details in the wizard (step 6), kept in the request state.
 const wizardGuest=!me&&<fieldset className="guest-fields"><legend>{t.guestTitle}</legend><p className="micro-note">{t.guestNote}</p>
  <div className="field-pair"><Field title={t.name}><input {...inv("w-name")} autoComplete="name" maxLength={100} value={r.name} onChange={e=>update({name:e.target.value})}/></Field><Field title={t.phone}><input {...inv("w-phone")} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="01012345678" maxLength={25} value={r.phone} onChange={e=>update({phone:e.target.value})}/></Field></div>
  <label className="check-option"><input type="checkbox" checked={r.broker} onChange={e=>update({broker:e.target.checked})}/>{t.brokerCheck}</label>
  {r.broker&&<Field title={t.brokerCompany}><input {...inv("w-company")} autoComplete="organization" maxLength={100} value={r.company} onChange={e=>update({company:e.target.value})}/></Field>}
  {trapField}{signInLine}</fieldset>;
 // Guest contact details in the offer and "keep looking" forms (read from the form when sending).
 const formGuest=!me&&<fieldset className="guest-fields"><legend>{t.guestTitle}</legend><p className="micro-note">{t.guestNote}</p>
  <div className="field-pair"><Field title={t.name}><input name="name" required minLength={2} maxLength={100} autoComplete="name"/></Field><Field title={t.phone}><input name="phone" type="tel" inputMode="tel" required autoComplete="tel" dir="ltr" placeholder="01012345678" maxLength={25}/></Field></div>
  <label className="check-option"><input type="checkbox" checked={guestBroker} onChange={e=>setGuestBroker(e.target.checked)}/>{t.brokerCheck}</label>
  {guestBroker&&<Field title={t.brokerCompany}><input name="company" required minLength={2} maxLength={100} autoComplete="organization"/></Field>}
  {trapField}{signInLine}</fieldset>;
 const guestOf=(form:HTMLFormElement)=>{if(me)return {};const f=new FormData(form),v=(k:string)=>String(f.get(k)??'').trim();return {name:v('name'),phone:v('phone'),broker:guestBroker,company:guestBroker?v('company'):'',website:trap};};
 // After a guest sends something: an optional nudge to create an account.
 const trackNudge=!me&&<p className="track-account">{t.trackTitle} <button type="button" className="text-button" onClick={()=>setAuth({reason:'account'})}>{t.trackButton}</button></p>;
 // Posts a seller form; a lost session (401) reopens the sign-in window and the form stays filled in.
 const postSeller=async(url:string,body:Record<string,unknown>,set:(s:'sending'|'done'|'duplicate'|'error'|'idle')=>void)=>{
  set('sending');setFormMsg('');
  try{const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
   if(res.status===401){account.setUser(null);set('idle');setAuth({reason:'offer'});return;}
   const data=await res.json() as {status:string;field?:string};
   if(res.status===429)setFormMsg(t.guestLimited);else if(data.field==='phone')setFormMsg(t.mobileError);else if(data.field==='name')setFormMsg(t.nameError);else if(data.field==='company')setFormMsg(t.companyError);
   set(res.ok&&(data.status==='created'||data.status==='duplicate')?data.status==='created'?'done':'duplicate':'error');}
  catch{set('error');}
 };
 // Live posts send the seller's offer to HubSpot (tasks for the sales team); sample posts only acknowledge locally.
 const sendResponse=(d:Demand,form:HTMLFormElement)=>{
  if(!d.live){setResponse('done');return;}
  const f=new FormData(form),v=(k:string)=>String(f.get(k)??'');
  postSeller('/api/seller-response',{requestId:d.id,size:Number(v('size')),price:Number(v('price')),details:v('details'),...guestOf(form)},setResponse);
 };
 // "Let us keep looking": the seller's property (from the matching form) → HubSpot call task. Demo mode acknowledges locally.
 const sendKeep=(form:HTMLFormElement)=>{
  if(feed.status!=='live'){setKeep('done');return;}
  postSeller('/api/seller-search',{...seller,details:String(new FormData(form).get('details')??''),...guestOf(form)},s=>setKeep(s==='idle'?'form':s));
 };
 // Live request feed: right after the hero for sellers; below the request wizard for buyers.
 const feedSection=<section className="feed-section shell" id="requests"><div className="section-top"><div><h2>{t.feedTitle}</h2><p>{t.feedDesc}</p></div></div><div className="feed-layout"><div className="feed-main"><div className="feed-tools"><label className="searchbox"><Search size={18}/><input type="search" value={query} onChange={e=>{setQuery(e.target.value);setLimit(FEED_PAGE);}} placeholder={t.search} aria-label={t.search}/>{query&&<button type="button" className="search-clear" aria-label={t.searchClear} onClick={()=>{setQuery('');setLimit(FEED_PAGE);}}><X size={16}/></button>}</label></div><div className="filter-row" role="group" aria-label={t.type}><button aria-pressed={filter==='all'} className={filter==='all'?'selected':''} onClick={()=>{setFilter('all');setLimit(FEED_PAGE);}}>{t.all} <span className="chip-count">{num(searched.length)}</span></button>{filter.startsWith('group')&&<button aria-pressed className="selected" onClick={()=>{setFilter('all');setLimit(FEED_PAGE);}}>{t[filter as TypeGroup]} <X size={14}/></button>}{[...typeCounts,...(filter!=='all'&&!filter.startsWith('group')&&!typeCounts.some(([k])=>k===filter)?[[filter,0] as [string,number]]:[])].map(([f,n])=><button key={f} aria-pressed={filter===f} className={filter===f?'selected':''} onClick={()=>{setFilter(f);setLimit(FEED_PAGE);}}><PropertyIcon type={f} size={22}/>{l(f)} <span className="chip-count">{num(n)}</span></button>)}</div><div className="feed-order" aria-live="polite"><span>{requestCount(filtered.length)}</span><span>{t.sort}</span></div><div className="request-list">{filtered.slice(0,limit).map(d=>demandCard(d))}{!filtered.length&&(feed.status==='loading'?<div className="empty" role="status"><p>{t.feedLoading}</p></div>:feed.status==='error'?<div className="empty" role="alert"><p>{t.feedError}</p><button onClick={loadFeed} className="text-button">{t.retry}</button></div>:<div className="empty"><Search size={30}/><p>{t.empty}</p><button onClick={()=>{setQuery('');setFilter('all');}} className="text-button">{t.clear}</button></div>)}</div>{filtered.length>limit&&<button className="load-more" onClick={()=>setLimit(n=>n+FEED_PAGE*2)}>{t.more} <span className="chip-count">{num(filtered.length-limit)}</span><ChevronDown size={16}/></button>}</div><aside className="feed-aside"><h3>{t.sellerMini}</h3><p>{t.sellerMiniDesc}</p><button className="button primary" onClick={()=>audience==='seller'?scroll('matching'):switchAudience('seller')}>{t.find}</button><p className="privacy-note"><strong>{t.private}.</strong> {t.privacy}</p></aside></div></section>;
 return <><header className={`nav-wrap${scrolled||menu?' solid':''}`} ref={headerRef}><nav className="nav shell" aria-label={t.company}><a href="/request-property" className="logo" aria-label={brandName(lang)}><BrandLogo lang={lang}/></a><div className="nav-links"><a href="#requests">{t.navFeed}</a>{audience==='seller'?<a href="#matching">{t.navSeller}</a>:<a href="#request">{t.cta}</a>}</div><div className="nav-actions"><div className="audience-switch" role="group" aria-label={t.tabsLabel}>{(['buyer','seller'] as const).map(a=><button key={a} aria-pressed={audience===a} className={audience===a?'selected':''} onClick={()=>switchAudience(a)}>{a==='buyer'?t.tabBuy:t.tabSell}</button>)}</div><span className="nav-prefs"><ThemeToggle label={t.themeLabel}/><button className="language" onClick={()=>setLang(lang==='ar'?'en':'ar')}><Globe2 size={16}/>{lang==='ar'?'EN':'العربية'}</button></span>{accountLink('account-link')}<button className="button primary nav-cta" onClick={()=>scroll(primaryTarget)}>{t.cta}<Plus size={16}/></button><button ref={menuButton} type="button" className="menu-button" aria-expanded={menu} aria-controls="site-menu" aria-label={menu?t.menuClose:t.menuOpen} onClick={()=>setMenu(v=>!v)}>{menu?<X size={19}/>:<MenuIcon size={19}/>}</button></div></nav>
 {/* Phone and tablet menu (below 800 px): the requests link, theme and language on small phones, and the main action. */}
 {menu&&<div id="site-menu" className="site-menu shell"><a href="#requests" onClick={e=>menuGo(e,'requests')}>{t.navFeed}</a>{me?<><a href="/account">{t.myAccount}</a><button type="button" className="site-menu-item" onClick={()=>{setMenu(false);account.signOut();}}>{t.signOut}</button></>:me===null&&<button type="button" className="site-menu-item" onClick={()=>{setMenu(false);setAuth({reason:'account'});}}>{t.signIn}</button>}<div className="site-menu-prefs"><ThemeToggle label={t.themeLabel}/><button className="language" onClick={()=>setLang(lang==='ar'?'en':'ar')}><Globe2 size={16}/>{lang==='ar'?'EN':'العربية'}</button></div><button className="button primary full" onClick={()=>{setMenu(false);scroll(primaryTarget);}}>{t.cta}<Plus size={16}/></button></div>}</header>
 <main><section className="hero-full">
 <img className="hero-bg" src="/photos/hero-cairo-downtown.webp" alt="" width={1672} height={941} fetchPriority="high"/>
 <div className="hero-inner shell"><h1><span className="hero-line">{t.hero1}</span> <span className="hero-line">{t.hero2}</span></h1><p className="hero-sub">{t.intro.split("\n").map((line,i)=><span key={i} className="hero-sub-line">{line}</span>)}</p>
 {/* Finder, like a property site's search box: tabs switch buying/selling; type and area pre-fill the next step. */}
 <form className="finder" onSubmit={e=>{e.preventDefault();startFinder();}}>
 <div className="finder-tabs" role="group" aria-label={t.tabsLabel}>{(['buyer','seller'] as const).map(a=><button type="button" key={a} aria-pressed={audience===a} className={audience===a?'selected':''} onClick={()=>switchAudience(a)}>{a==='buyer'?t.tabBuy:t.tabSell}</button>)}</div>
 <div className="finder-row"><label className="finder-field"><span>{t.type}</span><select value={finderType} onChange={e=>setFinderType(e.target.value)}><option value="">{t.anyType}</option>{TYPE_GROUPS.map(([g,types])=><optgroup key={g} label={t[g]}>{types.map(p=><option key={p} value={p}>{l(p)}</option>)}</optgroup>)}</select></label><label className="finder-field"><span>{t.location}</span><select value={finderArea} onChange={e=>setFinderArea(e.target.value)}><option value="">{t.anyArea}</option>{areas.map(a=><option key={a} value={a}>{l(a)}</option>)}</select></label><button className="button primary finder-go" type="submit">{audience==='buyer'?t.finderGoBuy:t.find}</button></div>
 <p className="finder-meta" aria-live="polite">{(feed.status==='live'||feed.status==='demo')&&<span><strong>{num(pool.length)}</strong> {t.heroCount}{feed.status==='demo'&&<> · {t.demo}</>}</span>}<span>{t.free}. {t.private}.</span></p>
 </form></div></section>
 {/* Photo tiles: the three request categories with live counts (each filters the feed), plus the main action. */}
 <section className="tiles shell" aria-label={t.tilesLabel}>{TYPE_GROUPS.map(([g])=><button type="button" key={g} className="tile" data-cat={g} onClick={()=>showCategory(g)}><img src={TILE_PHOTOS[g]} alt="" loading="lazy"/><span className="tile-label"><strong>{t[g]}</strong><span>{requestCount(groupCounts[g]||0)}</span></span><Arrow className="tile-arrow" size={20}/></button>)}<button type="button" className="tile tile-action" onClick={()=>scroll(primaryTarget)}><img src="/photos/hero-el-gouna.webp" alt="" loading="lazy"/><span className="tile-label"><strong>{t.cta}</strong><span>{audience==='buyer'?t.tileBuyDesc:t.tileSellDesc}</span></span><Arrow className="tile-arrow" size={20}/></button></section>
 {/* Buyers: the four newest real requests (sellers get the full feed right here instead). */}
 {audience==='buyer'&&latest.length>0&&<section className="latest shell"><div className="section-top"><div><h2>{t.latestTitle}</h2></div><a href="#requests" className="quiet-link">{t.all}</a></div><div className="latest-grid">{latest.map(d=><button type="button" key={d.id} className="latest-card" data-cat={catOf(d.type)} onClick={()=>openDetail(d)}><span className="latest-card-head"><PropertyIcon type={d.type} size={44}/><span className="latest-card-type">{title(d)}</span></span><span className="latest-card-places"><MapPin size={16} aria-hidden="true"/><span>{places(d)}</span></span><span className="latest-card-stats"><span><small>{t.size}</small>{d.sizeMin?<strong><bdi dir="ltr">{sizeText(d)}</bdi> <em>{t.sqm}</em></strong>:<strong className="value-missing">{t.notSpecified}</strong>}</span><span><small>{t.budget}</small>{d.band==='band_open'?<strong className="value-missing">{t.openBudget}</strong>:<strong><bdi>{budgetText(d)}</bdi> <em>{t.million}</em></strong>}</span></span><span className="latest-card-foot"><span className="latest-card-age">{d.createdAt?ago(d.createdAt):l(d.posted)}</span><span className="latest-card-cta">{t.view}<Arrow size={16} aria-hidden="true"/></span></span></button>)}</div></section>}

 {audience==='seller'&&feedSection}

 {audience==='buyer'&&<section className="wizard-section shell" id="request"><div className="wizard-intro"><h2>{t.wizardTitle}</h2><p>{t.wizardDesc}</p><BuyerChat chat={chat} lang={lang} live={!chat.widgetOpen}/></div><div className="wizard"><div className="wizard-progress"><span>{t.step} {num(step)} {t.of} {num(7)}</span><strong>{t.wizardSteps[step-1]}</strong></div><div className="progress-track" role="progressbar" aria-label={t.progressLabel} aria-valuenow={step} aria-valuemin={1} aria-valuemax={7}><span style={{width:`${step/7*100}%`}}/></div><div className="wizard-body" key={step}><h3 ref={heading} tabIndex={-1}>{t.wizardTitles[step-1]}</h3>
  {step===1&&<div className="type-groups" id="w-type" data-invalid={errorField==="w-type"||undefined} aria-describedby={errorField==="w-type"?"wizard-error":undefined}>{TYPE_GROUPS.map(([g,types])=><div key={g} className="type-group" data-cat={g} role="group" aria-labelledby={`tg-${g}`}><h4 id={`tg-${g}`}>{t[g]}</h4><div className="type-tiles">{types.map(p=><button key={p} type="button" className={`type-tile${r.type===p?' selected':''}`} aria-pressed={r.type===p} onClick={()=>update({type:p,...(!residential.includes(p)?{bedrooms:0,bathrooms:0,floor:''}:{})})}><PropertyIcon type={p} size={36}/><span>{l(p)}</span>{r.type===p&&<Check className="type-tile-check" size={15} aria-hidden="true"/>}</button>)}</div></div>)}</div>}
 {step===2&&<><label className="searchbox"><Search size={18}/><input placeholder={t.areaSearch} aria-label={t.areaSearch} value={areaQuery} onChange={e=>setAreaQuery(e.target.value)}/></label><div className="area-options" id="w-areas" role="group" aria-label={t.wizardSteps[1]} data-invalid={errorField==="w-areas"||undefined} aria-describedby={errorField==="w-areas"?"wizard-error":undefined}>{areas.filter(a=>l(a).toLowerCase().includes(areaQuery.toLowerCase())).map(a=><label className="check-option" key={a}><input type="checkbox" checked={r.locations.includes(a)} onChange={()=>update({locations:r.locations.includes(a)?r.locations.filter(x=>x!==a):[...r.locations,a]})}/><MapPin size={16}/>{l(a)}</label>)}</div><small>{num(r.locations.length)} {t.selected}</small></>}
 {step===3&&<><div className="field-pair"><Field title={`${t.min} (${t.egp})`}><input {...inv("w-budget-min")} inputMode="numeric" value={r.budgetMin?r.budgetMin.toLocaleString('en-US'):''} onChange={e=>update({budgetMin:Number(e.target.value.replace(/[^0-9]/g,''))})}/></Field><Field title={`${t.max} (${t.egp})`}><input {...inv("w-budget-max")} inputMode="numeric" value={r.budgetMax?r.budgetMax.toLocaleString('en-US'):''} onChange={e=>update({budgetMax:Number(e.target.value.replace(/[^0-9]/g,''))})}/></Field></div><label className="range-label">{t.max}<input type="range" min="1000000" max="200000000" step="500000" value={r.budgetMax} onChange={e=>update({budgetMax:Number(e.target.value)})}/></label><div className="range-ends"><span>1 {t.million}</span><span>200 {t.million}</span></div><div className="budget-display">{money(r.budgetMin)}–{money(r.budgetMax)} <small>{t.million}</small></div></>}
 {step===4&&<><div className="field-pair"><Field title={`${t.size} ${t.min} (${t.sqm})`}><input {...inv("w-size-min")} type="number" min="1" value={r.sizeMin||''} onChange={e=>update({sizeMin:Number(e.target.value)})}/></Field><Field title={`${t.size} ${t.max} (${t.sqm})`}><input {...inv("w-size-max")} type="number" min="1" value={r.sizeMax||''} onChange={e=>update({sizeMax:Number(e.target.value)})}/></Field></div>{residential.includes(r.type)&&<><div className="field-pair"><Field title={t.bedrooms}><input {...inv("w-bedrooms")} type="number" min="0" max="30" value={r.bedrooms} onChange={e=>update({bedrooms:Number(e.target.value)})}/></Field><Field title={t.bathrooms}><input {...inv("w-bathrooms")} type="number" min="0" max="30" value={r.bathrooms} onChange={e=>update({bathrooms:Number(e.target.value)})}/></Field></div><Field title={`${t.floor} (${t.optional})`}><input value={r.floor} placeholder={t.any} onChange={e=>update({floor:e.target.value})}/></Field></>}</>}
 {step===5&&<div className="must-chips">{features.map(f=><button key={f} aria-pressed={r.features.includes(f)} className={r.features.includes(f)?'selected':''} onClick={()=>update({features:r.features.includes(f)?r.features.filter(x=>x!==f):[...r.features,f]})}>{r.features.includes(f)?<Check size={16}/>:<Plus size={16}/>} {l(f)}</button>)}</div>}
 {step===6&&<><Field title={`${t.notes} (${t.optional})`}><textarea maxLength={700} rows={3} value={r.notes} placeholder={t.notesPlaceholder} onChange={e=>update({notes:e.target.value})}/></Field><p className="micro-note">{t.notePrivacy}</p>{sendingAs}{wizardGuest}<p className="form-privacy"><LockKeyhole size={17}/>{t.privacy}</p><label className="check-option consent"><input {...inv("w-consent")} type="checkbox" checked={r.consent} onChange={e=>update({consent:e.target.checked})}/>{t.consent}</label></>}
 {step===7&&<><p className="preview-label">{t.publicPreview}</p>{demandCard(publicDemand,true)}{residential.includes(r.type)&&<p>{t.bedrooms}: {r.bedrooms||t.any} · {t.bathrooms}: {r.bathrooms||t.any} · {t.floor}: {r.floor||t.any}</p>}<div className="review-edits">{[1,2,3,4,5,6].map(s=><button key={s} onClick={()=>changeStep(s)}>{t.edit} {t.wizardSteps[s-1]}</button>)}</div><p className="form-privacy"><LockKeyhole size={16}/>{t.privacy}</p></>}
 {error&&<p className="error" id="wizard-error" role="alert">{error}</p>}</div><div className="wizard-bottom"><button className="text-button" disabled={step===1||busy} onClick={()=>changeStep(step-1)}>{t.back}</button><button className="button primary" disabled={busy} onClick={next}>{busy?t.publishing:step===7?t.publish:t.next}</button></div></div></section>}
 {audience==='buyer'&&feedSection}
 {audience==='seller'&&<section className="ai-section" id="matching"><div className="shell"><div className="ai-top"><div className="ai-heading"><h2>{t.aiTitle}</h2><p>{t.aiDesc}</p></div>{!!pool.length&&<ul className="ai-stats">{([[pool.length,t.aiStatRequests,UsersRound],[new Set(pool.flatMap(d=>d.locations)).size,t.aiStatAreas,MapPin],[new Set(pool.map(d=>d.type)).size,t.aiStatTypes,Building2]] as const).map(([n,label,Icon])=><li key={label}><span className="ai-stat-icon" aria-hidden="true"><Icon size={22}/></span><strong>{num(n)}</strong><span className="ai-stat-label">{label}</span></li>)}</ul>}</div><div className="ai-workspace"><div className="ai-form"><div className="field-pair"><Field title={t.type}><select value={seller.type} onChange={e=>updateSeller({type:e.target.value,bedrooms:0,bathrooms:0})}>{propertyTypes.map(p=><option key={p} value={p}>{l(p)}</option>)}</select></Field><Field title={t.location}><select value={seller.location} onChange={e=>updateSeller({location:e.target.value})}>{!seller.location&&<option value="" disabled>{t.chooseArea}</option>}{areas.map(a=><option key={a} value={a}>{l(a)}</option>)}</select></Field></div><div className="field-pair"><Field title={`${t.size} (${t.sqm})`}><input type="number" min="1" value={seller.size||''} onChange={e=>updateSeller({size:Number(e.target.value)})}/></Field><Field title={`${t.price} (${t.egp})`}><input inputMode="numeric" placeholder={t.priceOptional} value={seller.price?seller.price.toLocaleString('en-US'):''} onChange={e=>updateSeller({price:Number(e.target.value.replace(/[^0-9]/g,''))})}/></Field></div>{residential.includes(seller.type)&&<div className="field-pair"><Field title={t.bedrooms}><input type="number" min="0" value={seller.bedrooms} onChange={e=>updateSeller({bedrooms:Number(e.target.value)})}/></Field><Field title={t.bathrooms}><input type="number" min="0" value={seller.bathrooms} onChange={e=>updateSeller({bathrooms:Number(e.target.value)})}/></Field></div>}<span className="field-title">{t.featureLabel}</span><div className="must-chips compact">{features.map(f=><button key={f} aria-pressed={seller.features.includes(f)} className={seller.features.includes(f)?'selected':''} onClick={()=>updateSeller({features:seller.features.includes(f)?seller.features.filter(x=>x!==f):[...seller.features,f]})}>{l(f)}</button>)}</div>{aiError&&<p role="alert" className="error">{t.error}</p>}<button className="button primary full" disabled={aiState==='loading'} onClick={()=>runAI()}>{aiState==='loading'?t.scanning:t.aiButton}</button><small className="ai-disclaimer">{feed.status==='live'?t.aiLive:t.aiDemo}</small></div><div className="ai-results" aria-live="polite">{aiState==='idle'&&(chat.enabled?<div className="ai-chat chat-light"><BuyerChat chat={chat} lang={lang} live={!chat.widgetOpen}/></div>:<div className="ai-empty"><h3>{t.aiReady}</h3><p>{t.aiReadyDesc}</p></div>)}{aiState==='loading'&&<div className="ai-empty" role="status"><h3>{t.scanning}</h3></div>}{aiState==='done'&&<>{chat.enabled&&<button type="button" className="text-button ai-back-to-chat" onClick={()=>setAiState('idle')}><Sparkles size={15} aria-hidden="true"/>{t.aiBackToChat}</button>}{!!results.length&&<h3 className="results-title">{num(results.length)} {t.aiResults}</h3>}{!results.length&&<div className="empty no-match"><span className="empty-icon" aria-hidden="true"><Search size={26}/></span><p>{t.noMatch}</p></div>}{results.map((m,i)=><article className="result-card" style={{animationDelay:`${i*120}ms`}} key={m.request.id}><div className="result-top"><strong className="result-type"><PropertyIcon type={m.request.type} size={28}/>{title(m.request)}</strong><span className="result-score">{m.score}% {t.match}</span></div><p>{places(m.request)}</p><div className="match-checks">{[['location',places(m.request)],['size',m.request.sizeMin?`${sizeText(m.request)} ${t.sqm}`:`${t.size}: ${t.notSpecified}`],['budget',m.request.band==='band_open'?`${t.budget}: ${t.openBudget}`:`${budgetText(m.request)} ${t.million}`],['type',l(m.request.type)]].map(([key,value])=><span key={key}>{m.checks[key as keyof typeof m.checks]?<Check size={14}/>:<X size={14}/>} {value}</span>)}</div><div className="result-actions"><button className="button primary" onClick={()=>offerFromMatch(m.request)}>{t.respond}</button><button className="text-button" onClick={()=>openDetail(m.request)}>{t.view}<Arrow size={16}/></button></div></article>)}
 <div className="keep-looking">{keep==='done'||keep==='duplicate'?<><p className="keep-done" role="status"><CheckCircle2 size={20}/>{keep==='duplicate'?t.keepDuplicate:t.keepSent}</p>{trackNudge}</>:keep==='idle'?(results.length?<button className="text-button" onClick={()=>setKeep('form')}>{t.keepLink}<Arrow size={16}/></button>:<button className="button primary" onClick={()=>setKeep('form')}>{t.keepButton}<Arrow size={16}/></button>):<form onSubmit={e=>{e.preventDefault();sendKeep(e.currentTarget);}}><h4>{t.keepTitle}</h4><p>{t.keepDesc}</p><p className="keep-summary">{t.keepSummary}: {l(seller.type)} · {l(seller.location)} · {num(seller.size)} {t.sqm} · {money(seller.price)} {t.million}</p><Field title={`${t.notes} (${t.optional})`}><textarea name="details" rows={2} maxLength={1500}/></Field>{sendingAs}{formGuest}<p className="form-privacy">{t.sellContactLive}</p>{keep==='error'&&<p className="error" role="alert">{formMsg||t.responseError}</p>}<button className="button primary full" type="submit" disabled={keep==='sending'}>{keep==='sending'?t.sendingResponse:t.keepButton}<Send size={17}/></button></form>}</div></>}</div></div></div></section>}
 {audience==='seller'&&<section className="seller-section shell"><div className="seller-photo"><img src="/photos/seller-villa.webp" alt={t.propertyOffer} loading="lazy"/></div><div className="seller-copy"><h2>{t.sellerTitle}</h2><p>{t.sellerDesc}</p><button className="button primary" onClick={()=>scroll('requests')}>{t.browseDemand}<Arrow size={18}/></button></div></section>}
 <section className="faq-section shell"><div><h2>{t.faqTitle}</h2><p>{t.faqIntro}</p></div><div className="faq-list">{t.faq.map(([q,a])=><details key={q}><summary>{q}<Plus size={18}/></summary><p>{a}</p></details>)}</div></section></main>
 <footer className="shell site-footer"><div className="footer-brand"><a href="/request-property" className="logo" aria-label={brandName(lang)}><BrandLogo lang={lang}/></a><p>{t.tagline}</p></div><nav className="footer-links" aria-label={t.footerNav}><a href="#requests">{t.navFeed}</a>{([["buyer","request",t.footerBuy],["seller","matching",t.footerSell]] as const).map(([a,id,text])=>audience===a?<a key={a} href={`#${id}`}>{text}</a>:<button key={a} type="button" onClick={()=>{switchAudience(a);setTimeout(()=>scroll(id),80);}}>{text}</button>)}<a href="/account">{t.myAccount}</a></nav><small>© 2026 belmazad.com · {t.rights}</small></footer>{!(audience==='buyer'&&success)&&<ChatWidget chat={chat} lang={lang} onOpenForm={()=>scroll(audience==='seller'?'matching':'request')}/>}<div className={`mobile-action${targetInView?' is-hidden':''}`} inert={targetInView||undefined} aria-hidden={targetInView||undefined}><span>{t.free} · {t.private}</span><button className="button primary" onClick={()=>scroll(primaryTarget)}>{t.cta}<Plus size={18}/></button></div>
 <Dialog open={!!detail} onOpenChange={open=>{if(!open)setDetail(null);}}><DialogContent className="request-dialog" dir={lang==='ar'?'rtl':'ltr'} showCloseButton={false}><button className="dialog-close" aria-label={t.close} onClick={()=>setDetail(null)}><X/></button><DialogTitle>{respond?t.responseTitle:t.details}</DialogTitle><DialogDescription>{t.detailPrivacy}</DialogDescription>{detail&&!respond&&<>{demandCard(detail,true)}{detail.bedrooms&&<p>{t.bedrooms}: {detail.bedrooms} · {t.bathrooms}: {detail.bathrooms}</p>}<button className="button primary full" onClick={()=>{setRespond(true);setFormMsg('');}}>{t.respond}<Plus size={18}/></button></>}{detail&&respond&&(response==='done'||response==='duplicate'?<div className="response-success"><CheckCircle2 size={42}/><h3>{!detail.live?t.responseDone:response==='duplicate'?t.responseDuplicate:t.responseSent}</h3>{trackNudge}<button className="button primary" onClick={()=>setDetail(null)}>{t.close}</button></div>:<form onSubmit={e=>{e.preventDefault();sendResponse(detail,e.currentTarget);}}><Field title={t.notes}><textarea name="details" required minLength={10} maxLength={1500} rows={3} placeholder={t.offerNotesPlaceholder}/></Field><div className="field-pair"><Field title={`${t.size} (${t.sqm})`}><input name="size" type="number" required min="1" defaultValue={offerPrefill?.size||undefined}/></Field><Field title={`${t.price} (${t.egp})`}><input name="price" type="number" min="0" placeholder={t.priceOptional} defaultValue={offerPrefill?.price||undefined}/></Field></div>{sendingAs}{formGuest}<p className="form-privacy">{detail.live?t.sellContactLive:t.sellContact}</p>{response==='error'&&<p className="error" role="alert">{formMsg||t.responseError}</p>}<button className="button primary full" type="submit" disabled={response==='sending'}>{response==='sending'?t.sendingResponse:detail.live?t.sendResponseLive:t.sendResponse}<Send size={17}/></button></form>)}</DialogContent></Dialog>
 <Dialog open={!!success} onOpenChange={open=>{if(!open)setSuccess('');}}><DialogContent className="success-dialog" dir={lang==='ar'?'rtl':'ltr'} showCloseButton={false}><button className="dialog-close" aria-label={t.close} onClick={()=>setSuccess('')}><X/></button><div className="success-content"><span className="success-icon"><Check size={38}/></span><DialogTitle>{t.success}</DialogTitle><DialogDescription>{successLive?t.successDescLive:t.successDesc}</DialogDescription><span className="reference">{successLive?t.referenceLive:t.reference} <b dir="ltr">{success}</b></span><div className="success-summary">{summary(publicDemand)}</div><ol className="success-timeline">{(successLive?t.timelineLive:t.timeline).map((s,i)=><li key={s} className={i===0?'complete':''}><span>{i===0?<Check size={17}/>:i+1}</span>{s}</li>)}</ol>{!me&&<p className="track-account">{t.trackTitle} <button type="button" className="text-button" onClick={()=>{setSuccess('');setAuth({reason:'account'});}}>{t.trackButton}</button></p>}<div className="success-actions"><button className="button primary" onClick={()=>{setSuccess('');setR({...initialRequest});changeStep(1);scroll('request');}}>{t.another}<Plus size={17}/></button><button className="button outline" onClick={share}><Copy size={16}/>{copied?t.copied:t.share}</button></div></div></DialogContent></Dialog>
 <AuthDialog open={!!auth} lang={lang} reason={auth?.reason??'account'} onClose={()=>setAuth(null)} onDone={u=>{account.setUser(u);const then=auth?.then;setAuth(null);then?.(u);}}/>
 </>;
}
