import { describe, it, expect, vi, afterEach } from 'vitest';
import crypto from 'node:crypto';
import { createSafepayProvider } from '../src/services/payments/safepayProvider.js';
const apiKey='sec_fixture', secretKey='merchant-fixture', webhookSecret='webhook-fixture';
const p=()=>createSafepayProvider({apiKey,secretKey,webhookSecret,sandbox:true});
const args={providerOrderId:'track_fixture',orderRef:'EP-1',amount:100,currency:'PKR'};
const t=(state='TRACKER_STARTED')=>({token:args.providerOrderId,client:{api_key:apiKey},environment:'sandbox',mode:'payment',state,metadata:{order_id:{value:args.orderRef}},purchase_totals:{base_amount:{amount:10000,currency:'PKR'}}});
const res=(data)=>({ok:true,json:async()=>({data})});
afterEach(()=>vi.unstubAllGlobals());
describe('Safepay v3',()=>{
 it('creates tracker and passport using server secret, then returns embedded checkout',async()=>{
  const f=vi.fn().mockResolvedValueOnce(res({tracker:{...t(),client:apiKey,metadata:{data:{order_id:args.orderRef}}}})).mockResolvedValueOnce(res('passport-fixture'));vi.stubGlobal('fetch',f);
  const r=await p().createCheckoutSession({...args,returnUrl:'https://example.com/return',cancelUrl:'https://example.com/cancel'});
  expect(f.mock.calls[0][0]).toContain('/order/payments/v3/'); const body=JSON.parse(f.mock.calls[0][1].body);
  expect(body).toMatchObject({merchant_api_key:apiKey,amount:10000,metadata:{order_id:args.orderRef}});expect(f.mock.calls[0][1].headers['X-SFPY-MERCHANT-SECRET']).toBe(secretKey);
  expect(new URL(r.checkoutUrl).pathname).toBe('/embedded/');expect(new URL(r.checkoutUrl).searchParams.get('tracker')).toBe(args.providerOrderId);
 });
 it('does not report completion for started or unknown states',async()=>{for(const state of ['TRACKER_STARTED','unexpected']){vi.stubGlobal('fetch',vi.fn().mockResolvedValue(res(t(state))));expect((await p().verifyPayment(args)).status).toBe('pending')}});
 it('reconciles only matching completed trackers',async()=>{vi.stubGlobal('fetch',vi.fn().mockResolvedValue(res(t('TRACKER_ENDED'))));expect((await p().verifyPayment(args)).status).toBe('completed');expect((await p().verifyPayment({...args,amount:200})).status).toBe('pending');expect((await p().verifyPayment({...args,orderRef:'wrong'})).status).toBe('pending')});
 it('rejects wrong merchant and wrong environment',async()=>{for(const override of [{client:{api_key:'wrong'}},{environment:'production'}]){vi.stubGlobal('fetch',vi.fn().mockResolvedValue(res({...t('TRACKER_ENDED'),...override})));expect((await p().verifyPayment(args)).status).toBe('pending')}});
 it('accepts separately signed webhook only as a pending reconciliation event',()=>{const data={tracker:args.providerOrderId,state:'TRACKER_ENDED'},signature=crypto.createHmac('sha512',webhookSecret).update(JSON.stringify(data)).digest('hex');const req={headers:{'x-sfpy-signature':signature},body:{data,merchant_api_key:apiKey,version:'2.0.0',type:'payment.succeeded'}};expect(p().parseWebhookEvent(req).status).toBe('pending');expect(p().parseWebhookEvent({...req,body:{...req.body,type:'authorization.succeeded'}}).ignored).toBe(true);expect(()=>p().parseWebhookEvent({...req,headers:{'x-sfpy-signature':'0'.repeat(128)}})).toThrow();});
 it('verifies the exact raw envelope even when formatted differently from reserialized JSON',()=>{const body={data:{tracker:args.providerOrderId,state:'TRACKER_ENDED'},merchant_api_key:apiKey,version:'2.0.0',type:'payment.succeeded'};const rawBody=Buffer.from(JSON.stringify(body,null,2));const signature=crypto.createHmac('sha512',webhookSecret).update(rawBody).digest('hex');const req={headers:{'x-sfpy-signature':signature},body,rawBody};expect(p().parseWebhookEvent(req).providerOrderId).toBe(args.providerOrderId);expect(()=>p().parseWebhookEvent({...req,rawBody:Buffer.from(JSON.stringify(body))})).toThrow();});
});
