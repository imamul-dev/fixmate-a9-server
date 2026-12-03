import {auth} from './auth.js';
import {users,services,bookings,indexes,mongo,categories} from './db.js';
const accounts=[['Admin','admin','admin'],['Farhana Akter','farhana','technician'],['Tanvir Hasan','tanvir','technician'],['Rafi Ahmed','rafi','customer']];
const catalog=[
 ['Phone screen replacement',0,'smartphone',38,'Replace a cracked display and check touch sensitivity.'],
 ['Laptop thermal servicing',1,'laptop',28,'Clean the cooling assembly and renew thermal paste.'],
 ['Split AC deep clean',2,'ac',36,'Wash filters, clean coils and inspect the drain line.'],
 ['Refrigerator cooling check',3,'refrigerator',25,'Diagnose temperature fluctuations and inspect door seals.'],
 ['TV display diagnosis',4,'tv',32,'Inspect the backlight, panel and display connections.'],
 ['Washer drainage repair',5,'washer',30,'Inspect the pump and clear drain obstructions.'],
 ['Home electrical inspection',6,'electrical',22,'Inspect switches, sockets and household wiring.'],
 ['Phone charging port repair',0,'smartphone',19,'Inspect and repair the charging connection.'],
 ['Laptop SSD installation',1,'laptop',24,'Install a compatible SSD and verify drive health.'],
 ['AC airflow diagnosis',2,'ac',27,'Inspect the blower, filters and airflow.'],
 ['Fridge door seal replacement',3,'refrigerator',20,'Fit a compatible gasket and verify the seal.'],
 ['Washer vibration service',5,'washer',35,'Check leveling, suspension and drum alignment.']
];
try{
 await indexes();
 for(const [name,handle,role] of accounts){
  const email=handle+'@fixmate.example',password=process.env['SEED_'+({admin:'ADMIN',technician:'TECH',customer:'CUSTOMER'}[role])+'_PASSWORD'];
  if(!password)throw Error('Configure the seed account passwords before running');
  if(!await users.findOne({email})){await auth.api.signUpEmail({body:{name,email,password,role:role==='technician'?role:'customer'}});await users.updateOne({email},{$set:{role,area:handle==='tanvir'?'Dhanmondi, Dhaka':'Mirpur, Dhaka',bio:role==='technician'?'Device diagnostics and household appliance servicing.':''}});}
 }
 for(const [i,[title,cat,asset,basePrice,description]] of catalog.entries()){
  const [technicianName,handle]=accounts[1+i%2],technicianEmail=handle+'@fixmate.example';
  const listing={title,category:categories[cat],description,image:'/media/'+asset+'.svg',basePrice,estimatedDuration:i%2?'1–2 hours':'2–3 hours',serviceMode:[0,1,4].includes(cat)?'Shop Drop-off':'Home Visit',serviceArea:i%2?'Dhanmondi, Dhaka':'Mirpur, Dhaka',technicianName,technicianEmail,approvalStatus:'approved',isAvailable:true,createdAt:new Date(Date.now()-i*3600000)};
  const service=await services.findOneAndUpdate({seedKey:'service-'+i},{$setOnInsert:listing},{upsert:true,returnDocument:'after'});
  if(i<5){
   const status=['requested','accepted','in-progress','completed','completed'][i];await bookings.updateOne({seedKey:'job-'+i},{$setOnInsert:{serviceId:String(service._id),serviceTitle:title,serviceImage:listing.image,category:listing.category,basePrice,finalAmount:basePrice,technicianName,technicianEmail,customerEmail:'rafi@fixmate.example',customerName:'Rafi Ahmed',customerPhone:'01700000000',address:'Mirpur, Dhaka',preferredDate:new Date(Date.now()+86400000),problemDescription:description,status,active:i<3,paymentStatus:'unpaid'}},{upsert:true});
  }
 }
 console.log('Seed accounts, listings and jobs are ready.');
}finally{await mongo.close();}
