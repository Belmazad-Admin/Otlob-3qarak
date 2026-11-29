import {env} from '@/src/env';
import {runMatching} from '@/src/matching/run';

// Scheduled matcher run: Vercel Cron (daily, vercel.json) and the hourly Azure Container Apps job (infra/main.bicep)
// call this with "Authorization: Bearer <CRON_SECRET>". Without CRON_SECRET set, it refuses every call.
export const maxDuration=60;
export const dynamic='force-dynamic';

async function handle(request:Request){
 const secret=env.CRON_SECRET;
 if(!secret||request.headers.get('authorization')!==`Bearer ${secret}`)return Response.json({error:'unauthorized'},{status:401});
 try{const result=await runMatching();console.log('matcher:',JSON.stringify(result));return Response.json({ok:true,result});}
 catch(error){console.error('matcher:',error instanceof Error?error.message:error);return Response.json({error:'failed'},{status:500});}
}
export const GET=handle;
export const POST=handle;
