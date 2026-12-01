import {AdminAuthError,registerAdmin} from '@/src/admin/auth';
import {logActivity} from '@/src/admin/activity';

// Public: "Request team access" from the /admin sign-in page. Needs the team code a supervisor sets in Team.
// POST {code,name,email,phone,password} → a pending normal-admin account; no access until a supervisor approves.
const noStore={'cache-control':'no-store'};
export async function POST(request:Request){
 const origin=request.headers.get('origin');
 if(origin&&new URL(origin).host!==new URL(request.url).host)return Response.json({error:'forbidden'},{status:403,headers:noStore});
 try{
  const admin=await registerAdmin(await request.json().catch(()=>({})) as Record<string,unknown>,request);
  await logActivity(admin,'team','request_access',admin.email);
  return Response.json({ok:true},{headers:noStore});
 }catch(error){
  if(error instanceof AdminAuthError)return Response.json({error:error.message},{status:error.message==='locked'?429:400,headers:noStore});
  console.error('admin register:',error instanceof Error?error.message:error);return Response.json({error:'server'},{status:502,headers:noStore});
 }
}
