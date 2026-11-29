import {adminRoute} from '@/src/admin/auth';
import {listMatches} from '@/src/admin/matches';
import {runMatching} from '@/src/matching/run';

// Team only. GET: every match to call (newest first). POST: "Find matches now" — run the matcher immediately.
export const maxDuration=60; // HubSpot reads + one AI check per new match can take a while
export const GET=adminRoute(async()=>Response.json({matches:await listMatches()}));
export const POST=adminRoute(async()=>Response.json({result:await runMatching(),matches:await listMatches()}));
