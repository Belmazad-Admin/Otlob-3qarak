import {hubspotConfigured} from '@/src/hubspot/client';
import {submitSellerSearch,validateSearch} from '@/src/hubspot/sellerResponse';
import {guestBrake,recordSubmission,submitterRoute} from '@/src/auth/accounts';

// "خلّينا ندوّرلك / Let us keep looking": a seller with no matching request asks the team to keep looking.
// Signed in: name, mobile and broker details come from the account; guest: from the form.
export const POST=submitterRoute(async(request,body,who)=>{
 if(!hubspotConfigured())return Response.json({status:'unconfigured'},{status:503});
 const input=validateSearch({...body,name:who.name,phone:who.phone,broker:who.broker,company:who.company});
 if(!(await guestBrake(request,who)))return Response.json({status:'limited'},{status:429});
 const result=await submitSellerSearch({...input,email:who.email,account:!!who.user});
 if(result.status==='created'&&who.user)await recordSubmission(who.user,{kind:'keep_looking',ref:'',contactId:result.contactId,dealId:result.dealId,
  summary:{type:input.type,location:input.location,size:input.size,sizeMax:input.sizeMax,price:input.price,bedrooms:input.bedrooms,bathrooms:input.bathrooms,features:input.features,details:input.details}})
  .catch(error=>console.error('seller-search: not recorded on account',error instanceof Error?error.message:error));
 return Response.json({status:result.status});
});
