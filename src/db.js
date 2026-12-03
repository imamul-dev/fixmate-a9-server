import { MongoClient, ObjectId } from 'mongodb';
export const mongo = new MongoClient(process.env.MONGODB_URI);
export const db = mongo.db(process.env.DB_NAME || 'fixmate');
export const users=db.collection('user'), services=db.collection('services'), bookings=db.collection('bookings'), payments=db.collection('payments');
export async function indexes(){
  await Promise.all([
    services.createIndex({approvalStatus:1,isAvailable:1,createdAt:-1}),
    bookings.createIndex({customerEmail:1,serviceId:1},{unique:true,partialFilterExpression:{active:true}}),
    bookings.createIndex({technicianEmail:1}),payments.createIndex({bookingId:1},{unique:true}),
    payments.createIndex({stripeSessionId:1},{unique:true})
  ]);
}
export function fail(status,message){throw Object.assign(new Error(message),{status});}
export function id(value){if(!ObjectId.isValid(value))fail(404,'Record not found');return new ObjectId(value);}
export function string(value,max=500,min=1){if(typeof value!=='string'||value.trim().length<min||value.trim().length>max)fail(400,'Please check the required fields and their length');return value.trim();}
export function money(value){if(typeof value!=='number'||!Number.isFinite(value)||value<=0||value>999999||Math.abs(value*100-Math.round(value*100))>0.000001)fail(400,'Enter a positive price with at most two decimals');return value;}
export function choice(value,options){if(!options.includes(value))fail(400,'Choose a valid option');return value;}
export const categories=['Smartphone','Laptop & PC','AC','Refrigerator','TV','Washing Machine','Electrical'];
export const modes=['Home Visit','Shop Drop-off'];
