import {adminRoute} from '@/src/admin/auth';
import {approveAdmin,rejectAdmin,resetAdmin,setAdminDisabled,setAdminRole,TeamError} from '@/src/admin/team';
import {logActivity} from '@/src/admin/activity';

// Supervisors only. POST {action:'approve'|'reject'} for team-access requests; {action:'reset'} → temporary password (shown once); {action:'disable'|'enable'};
// {action:'role',role:'admin'|'supervisor'}. Nobody can change their own access here, and the last active
// supervisor can't be disabled or demoted.
type Ctx={params:Promise<{id:string}>};
export const POST=adminRoute(async(request:Request,user,ctx:Ctx)=>{
 const {id:raw}=await ctx.params;if(!/^\d{1,9}$/.test(raw))return Response.json({error:'id'},{status:400});
 const id=Number(raw),body=await request.json().catch(()=>({})) as {action?:string;role?:unknown};
 try{
  if(body.action==='approve'){const a=await approveAdmin(id);await logActivity(user,'team','approve',a.email);return Response.json({ok:true});}
  if(body.action==='reject'){const a=await rejectAdmin(id);await logActivity(user,'team','reject',a.email);return Response.json({ok:true});}
  if(body.action==='reset'){const {admin,password}=await resetAdmin(id,user);await logActivity(user,'team','reset_password',admin.email);return Response.json({password});}
  if(body.action==='disable'||body.action==='enable'){const a=await setAdminDisabled(id,body.action==='disable',user);await logActivity(user,'team',body.action,a.email);return Response.json({ok:true});}
  if(body.action==='role'){const a=await setAdminRole(id,body.role,user);await logActivity(user,'team','role',a.email,String(body.role));return Response.json({ok:true});}
  return Response.json({error:'action'},{status:400});
 }catch(e){if(e instanceof TeamError)return Response.json({error:e.message},{status:e.message==='not-found'?404:400});throw e;}
},{supervisor:true});
