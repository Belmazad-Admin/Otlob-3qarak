import {hubspotConfigured} from '@/src/hubspot/client';
import {submitSellerResponse,validate} from '@/src/hubspot/sellerResponse';
import {guestBrake,recordSubmission,submitterRoute} from '@/src/auth/accounts';

// A seller answers a live buyer request: creates HubSpot tasks for the sales team (src/hubspot/sellerResponse.ts).
// Signed in: name, mobile and broker details come from the account; guest: from the form.
export const POST=submitterRoute(async(request,body,who)=>{
 if(!hubspotConfigured())return Response.json({status:'unconfigured'},{status:503});
 const input=validate({...body,name:who.name,phone:who.phone,broker:who.broker,company:who.company});
 if(!(await guestBrake(request,who)))return Response.json({status:'limited'},{status:429});
 const result=await submitSellerResponse({...input,email:who.email,account:!!who.user});
 if(result.status==='created'&&who.user)await recordSubmission(who.user,{kind:'offer',ref:input.requestId,contactId:result.contactId,dealId:result.dealId,
  summary:{requestId:input.requestId,size:input.size,price:input.price,details:input.details}})
  .catch(error=>console.error('seller-response: not recorded on account',error instanceof Error?error.message:error));
 return Response.json({status:result.status});
});
