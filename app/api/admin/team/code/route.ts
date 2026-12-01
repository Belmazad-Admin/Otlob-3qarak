import {adminRoute} from '@/src/admin/auth';
import {setTeamCode,teamCodeInfo,TeamError} from '@/src/admin/team';
import {logActivity} from '@/src/admin/activity';

// Supervisors only. GET: whether a team code is set (never the code itself). PUT {code}: set a new code (6+ characters);
// PUT {code:null}: turn "Request team access" off.
export const GET=adminRoute(async()=>Response.json(await teamCodeInfo()),{supervisor:true});
export const PUT=adminRoute(async(request,user)=>{
 const {code}=await request.json().catch(()=>({})) as {code?:unknown};
 try{await setTeamCode(code===undefined?'':code,user);}catch(e){if(e instanceof TeamError)return Response.json({error:e.message},{status:400});throw e;}
 await logActivity(user,'team',code===null?'close_signup':'team_code');
 return Response.json(await teamCodeInfo());
},{supervisor:true});
