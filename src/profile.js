import {Router} from 'express';
import {users,string,fail} from './db.js';
import {verifyToken} from './auth.js';
export const profile=Router();profile.use(verifyToken);
profile.get('/me',(req,res)=>res.json(req.user));
profile.patch('/profile',async(req,res)=>{
 const name=string(req.body.name,120),update={name};
 for(const key of ['phone','area','bio']) update[key]=string(req.body[key]||'',key==='bio'?1000:150,0);
 if(req.body.image){const image=string(req.body.image,1800);if(!/^https:\/\/i\.ibb\.co\//.test(image)&&image!==req.user.image)fail(400,'Upload a profile image');update.image=image;}
 res.json(await users.findOneAndUpdate({_id:req.user._id},{$set:update},{returnDocument:'after'}));
});
profile.post('/image',async(req,res)=>{
 if(!process.env.IMGBB_KEY)fail(503,'Image hosting has not been configured');
 const image=string(req.body.image,5600000);if(!/^[A-Za-z0-9+/]+=*$/.test(image))fail(400,'Invalid image');
 const bytes=Buffer.from(image,'base64');
 if(!(bytes.subarray(0,3).equals(Buffer.from([255,216,255]))||bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'))fail(400,'Choose a JPEG, PNG or WebP image');
 const form=new FormData();form.set('image',image);form.set('key',process.env.IMGBB_KEY);
 const response=await fetch('https://api.imgbb.com/1/upload',{method:'POST',body:form,signal:AbortSignal.timeout(30000)});if(!response.ok)fail(502,'Image upload failed');const body=await response.json();res.json({image:body.data.url});
});
