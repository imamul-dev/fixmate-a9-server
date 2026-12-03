import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {MongoClient} from 'mongodb';
import Stripe from 'stripe';

test('Seeded FixMate workflow over HTTP', {skip:!process.env.TEST_MONGO_URI,timeout:90000}, async t=>{
  const dbName='fixmate_test_'+randomUUID().replaceAll('-',''),port=process.env.TEST_PORT||4387;
  const origin='http://127.0.0.1:'+port;
  const env={...process.env,MONGODB_URI:process.env.TEST_MONGO_URI,DB_NAME:dbName,PORT:port,PUBLIC_ORIGIN:origin,
    BETTER_AUTH_SECRET:randomUUID(),JWT_SECRET:randomUUID(),STRIPE_SECRET_KEY:'sk_test_local_fixture',STRIPE_WEBHOOK_SECRET:randomUUID(),
    SEED_TECH_PASSWORD:'ExampleTech9',SEED_ADMIN_PASSWORD:'ExampleAdmin9',SEED_CUSTOMER_PASSWORD:'ExampleCustomer9'};
  const mongo=await new MongoClient(env.MONGODB_URI).connect(),db=mongo.db(dbName);
  t.after(async()=>{await db.dropDatabase();await mongo.close();});
  for(let i=0;i<2;i++)execFileSync(process.execPath,['src/seed.js'],{env,stdio:'pipe',timeout:30000});
  const server=spawn(process.execPath,['src/index.js'],{env,stdio:'inherit'});
  t.after(async()=>{if(server.exitCode===null){const exit=once(server,'exit');server.kill();await exit;}});
  const call=async(path,method='GET',body,headers={})=>{
    const response=await fetch(origin+'/api'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,data:await response.json(),headers:response.headers};
  };
  let ready=false;
  for(let i=0;i<100&&!ready;i++){try{ready=(await call('/health')).status===200;}catch{}if(!ready)await new Promise(r=>setTimeout(r,100));}
  assert.ok(ready,'HTTP server ready');
  async function login(handle,password){
    const login=await call('/auth/sign-in/email','POST',{email:handle+'@fixmate.example',password});
    assert.equal(login.status,200,JSON.stringify(login.data));
    const Cookie=login.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');
    const token=await call('/token','GET',undefined,{Cookie});assert.equal(token.status,200);
    return {Cookie,Authorization:'Bearer '+token.data.token};
  }
  const admin=await login('admin',env.SEED_ADMIN_PASSWORD),tech=await login('farhana',env.SEED_TECH_PASSWORD),other=await login('tanvir',env.SEED_TECH_PASSWORD),customer=await login('rafi',env.SEED_CUSTOMER_PASSWORD);
  await t.test('repeatable seed, public discovery, search and Mongo sort',async()=>{
    assert.equal(await db.collection('user').countDocuments(),4);assert.equal(await db.collection('bookings').countDocuments(),5);
    assert.equal((await call('/services')).data.length,12);assert.equal((await call('/services?featured=1')).data.length,6);
    const rows=(await call('/services?q=AC&category=AC&mode=Home%20Visit&sort=price-asc')).data;
    assert.equal(rows.length,2);assert.ok(rows[0].basePrice<rows[1].basePrice);
  });
  await t.test('auth validation, scope, profile, role changes and refresh',async()=>{
    assert.equal((await call('/admin/users')).status,401);
    assert.equal((await call('/admin/users','GET',undefined,customer)).status,403);
    const me=(await call('/users/me','GET',undefined,admin)).data;
    assert.equal((await call('/admin/users/'+me._id+'/role','PATCH',{role:'customer'},admin)).status,403);
    const newUser={name:'Test Account',email:'new@fixmate.example',password:'lowercase',role:'admin'};
    assert.equal((await call('/auth/sign-up/email','POST',newUser)).status,400);
    newUser.password='ValidExample9';
    assert.equal((await call('/auth/sign-up/email','POST',newUser)).status,200);
    const owner=await login('new',newUser.password),profile=await call('/users/me','GET',undefined,owner);
    assert.equal(profile.data.role,'customer');
    assert.equal((await call('/users/profile','PATCH',{name:'Updated Name',area:'Rajshahi'},owner)).data.name,'Updated Name');
    assert.equal((await call('/bookings/my?email=rafi@fixmate.example','GET',undefined,owner)).data.length,0);
    assert.equal((await call('/admin/users/'+profile.data._id+'/role','PATCH',{role:'technician'},admin)).status,200);
    assert.equal((await call('/bookings/my','GET',undefined,owner)).status,403);
  });
  const listing={title:'Phone inspection',image:'/media/smartphone.svg',category:'Smartphone',basePrice:14.5,description:'Inspect the charging assembly.',estimatedDuration:'1 hour',serviceMode:'Shop Drop-off',serviceArea:'Rajshahi'};
  let serviceId,bookingId;
  await t.test('listing ownership, approval, availability and reapproval',async()=>{
    const create=await call('/services','POST',listing,tech);assert.equal(create.status,201);serviceId=create.data._id;
    assert.equal((await call('/services/'+serviceId)).status,404);
    const approve=()=>call('/admin/services/'+serviceId+'/approval','PATCH',{approvalStatus:'approved'},admin);
    assert.equal((await approve()).status,200);
    assert.equal((await call('/services/'+serviceId,'PATCH',{isAvailable:false},other)).status,404);
    assert.equal((await call('/services/'+serviceId,'PATCH',{isAvailable:false},tech)).status,200);
    assert.equal((await call('/services/'+serviceId)).status,404);
    await call('/services/'+serviceId,'PATCH',{isAvailable:true},tech);
    assert.equal((await call('/services/'+serviceId,'PATCH',listing,tech)).data.approvalStatus,'pending');
    await approve();assert.equal((await call('/services/'+serviceId)).status,200);
  });
  await t.test('duplicate request race, cancellation, rejection and forward-only job pipeline',async()=>{
    const form={serviceId,address:'Mirpur, Dhaka',customerPhone:'01000000000',preferredDate:'2099-01-20',problemDescription:'The device randomly turns off after charging.'};
    assert.equal((await call('/bookings','POST',form,tech)).status,403);
    assert.equal((await call('/bookings','POST',{...form,preferredDate:'2000-01-01'},customer)).status,400);
    const create=()=>call('/bookings','POST',form,customer);
    const race=await Promise.all([create(),create()]);assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
    const first=race.find(r=>r.status===201).data._id;
    assert.equal((await call('/bookings/'+first+'/cancel','PATCH',{},customer)).data.status,'cancelled');
    const second=(await create()).data._id;
    assert.equal((await call('/bookings/'+second+'/status','PATCH',{status:'rejected'},tech)).data.status,'rejected');
    bookingId=(await create()).data._id;
    const change=(status,who=tech,amount)=>call('/bookings/'+bookingId+'/status','PATCH',{status,finalAmount:amount},who);
    assert.equal((await change('completed',tech,14)).status,409);
    assert.equal((await change('accepted',other)).status,409);
    assert.equal((await change('accepted')).status,200);
    assert.equal((await call('/payments/create-checkout-session','POST',{bookingId},customer)).status,409);
    assert.equal((await change('in-progress')).status,200);assert.equal((await change('completed',tech,0)).status,400);
    assert.equal((await change('completed',tech,26.5)).data.finalAmount,26.5);
  });
  await t.test('signed Stripe fixture, duplicate delivery, amount agreement and paid gate',async()=>{
    const session={id:'cs_test_fixture',payment_intent:'pi_fixture',livemode:false,payment_status:'paid',amount_total:2650,currency:'usd',metadata:{bookingId,customerEmail:'rafi@fixmate.example'}};
    const event={type:'checkout.session.completed',data:{object:session}};
    const send=()=>call('/payments/webhook','POST',event,{'stripe-signature':Stripe.webhooks.generateTestHeaderString({payload:JSON.stringify(event),secret:env.STRIPE_WEBHOOK_SECRET})});
    assert.equal((await call('/payments/webhook','POST',event)).status,400);
    session.amount_total=2000;assert.equal((await send()).status,409);session.amount_total=2650;
    assert.equal((await send()).status,200);assert.equal((await send()).status,200);
    const history=(await call('/payments/my','GET',undefined,customer)).data;assert.equal(history.length,1);assert.equal(history[0].amount,26.5);
    assert.equal((await call('/payments/create-checkout-session','POST',{bookingId},customer)).status,409);
    assert.equal((await call('/admin/payments','GET',undefined,admin)).data.length,1);
    assert.equal((await call('/services/'+serviceId,'DELETE',undefined,tech)).status,200);
    const jobs=(await call('/bookings/my','GET',undefined,customer)).data;
    assert.equal(jobs.find(b=>b._id===bookingId).paymentStatus,'paid');assert.equal(jobs.find(b=>b._id===bookingId).serviceTitle,listing.title);
  });
});
