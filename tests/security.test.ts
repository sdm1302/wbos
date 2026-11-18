import {test} from 'node:test';import assert from 'node:assert/strict';import {randomBytes,createHmac} from 'node:crypto';
import {encrypt,decrypt,safeNext,validSignature} from '../src/lib/security';
import {trustedMetaOrigin} from '../src/lib/security-origin';
test('encrypted tokens round trip and authenticated encryption rejects tampering',()=>{
 const key=randomBytes(32).toString('base64');const value=encrypt('sensitive-business-token',key);
 assert(!value.includes('sensitive-business-token'));assert.equal(decrypt(value,key),'sensitive-business-token');
 const parts=value.split('.');const data=Buffer.from(parts[3],'base64');data[0]^=1;parts[3]=data.toString('base64');
 assert.throws(()=>decrypt(parts.join('.'),key));assert.throws(()=>decrypt(value,randomBytes(32).toString('base64')));
 assert.notEqual(value,encrypt('sensitive-business-token',key));assert.throws(()=>encrypt('token','bad-key'));
});
test('auth callback cannot redirect to arbitrary internal or external URLs',()=>{
 for(const url of ['https://attacker.example','//attacker.example','/workspace','/\\attacker.example',null]) assert.equal(safeNext(url),'/connect-whatsapp');
 assert.equal(safeNext('/reset-password'),'/reset-password');
});
test('Meta message origin rejects suffix tricks and non HTTPS origins',()=>{
 assert(trustedMetaOrigin('https://www.facebook.com'));
 for(const origin of ['https://facebook.com.evil.test','https://evilfacebook.com','http://www.facebook.com','null'])assert(!trustedMetaOrigin(origin));
});
test('webhooks require exact HMAC of original bytes',()=>{
 const body='{"entry":[]}';const secret='test-secret';const signature='sha256='+createHmac('sha256',secret).update(body).digest('hex');
 assert(validSignature(body,signature,secret));assert(!validSignature(body+' ',signature,secret));assert(!validSignature(body,null,secret));assert(!validSignature(body,'sha256=abc',secret));
});
