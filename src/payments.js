import Stripe from 'stripe';
import {Router} from 'express';
import {bookings,payments,id,fail} from './db.js';
import {origin,verifyToken,verifyCustomer} from './auth.js';
function stripe(){if(!process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_'))fail(503,'Stripe test mode is not configured');return new Stripe(process.env.STRIPE_SECRET_KEY);}
async function settle(session,email){
 if(session.livemode||session.payment_status!=='paid'||!session.payment_intent)fail(409,'Payment is not confirmed');
 const job=await bookings.findOne({_id:id(session.metadata.bookingId),customerEmail:session.metadata.customerEmail,status:'completed'});
 if(!job||email&&email!==job.customerEmail)fail(403,'Payment unavailable');
 if(session.currency!=='usd'||session.amount_total!==Math.round(job.finalAmount*100))fail(409,'Payment amount mismatch');
 const record={bookingId:String(job._id),serviceTitle:job.serviceTitle,customerEmail:job.customerEmail,customerName:job.customerName,technicianEmail:job.technicianEmail,technicianName:job.technicianName,amount:job.finalAmount,currency:'usd',transactionId:session.payment_intent,stripeSessionId:session.id,paymentStatus:'paid',paidAt:new Date()};
 try{await payments.updateOne({bookingId:record.bookingId},{$setOnInsert:record},{upsert:true});}catch(e){if(e.code!==11000)throw e;}
 const saved=await payments.findOne({bookingId:record.bookingId});if(saved?.stripeSessionId!==session.id)fail(409,'Another payment already exists');
 await bookings.updateOne({_id:job._id},{$set:{paymentStatus:'paid'}});return saved;
}
export async function webhook(req,res){
 const client=stripe();let event;
 try{event=client.webhooks.constructEvent(req.body,req.headers['stripe-signature'],process.env.STRIPE_WEBHOOK_SECRET);}catch{fail(400,'Invalid webhook signature');}
 if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)&&event.data.object.payment_status==='paid')await settle(event.data.object);
 res.json({received:true});
}
export const billing=Router();billing.use(verifyToken,verifyCustomer);
billing.get('/my',async(req,res)=>res.json(await payments.find({customerEmail:req.user.email}).sort({paidAt:-1}).toArray()));
billing.get('/verify',async(req,res)=>res.json(await settle(await stripe().checkout.sessions.retrieve(String(req.query.session_id)),req.user.email)));
billing.post('/create-checkout-session',async(req,res)=>{
 const job=await bookings.findOne({_id:id(req.body.bookingId),customerEmail:req.user.email,status:'completed',paymentStatus:'unpaid'});if(!job)fail(409,'Only your completed unpaid jobs can be paid');
 const client=stripe();let prior;
 if(job.checkoutId){prior=await client.checkout.sessions.retrieve(job.checkoutId);if(prior.status==='open')return res.json({url:prior.url});if(prior.status==='complete'){await settle(prior,req.user.email);return res.json({url:origin+'/payment/success?session_id='+prior.id});}}
 const bookingId=String(job._id),session=await client.checkout.sessions.create({mode:'payment',payment_method_types:['card'],customer_email:job.customerEmail,line_items:[{quantity:1,price_data:{currency:'usd',unit_amount:Math.round(job.finalAmount*100),product_data:{name:job.serviceTitle}}}],success_url:origin+'/payment/success?session_id={CHECKOUT_SESSION_ID}',cancel_url:origin+'/payment/cancel',metadata:{bookingId,customerEmail:job.customerEmail}},{idempotencyKey:'fixmate-'+bookingId+'-'+(prior?.id||'first')});
 await bookings.updateOne({_id:job._id,paymentStatus:'unpaid'},{$set:{checkoutId:session.id}});res.json({url:session.url});
});
