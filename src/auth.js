import {createAuthMiddleware,APIError} from 'better-auth/api';
import {betterAuth} from 'better-auth';
import {mongodbAdapter} from '@better-auth/mongo-adapter';
import {fromNodeHeaders} from 'better-auth/node';
import jwt from 'jsonwebtoken';
import {db,users,id,fail} from './db.js';
export const origin=new URL(process.env.PUBLIC_ORIGIN).origin;
export const auth=betterAuth({
  baseURL:origin,secret:process.env.BETTER_AUTH_SECRET,trustedOrigins:[origin],
  database:mongodbAdapter(db),emailAndPassword:{enabled:true,minPasswordLength:6},
  user:{additionalFields:{role:{type:'string',required:false,defaultValue:'customer'},...Object.fromEntries(['phone','area','bio'].map(k=>[k,{type:'string',required:false}]))}},
  hooks:{before:createAuthMiddleware(async ctx=>{
    if(ctx.path==='/sign-up/email'&&(!/[A-Z]/.test(ctx.body?.password||'')||!/[a-z]/.test(ctx.body?.password||'')))throw new APIError('BAD_REQUEST',{message:'Include uppercase and lowercase letters'});
  })},
  databaseHooks:{user:{create:{before:async user=>({data:{...user,role:user.role==='technician'?'technician':'customer'}})}}},
  disabledPaths:['/update-user','/change-email','/delete-user']
});
export async function session(req){return auth.api.getSession({headers:fromNodeHeaders(req.headers)});}
export async function token(req,res){
 const data=await session(req);if(!data)fail(401,'Sign in to continue');
 res.set('Cache-Control','no-store').json({token:jwt.sign({sub:data.user.id,sid:data.session.id},process.env.JWT_SECRET,{expiresIn:'10m',issuer:'fixmate'})});
}
export async function verifyToken(req,res,next){
 let payload;try{payload=jwt.verify((req.headers.authorization||'').replace(/^Bearer /,''),process.env.JWT_SECRET,{algorithms:['HS256'],issuer:'fixmate'});}catch{fail(401,'Sign in to continue');}
 const data=await session(req);
 if(!data||data.user.id!==payload.sub||data.session.id!==payload.sid)fail(401,'Session expired');
 req.user=await users.findOne({_id:id(payload.sub)});if(!req.user)fail(401,'Account unavailable');next();
}
const roleGuard=role=>(req,res,next)=>req.user.role===role?next():next(Object.assign(new Error('Forbidden'),{status:403}));
export const verifyAdmin=roleGuard('admin'),verifyTechnician=roleGuard('technician'),verifyCustomer=roleGuard('customer');
