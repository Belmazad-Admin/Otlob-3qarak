import {hubspotConfigured} from '@/src/hubspot/client';
import {submitBuyerRequest,validateBuyerRequest} from '@/src/hubspot/buyerRequest';
import {guestBrake,recordSubmission,submitterRoute} from '@/src/auth/accounts';

// Buyer wizard "انشر طلبي": HubSpot contact (Pending) + review task; public only after approval in /admin.
// Signed in: name, mobile and broker details come from the account. Guest: from the form (name + Egyptian mobile),
// with the guest brakes in src/auth/accounts.ts. Only signed-in requests are recorded on an account.
export const POST=submitterRoute(async(request,body,who)=>{
 if(!hubspotConfigured())return Response.json({status:'unconfigured'},{status:503});
 const input=validateBuyerRequest({...body,name:who.name,phone:who.phone,broker:who.broker,company:who.company});
 if(!(await guestBrake(request,who)))return Response.json({status:'limited'},{status:429});
 const result=await submitBuyerRequest(input,who.email,!!who.user);
 if(result.status==='created'&&who.user)await recordSubmission(who.user,{kind:'buyer_request',ref:result.reference,contactId:result.contactId,
  summary:{type:input.type,locations:input.locations,sizeMin:input.sizeMin,sizeMax:input.sizeMax,budgetMin:input.budgetMin,budgetMax:input.budgetMax,features:input.features,bedrooms:input.bedrooms,bathrooms:input.bathrooms,notes:input.notes}})
  .catch(error=>console.error('buyer-request: not recorded on account',error instanceof Error?error.message:error));
 return Response.json({status:result.status,reference:result.reference});
});
