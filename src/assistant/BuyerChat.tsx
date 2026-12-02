'use client';
// Chat assistant. The visitor writes freely (Arabic or English); /api/buyer-assistant (OpenAI) replies and returns the
// form fields it understood. Buyer mode fills the 7-step request wizard; seller mode fills the "find your buyer" form
// and the page then ranks matching buyer requests. Hidden when the server has no OPENAI_API_KEY. Nothing is published.
//
// One conversation (useBuyerChat, held by the page) is shown in two places: inside the blue "What property is on your
// mind?" panel (buyer view only), and in the floating widget in the bottom corner (ChatWidget, both views).
import {useCallback,useEffect,useRef,useState} from 'react';
import {Send,Sparkles,Check,RotateCcw,X,MessageCircle,ArrowDown,ClipboardCheck} from 'lucide-react';
import {content,label,type Lang} from '../content';
import type {AssistantFields,ChatMode,SellerFields} from './buyerAssistant';
import {scrollBehavior} from '../motion';

// ready: the buyer assistant has everything it needs; the latest such reply offers "Review and post my request".
type Turn={role:'user'|'assistant';text:string;filled?:string;ready?:boolean};
export type ChatFields=AssistantFields|SellerFields;

export function useBuyerChat(lang:Lang,mode:ChatMode,onFields:(fields:ChatFields,ready:boolean)=>void,onReview?:()=>void){
 const t=content[lang];
 const [enabled,setEnabled]=useState(false),[turns,setTurns]=useState<Turn[]>([]),[input,setInput]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const [widgetOpen,setWidgetOpen]=useState(false);
 // The page's handler changes every render; keep the latest one without re-creating send().
 const fieldsRef=useRef(onFields);
 useEffect(()=>{fieldsRef.current=onFields;});
 useEffect(()=>{fetch('/api/buyer-assistant',{cache:'no-store'}).then(r=>r.json() as Promise<{enabled?:boolean}>).then(d=>setEnabled(!!d.enabled)).catch(()=>setEnabled(false));},[]);
 // Switching between buying and selling starts a fresh conversation: the two assistants fill different forms.
 const [chatMode,setChatMode]=useState(mode);
 if(chatMode!==mode){setChatMode(mode);setTurns([]);setNotice('');setInput('');}

 const num=(n:number)=>new Intl.NumberFormat(lang==='ar'?'ar-EG':'en-EG',{maximumFractionDigits:1}).format(n);
 // A one-line summary of what the form now holds, shown under the assistant's reply.
 const summary=(f:ChatFields)=>('location' in f
  ?[f.type&&label(f.type,lang),f.location&&label(f.location,lang),f.size?`${num(f.size)} ${t.sqm}`:'',f.price?`${num(f.price/1e6)} ${t.million}`:'',
    f.bedrooms?`${f.bedrooms} ${t.bedrooms}`:'',...f.features.map(k=>label(k,lang))]
  :[f.type&&label(f.type,lang),f.locations.map(k=>label(k,lang)).join(lang==='ar'?'، ':', '),
    f.noBudget?`${t.budget}: ${t.openBudget}`:f.budgetMax?`${f.budgetMin&&f.budgetMin!==f.budgetMax?`${num(f.budgetMin/1e6)}–`:''}${num(f.budgetMax/1e6)} ${t.million}`:'',f.noSize?t.anySize:f.sizeMin?`${num(f.sizeMin)}${f.sizeMax&&f.sizeMax!==f.sizeMin?`–${num(f.sizeMax)}`:''} ${t.sqm}`:'',
    f.bedrooms?`${f.bedrooms} ${t.bedrooms}`:'',...f.features.map(k=>label(k,lang))]).filter(Boolean).join(' · ');

 async function send(text:string){
  const message=text.trim().slice(0,600);if(!message||busy)return;
  const next=[...turns,{role:'user' as const,text:message}];
  setTurns(next);setInput('');setBusy(true);setNotice('');
  try{
   const res=await fetch('/api/buyer-assistant',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({lang,mode,messages:next.map(({role,text})=>({role,text}))})});
   const data=await res.json().catch(()=>({})) as {status?:string;field?:string;reply?:string;fields?:ChatFields;ready?:boolean};
   if(res.ok&&data.reply&&data.fields){
    fieldsRef.current(data.fields,!!data.ready);
    setTurns([...next,{role:'assistant',text:data.reply,filled:summary(data.fields),ready:mode==='buyer'&&!!data.ready}]);
   }else{setTurns(turns);setInput(message);setNotice(res.status===429?t.chatLimit:data.status==='paused'?t.chatPaused:data.field==='too-long'?t.chatLong:t.chatError);}
  }catch{setTurns(turns);setInput(message);setNotice(t.chatError);}
  finally{setBusy(false);}
 }
 const restart=()=>{setTurns([]);setNotice('');};
 // Review: closes the corner widget and hands over to the request form for checking and posting.
 const review=onReview?()=>{setWidgetOpen(false);onReview();}:undefined;
 return {enabled,mode,turns,input,setInput,busy,notice,send,restart,widgetOpen,setWidgetOpen,review};
}
export type BuyerChatState=ReturnType<typeof useBuyerChat>;

// Wording that differs between the buyer and the seller assistant.
const chatCopy=(t:typeof content.ar,mode:ChatMode)=>mode==='seller'
 ?{label:t.sellerChatLabel,filled:t.sellerChatFilled,greeting:t.sellerChatGreeting,examples:t.sellerChatExamples,placeholder:t.sellerChatPlaceholder,toForm:t.sellerChatToForm,open:t.sellerChatOpen}
 :{label:t.chatLabel,filled:t.chatFilled,greeting:t.chatGreeting,examples:t.chatExamples,placeholder:t.chatPlaceholder,toForm:t.chatToForm,open:t.chatOpen};

// The conversation itself: messages, example prompts, input and footer.
export default function BuyerChat({chat,lang,autoFocus=false,live=true}:{chat:BuyerChatState;lang:Lang;autoFocus?:boolean;live?:boolean}){
 const t=content[lang],c=chatCopy(t,chat.mode);
 const log=useRef<HTMLDivElement>(null),box=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{log.current?.scrollTo({top:log.current.scrollHeight,behavior:scrollBehavior()});},[chat.turns,chat.busy]);
 useEffect(()=>{if(autoFocus)box.current?.focus({preventScroll:true});},[autoFocus]);
 if(!chat.enabled)return null;
 const submit=(text:string)=>{chat.send(text).finally(()=>setTimeout(()=>box.current?.focus({preventScroll:true}),0));};

 return <div className="chat" role="region" aria-label={c.label}>
  <div className="chat-log" ref={log} role="log" aria-live={live?'polite':'off'}>
   <p className="chat-msg assistant"><Sparkles size={15} aria-hidden="true"/><span>{c.greeting}</span></p>
   {chat.turns.map((m,i)=><div key={i} className={`chat-msg ${m.role}`}>{m.role==='assistant'&&<Sparkles size={15} aria-hidden="true"/>}<span>{m.text}{m.filled&&<small className="chat-filled"><Check size={13} aria-hidden="true"/>{c.filled}: {m.filled}</small>}{m.ready&&i===chat.turns.length-1&&chat.review&&<button type="button" className="button primary chat-review" onClick={chat.review}><ClipboardCheck size={16} aria-hidden="true"/>{t.chatReview}</button>}</span></div>)}
   {chat.busy&&<p className="chat-msg assistant chat-typing" role="status"><Sparkles size={15} aria-hidden="true"/><span>{t.chatThinking}</span></p>}
  </div>
  {!chat.turns.length&&<div className="chat-examples">{c.examples.map(x=><button type="button" key={x} onClick={()=>submit(x)} disabled={chat.busy}>{x}</button>)}</div>}
  {chat.notice&&<p className="chat-notice" role="alert">{chat.notice}</p>}
  <form className="chat-form" onSubmit={e=>{e.preventDefault();submit(chat.input);}}>
   <textarea ref={box} value={chat.input} onChange={e=>chat.setInput(e.target.value)} rows={1} maxLength={600} placeholder={c.placeholder} aria-label={c.placeholder}
    onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit(chat.input);}}}/>
   <button type="submit" className="chat-send" disabled={chat.busy||!chat.input.trim()} aria-label={t.chatSend}><Send size={18}/></button>
  </form>
  <div className="chat-foot"><span>{t.chatPrivacy}</span>{!!chat.turns.length&&<button type="button" onClick={chat.restart} disabled={chat.busy}><RotateCcw size={13}/>{t.chatRestart}</button>}</div>
 </div>;
}

// Floating chat button fixed to the bottom-right corner; opens the same conversation in a small window.
export function ChatWidget({chat,lang,onOpenForm}:{chat:BuyerChatState;lang:Lang;onOpenForm:()=>void}){
 const t=content[lang],c=chatCopy(t,chat.mode);
 const launcher=useRef<HTMLButtonElement>(null);
 const {widgetOpen:open,setWidgetOpen:setOpen}=chat;
 const close=useCallback(()=>{setOpen(false);setTimeout(()=>launcher.current?.focus(),0);},[setOpen]);
 useEffect(()=>{
  if(!open)return;
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};
  window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);
 },[open,close]);
 if(!chat.enabled)return null;
 return <div className="chat-widget">
  {open&&<div className="chat-widget-panel" id="chat-widget-panel" role="dialog" aria-label={c.label} dir={lang==='ar'?'rtl':'ltr'}>
   <div className="chat-widget-head"><strong><Sparkles size={16} aria-hidden="true"/>{c.label}</strong>
    <button type="button" className="chat-widget-close" aria-label={t.close} onClick={close}><X size={18}/></button></div>
   <BuyerChat chat={chat} lang={lang} autoFocus/>
   <button type="button" className="chat-widget-form" onClick={()=>{setOpen(false);onOpenForm();}}><ArrowDown size={14} aria-hidden="true"/>{c.toForm}</button>
  </div>}
  <button ref={launcher} type="button" className={`chat-launcher${open?' open':''}`} aria-expanded={open} aria-controls="chat-widget-panel"
   aria-label={open?t.close:c.open} onClick={()=>open?close():setOpen(true)}>{open?<X size={22}/>:<MessageCircle size={24}/>}</button>
 </div>;
}
