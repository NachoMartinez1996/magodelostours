import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import * as firestore from 'firebase/firestore';
import { restorePending } from '../reservation-backup.js';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {getDoc,deleteDoc,setDoc,doc,serverTimestamp} from 'firebase/firestore';
const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^127\.0\.0\.1:\d+$/.test(host)) throw Error('Se requiere el emulador local de Firestore');
// Sustituir solo el primer correo administrativo dentro del emulador.
const rules = (await readFile(new URL('../firestore.rules',import.meta.url),'utf8'))
    .replace(/(token\.email in \[\s*)"[^"]+"/,'$1"admin@example.invalid"');
const env = await initializeTestEnvironment({projectId:'demo-magodelostours',firestore:{rules,host:'127.0.0.1',port:Number(host.split(':')[1])}});
const guest = env.unauthenticatedContext().firestore();
const owner = env.authenticatedContext('prueba-a').firestore();
const other = env.authenticatedContext('prueba-b').firestore();
try {
    const reg = db => doc(db,'registrations/ficticia');
    const data = {uid:'prueba-a',status:'pending',deposit:'pending',people:2,
        name:'Prueba',email:'test@example.invalid',phone:'000',tour:'Ficticio',message:''};
    await assertFails(setDoc(reg(other),data));
    await assertFails(setDoc(reg(owner),{...data,deposit:'received'}));
    await assertSucceeds(setDoc(reg(owner),data));
    await assertSucceeds(getDoc(reg(owner)));
    await assertFails(getDoc(reg(guest)));
    await assertFails(getDoc(reg(other)));
    await assertFails(deleteDoc(reg(owner)));
    const suggestion = doc(guest,'suggestions/ficticia');
    const payload = {name:'Demo',text:'Prueba',contact:'Demo',uid:null,status:'new',createdAt:serverTimestamp()};
    await assertSucceeds(setDoc(suggestion,payload));
    await assertFails(getDoc(suggestion));
    await assertFails(setDoc(doc(guest,'suggestions/otra'),{...payload,uid:'otro'}));
    await assertFails(setDoc(doc(guest,'suggestions/otra'),{...payload,token:'x'}));
    await assertFails(setDoc(doc(guest,'suggestions/otra'),{...payload,text:''}));
    await assertFails(setDoc(doc(owner,'agenda/test'),{capacity:2}));
    const admin = verified => env.authenticatedContext('admin-'+verified,
        {email:'admin@example.invalid',email_verified:verified}).firestore();
    const row = {...data,id:'pendiente',uid:null,paymentProvider:'manual',createdAt:'2026-01-01T00:00:00.000Z'};
    const restore = (db, rows) => restorePending({db,firestore}, rows, ()=>true);
    await assertFails(restore(admin(false),[row]));
    const db = admin(true);
    await assertSucceeds(restore(db,[row]));
    const restored = doc(db,'registrations',row.id);
    assert.equal((await getDoc(restored)).data().createdAt.toDate().toISOString(),row.createdAt);
    await assertFails(getDoc(doc(owner,'registrations',row.id)));
    await assert.rejects(restore(db,[{...row,id:'nueva'},{...row,people:12}]),/cambiaron/);
    assert.equal((await getDoc(restored)).data().people,2);
    assert.equal((await getDoc(doc(db,'registrations','nueva'))).exists(),false);
    console.log('OK reservas, cupos, identidad, sugerencias y recuperación administrativa atómica');
} finally { await env.cleanup(); }
