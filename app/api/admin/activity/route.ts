import {adminRoute} from '@/src/admin/auth';
import {listActivity} from '@/src/admin/activity';

// Supervisors only: the activity log, newest first. Query: admin=<id>, from=<ms>, to=<ms>, limit (max 500).
const num=(v:string|null)=>v&&/^\d{1,15}$/.test(v)?Number(v):null;
export const GET=adminRoute(async request=>{
 const q=new URL(request.url).searchParams;
 return Response.json({activity:await listActivity({adminId:num(q.get('admin')),from:num(q.get('from')),to:num(q.get('to')),limit:num(q.get('limit'))??300})});
},{supervisor:true});
