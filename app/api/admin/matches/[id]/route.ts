import {adminRoute} from '@/src/admin/auth';
import {MatchError,updateMatch} from '@/src/admin/matches';
import {logActivity} from '@/src/admin/activity';

// Team only. PATCH {status?, notes?}: move a match along (new → called buyer/seller → done / not a fit) or save notes.
type Ctx={params:Promise<{id:string}>};
export const PATCH=adminRoute(async(request:Request,user,ctx:Ctx)=>{
 const {id}=await ctx.params;
 if(!/^\d{1,9}$/.test(id))return Response.json({error:'id'},{status:400});
 const body=await request.json().catch(()=>({})) as {status?:unknown;notes?:unknown};
 try{
  await updateMatch(Number(id),body,user.name);
  await logActivity(user,'matches',body.status!==undefined?'status':'notes',`Match #${id}`,body.status!==undefined?String(body.status):typeof body.notes==='string'?body.notes:'');
  return Response.json({ok:true});
 }
 catch(e){if(e instanceof MatchError)return Response.json({error:e.message},{status:e.message==='not-found'?404:400});throw e;}
});
