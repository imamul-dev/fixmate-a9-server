import {Router} from 'express';
import {users,services,bookings,payments,id,choice,fail} from './db.js';
import {verifyToken,verifyAdmin} from './auth.js';
export const admin=Router();admin.use(verifyToken,verifyAdmin);
admin.get('/users',async(req,res)=>res.json(await users.find({},{projection:{name:1,email:1,image:1,role:1,createdAt:1}}).sort({createdAt:-1}).toArray()));
admin.patch('/users/:id/role',async(req,res)=>{
 const target=id(req.params.id);if(target.equals(req.user._id))fail(403,'You cannot change your own role');
 const result=await users.updateOne({_id:target},{$set:{role:choice(req.body.role,['customer','technician','admin'])}});if(!result.matchedCount)fail(404,'User not found');res.json({ok:true});
});
admin.get('/services',async(req,res)=>res.json(await services.find().sort({createdAt:-1}).toArray()));
admin.patch('/services/:id/approval',async(req,res)=>{
 const result=await services.updateOne({_id:id(req.params.id)},{$set:{approvalStatus:choice(req.body.approvalStatus,['approved','rejected'])}});if(!result.matchedCount)fail(404,'Service not found');res.json({ok:true});
});
admin.get('/bookings',async(req,res)=>res.json(await bookings.find().sort({_id:-1}).toArray()));
admin.get('/payments',async(req,res)=>res.json(await payments.find().sort({paidAt:-1}).toArray()));
