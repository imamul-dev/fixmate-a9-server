import {Router} from 'express';
import {services,users,id,fail,string,choice,money,categories,modes} from './db.js';
import {verifyToken,verifyTechnician} from './auth.js';
export const listings=Router();
const publicFilter={approvalStatus:'approved',isAvailable:true};
export function fields(body){
 const image=string(body.image,1800);if(!/^https:\/\/i\.ibb\.co\//.test(image)&&!/^\/media\/[a-z]+\.svg$/.test(image))fail(400,'Upload a service image');
 return {title:string(body.title,120),description:string(body.description,4000),category:choice(body.category,categories),basePrice:money(body.basePrice),estimatedDuration:string(body.estimatedDuration,80),serviceMode:choice(body.serviceMode,modes),serviceArea:string(body.serviceArea,150),image};
}
listings.get('/',async(req,res)=>{
 const {q,category,mode,sort,featured}=req.query,filter={...publicFilter};
 if(q){const escaped=string(q,100).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');filter.$or=['title','category'].map(k=>({[k]:{$regex:escaped,$options:'i'}}));}
 if(category)filter.category=choice(category,categories);if(mode)filter.serviceMode=choice(mode,modes);
 const cursor=services.find(filter).sort(sort==='price-asc'?{basePrice:1,_id:1}:sort==='price-desc'?{basePrice:-1,_id:1}:{createdAt:-1,_id:-1});
 if(featured==='1')cursor.limit(6);res.json(await cursor.toArray());
});
listings.get('/mine',verifyToken,verifyTechnician,async(req,res)=>res.json(await services.find({technicianEmail:req.user.email}).sort({createdAt:-1}).toArray()));
listings.get('/:id',async(req,res)=>{
 const item=await services.findOne({_id:id(req.params.id),...publicFilter});if(!item)fail(404,'Service unavailable');
 const technician=await users.findOne({email:item.technicianEmail},{projection:{name:1,image:1,area:1,bio:1}});
 res.json({...item,technician});
});
listings.use(verifyToken,verifyTechnician);
listings.post('/',async(req,res)=>{const data={...fields(req.body),technicianEmail:req.user.email,technicianName:req.user.name,approvalStatus:'pending',isAvailable:true,createdAt:new Date()};await services.insertOne(data);res.status(201).json(data);});
listings.patch('/:id',async(req,res)=>{
 const update=Object.keys(req.body).length===1&&typeof req.body.isAvailable==='boolean'?{isAvailable:req.body.isAvailable}:{...fields(req.body),approvalStatus:'pending'};
 const item=await services.findOneAndUpdate({_id:id(req.params.id),technicianEmail:req.user.email},{$set:update},{returnDocument:'after'});if(!item)fail(404,'Service unavailable');res.json(item);
});
listings.delete('/:id',async(req,res)=>{const result=await services.deleteOne({_id:id(req.params.id),technicianEmail:req.user.email});if(!result.deletedCount)fail(404,'Service unavailable');res.json({ok:true});});
