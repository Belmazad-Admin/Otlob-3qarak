import {AdminAuthError,changeOwnPassword,databaseReady,endSession,login,logoutCookie,registrationOpen,session,setupFirstSupervisor,setupKeyReady,setupNeeded} from '@/src/admin/auth';
import {logActivity} from '@/src/admin/activity';

// GET: who is signed in, and whether the one-time supervisor setup is open.
// POST {email,password}: sign in. POST {setup:true,key,name,email,password}: create the first supervisor (only while
// no admin exists). PATCH {current,password}: change your own password. DELETE: sign out.
const noStore={'cache-control':'no-store'};
const crossSite=(request:Request)=>{const origin=request.headers.get('origin');return !!origin&&new URL(origin).host!==new URL(request.url).host;};
const fail=(error:unknown)=>{
 if(error instanceof AdminAuthError)return Response.json({error:error.message},{status:error.message==='locked'?429:error.message==='invalid'||error.message==='disabled'||error.message==='pending'?401:400,headers:noStore});
 console.error('admin session:',error instanceof Error?error.message:error);return Response.json({error:'server'},{status:502,headers:noStore});
};

export async function GET(request:Request){
 if(!databaseReady())return Response.json({configured:false,setup:false,user:null},{headers:noStore});
 try{
  const user=await session(request);
  const setup=!user&&await setupNeeded();
  return Response.json({configured:true,setup,setupKey:setupKeyReady(),registration:!user&&!setup&&await registrationOpen(),user},{headers:noStore});
 }catch(e){return fail(e);}
}
export async function POST(request:Request){
 if(crossSite(request))return Response.json({error:'forbidden'},{status:403,headers:noStore});
 const body=await request.json().catch(()=>({})) as Record<string,unknown>;
 try{
  const {user,cookie}=body.setup===true?await setupFirstSupervisor(body,request):await login(body,request);
  await logActivity(user,'session',body.setup===true?'setup':'sign_in');
  return Response.json({user},{headers:{...noStore,'set-cookie':cookie}});
 }catch(e){return fail(e);}
}
export async function PATCH(request:Request){
 if(crossSite(request))return Response.json({error:'forbidden'},{status:403,headers:noStore});
 try{
  const user=await session(request);if(!user)return Response.json({error:'unauthorized'},{status:401,headers:noStore});
  const cookie=await changeOwnPassword(user,await request.json().catch(()=>({})) as Record<string,unknown>,request);
  await logActivity(user,'session','change_password');
  return Response.json({ok:true},{headers:{...noStore,'set-cookie':cookie}});
 }catch(e){return fail(e);}
}
export async function DELETE(request:Request){
 try{const user=await session(request);if(user)await logActivity(user,'session','sign_out');await endSession(request);}catch{/* signing out always clears the cookie */}
 return Response.json({ok:true},{headers:{...noStore,'set-cookie':logoutCookie}});
}
