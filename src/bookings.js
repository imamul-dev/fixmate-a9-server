import {Router} from 'express';
import {bookings,services,id,string,fail,money} from './db.js';
import {verifyToken,verifyCustomer,verifyTechnician} from './auth.js';
export const jobs=Router();jobs.use(verifyToken);
jobs.get('/my',verifyCustomer,async(req,res)=>res.json(await bookings.find({customerEmail:req.user.email}).sort({_id:-1}).toArray()));
jobs.get('/technician',verifyTechnician,async(req,res)=>res.json(await bookings.find({technicianEmail:req.user.email}).sort({_id:-1}).toArray()));
jobs.post('/',verifyCustomer,async(req,res)=>{
 const b=req.body,s=await services.findOne({_id:id(b.serviceId),approvalStatus:'approved',isAvailable:true});
 if(!s)fail(404,'Service unavailable');if(s.technicianEmail===req.user.email)fail(403,'Cannot request your own service');
 const date=string(b.preferredDate,10),preferredDate=new Date(date+'T00:00:00Z');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+preferredDate)||preferredDate.toISOString().slice(0,10)!==date||date<today)fail(400,'Choose today or a future date');
 const job={serviceId:String(s._id),serviceTitle:s.title,serviceImage:s.image,category:s.category,technicianEmail:s.technicianEmail,technicianName:s.technicianName,basePrice:s.basePrice,finalAmount:s.basePrice,customerName:req.user.name,customerEmail:req.user.email,customerPhone:string(b.customerPhone,40),address:string(b.address,400),preferredDate,problemDescription:string(b.problemDescription,4000,20),status:'requested',active:true,paymentStatus:'unpaid'};
 try{await bookings.insertOne(job);}catch(error){if(error.code===11000)fail(409,'You already have an active request for this service');throw error;}res.status(201).json(job);
});
jobs.patch('/:id/cancel',verifyCustomer,async(req,res)=>{
 const job=await bookings.findOneAndUpdate({_id:id(req.params.id),customerEmail:req.user.email,status:'requested'},{$set:{status:'cancelled',active:false}},{returnDocument:'after'});
 if(!job)fail(409,'Only your requested jobs can be cancelled');res.json(job);
});
jobs.patch('/:id/status',verifyTechnician,async(req,res)=>{
 const next=req.body.status,previous=new Map([['accepted','requested'],['rejected','requested'],['in-progress','accepted'],['completed','in-progress']]).get(next);
 if(!previous)fail(400,'Invalid job transition');const update={status:next,active:['accepted','in-progress'].includes(next)};
 if(next==='completed')update.finalAmount=money(req.body.finalAmount);
 const job=await bookings.findOneAndUpdate({_id:id(req.params.id),technicianEmail:req.user.email,status:previous},{$set:update},{returnDocument:'after'});
 if(!job)fail(409,'This status change is unavailable');res.json(job);
});
