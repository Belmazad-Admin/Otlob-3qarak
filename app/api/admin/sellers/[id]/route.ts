import {adminRoute} from '@/src/admin/auth';
import {followUpOffer,OfferError,updateOffer} from '@/src/admin/sellers';
import {logActivity} from '@/src/admin/activity';

// Team only. PATCH {stageId?, notes?}: move the offer or save team notes. POST {note}: create a follow-up call task.
type Ctx={params:Promise<{id:string}>};
const guard=async(ctx:Ctx)=>{const {id}=await ctx.params;return /^\d{1,20}$/.test(id)?id:null;};
const fail=(error:unknown)=>{if(error instanceof OfferError)return Response.json({error:error.message},{status:400});throw error;};

export const PATCH=adminRoute(async(request:Request,user,ctx:Ctx)=>{
 const id=await guard(ctx);if(!id)return Response.json({error:'id'},{status:400});
 const body=await request.json().catch(()=>({})) as {stageId?:string;notes?:string};
 try{
  const stage=await updateOffer(id,body);
  await logActivity(user,'sellers',body.stageId!==undefined?'stage':'notes',`Offer deal ${id}`,body.stageId!==undefined?stage:body.notes??'');
  return Response.json({ok:true});
 }catch(e){return fail(e);}
});
export const POST=adminRoute(async(request:Request,user,ctx:Ctx)=>{
 const id=await guard(ctx);if(!id)return Response.json({error:'id'},{status:400});
 const body=await request.json().catch(()=>({})) as {note?:unknown};
 const note=typeof body.note==='string'?body.note:'';
 try{await followUpOffer(id,note,user.name);await logActivity(user,'sellers','follow_up',`Offer deal ${id}`,note);return Response.json({ok:true});}catch(e){return fail(e);}
});
