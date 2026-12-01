import {adminRoute} from '@/src/admin/auth';
import {listMatches} from '@/src/admin/matches';
import {runMatching} from '@/src/matching/run';
import {logActivity} from '@/src/admin/activity';

// Team only. GET: every match to call (newest first). POST: "Find matches now" — run the matcher immediately.
export const maxDuration=60; // HubSpot reads + one AI check per new match can take a while
export const GET=adminRoute(async()=>Response.json({matches:await listMatches()}));
export const POST=adminRoute(async(_request,user)=>{
 const result=await runMatching();
 await logActivity(user,'matches','run_matcher','',JSON.stringify(result).slice(0,300));
 return Response.json({result,matches:await listMatches()});
});
