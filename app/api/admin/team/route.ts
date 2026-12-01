import {adminRoute} from '@/src/admin/auth';
import {createAdmin,listTeam} from '@/src/admin/team';
import {logActivity} from '@/src/admin/activity';

// Supervisors only. GET: every admin with their last sign-in and this week's work. POST {name,email,role}: add an
// admin; the temporary password is returned once and must be changed at their first sign-in.
export const GET=adminRoute(async()=>Response.json({team:await listTeam()}),{supervisor:true});
export const POST=adminRoute(async(request,user)=>{
 const {admin,password}=await createAdmin(await request.json().catch(()=>({})) as Record<string,unknown>,user);
 await logActivity(user,'team','add_admin',admin.email,admin.role);
 return Response.json({id:admin.id,password});
},{supervisor:true});
